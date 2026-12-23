// Logika backup otomatis di server. Hanya dipanggil dari rute API (jangan diimpor dari komponen halaman).
// Menyalin isi semua tabel menjadi dua berkas (JSON terkompres untuk memulihkan data, Excel untuk dibaca)
// lalu menyimpannya di bucket Supabase Storage yang PRIVAT. Berkas lama dibersihkan otomatis.
import { gzipSync } from 'zlib'
import * as XLSX from 'xlsx'

export const BUCKET = 'backup-harian'
export const SIMPAN_HARI = 30
export const NAMA_BERKAS = /^\d{4}-\d{2}-\d{2}\.(json\.gz|xlsx)$/

export const TABEL_BACKUP = [
  'logistik', 'distribusi_air', 'donasi', 'barang_keluar', 'pengadaan', 'profiles', 'layanan_kesehatan', 'kegiatan_bersih',
  'unit_perlengkapan', 'alat_kesehatan', 'pmi_organisasi', 'pmi_pengurus', 'relawan', 'pmi_unit', 'unit_dokumen',
  'pusdiklat_rencana', 'pusdiklat_jadwal', 'pusdiklat_sdm_terlatih', 'klinik_layanan', 'klinik_kapitasi', 'klinik_pasien_harian',
  'klinik_rencana_giat', 'klinik_aktivitas', 'klinik_jadwal_petugas', 'relawan_anggota', 'relawan_qr', 'relawan_sekolah', 'pmi_markas_staf', 'pmi_pesan', 'pmi_laporan_pmr',
]

// Tanggal menurut WIB (UTC+7), supaya backup pukul 02.00 WIB tercatat di hari yang benar
export const tanggalWib = (d = new Date()) => new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10)

const tabelHilang = e => !e || e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache|Could not find the table/i.test(e.message || '')

// Supabase membatasi 1.000 baris per permintaan, jadi ambil per 1.000 baris sampai habis.
export async function ambilSemua(admin, tabel) {
  const ambil = async urutId => {
    let hasil = []
    for (let dari = 0; dari < 1000000; dari += 1000) {
      let q = admin.from(tabel).select('*')
      if (urutId) q = q.order('id', { ascending: true })
      const { data, error } = await q.range(dari, dari + 999)
      if (error) return { data: hasil, error }
      hasil = hasil.concat(data || [])
      if ((data || []).length < 1000) break
    }
    return { data: hasil, error: null }
  }
  let r = await ambil(true)
  if (r.error && (r.error.code === '42703' || /column .*id/i.test(r.error.message || ''))) r = await ambil(false)
  return r
}

async function pastikanBucket(admin) {
  const { error } = await admin.storage.createBucket(BUCKET, { public: false })
  if (error && !/already exists|duplicate|exists/i.test(error.message || '') && error.statusCode !== '409' && error.status !== 409) throw new Error('Gagal menyiapkan penyimpanan backup: ' + error.message)
}

// Sel Excel dibatasi 32.767 karakter dan tidak menerima objek
const sel = v => (v !== null && typeof v === 'object' ? JSON.stringify(v) : typeof v === 'string' && v.length > 32000 ? v.slice(0, 32000) : v)

function buatExcel(isi) {
  const wb = XLSX.utils.book_new()
  for (const [nama, baris] of Object.entries(isi)) {
    const rata = baris.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sel(v)])))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rata), nama.slice(0, 31))
  }
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
}

async function simpan(admin, nama, isi, contentType) {
  const { error } = await admin.storage.from(BUCKET).upload(nama, isi, { contentType, upsert: true })
  if (error) throw new Error(`Gagal menyimpan ${nama}: ${error.message}`)
}

export async function tulisStatus(admin, status) {
  try { await simpan(admin, '_status.json', Buffer.from(JSON.stringify(status)), 'application/json') } catch (e) { /* status bersifat tambahan */ }
}

// Hapus berkas backup di luar N tanggal terbaru
export async function bersihkanLama(admin, simpanHari = SIMPAN_HARI) {
  const { data, error } = await admin.storage.from(BUCKET).list('', { limit: 1000 })
  if (error) return 0
  const berkas = (data || []).map(f => f.name).filter(n => NAMA_BERKAS.test(n))
  const tanggal = [...new Set(berkas.map(n => n.slice(0, 10)))].sort().reverse()
  const simpanTgl = new Set(tanggal.slice(0, simpanHari))
  const hapus = berkas.filter(n => !simpanTgl.has(n.slice(0, 10)))
  if (hapus.length) await admin.storage.from(BUCKET).remove(hapus)
  return hapus.length
}

// Jalankan satu kali backup penuh. Mengembalikan status; melempar galat bila backup tidak lengkap.
export async function jalankanBackup(admin, { sekarang = new Date(), tabel = TABEL_BACKUP, simpanHari = SIMPAN_HARI } = {}) {
  await pastikanBucket(admin)

  const isi = {}, gagal = []
  const urutan = [...tabel]
  // 4 tabel sekaligus supaya cepat tetapi tidak membebani database
  for (let i = 0; i < urutan.length; i += 4) {
    await Promise.all(urutan.slice(i, i + 4).map(async t => {
      const r = await ambilSemua(admin, t)
      if (r.error) { if (!tabelHilang(r.error)) gagal.push(`${t} (${r.error.message})`) } else isi[t] = r.data
    }))
  }
  // Backup yang tidak lengkap tidak disimpan dan tidak boleh menggantikan backup lama yang utuh
  if (gagal.length) throw new Error('Tabel gagal dibaca: ' + gagal.join('; '))
  if (!Object.keys(isi).length) throw new Error('Tidak ada tabel yang berhasil dibaca.')

  const jumlah = Object.fromEntries(Object.entries(isi).map(([k, v]) => [k, v.length]))
  const tgl = tanggalWib(sekarang)
  const gz = gzipSync(Buffer.from(JSON.stringify({ dibuat: sekarang.toISOString(), aplikasi: 'portal-data-pmi-sumbar', jumlah_baris: jumlah, tabel: isi })))
  await simpan(admin, `${tgl}.json.gz`, gz, 'application/gzip')

  let ukuranExcel = null, excelGalat = null
  try {
    const xl = buatExcel(isi)
    await simpan(admin, `${tgl}.xlsx`, xl, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    ukuranExcel = xl.length
  } catch (e) { excelGalat = e.message }

  const dihapus = await bersihkanLama(admin, simpanHari)
  const status = { ok: true, waktu: sekarang.toISOString(), tanggal: tgl, jumlah_baris: jumlah, total_baris: Object.values(jumlah).reduce((a, b) => a + b, 0), ukuran_json_gz: gz.length, ukuran_excel: ukuranExcel, excel_galat: excelGalat, berkas_lama_dihapus: dihapus }
  await tulisStatus(admin, status)
  return status
}

export const catatGagal = (admin, pesan, sekarang = new Date()) => tulisStatus(admin, { ok: false, waktu: sekarang.toISOString(), pesan: String(pesan).slice(0, 500) })

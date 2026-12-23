'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import Sidebar from '@/components/Sidebar'

export default function BackupPage() {
  const supabase = createClient()
  const [loading, setLoading] = useState(false)
  const [lastBackup, setLastBackup] = useState(null)
  const [peran, setPeran] = useState(undefined) // undefined = memuat
  const [terakhirLokal, setTerakhirLokal] = useState(null)
  const [muatJson, setMuatJson] = useState(false)
  const [oto, setOto] = useState(null)        // daftar backup otomatis dari server
  const [otoGalat, setOtoGalat] = useState('')
  const [otoJalan, setOtoJalan] = useState(false)
  const [otoPesan, setOtoPesan] = useState('')

  useEffect(() => {
    ;(async () => {
      const { data: u } = await supabase.auth.getUser()
      let r = ''
      if (u?.user) { const x = await supabase.from('profiles').select('role').eq('id', u.user.id).maybeSingle(); r = x.data?.role || '' }
      setPeran(r)
      try { const t = localStorage.getItem('backupTerakhir'); if (t) setTerakhirLokal(new Date(t)) } catch (e) {}
    })()
  }, [])
  const catatBackup = () => { const n = new Date(); setLastBackup(n); setTerakhirLokal(n); try { localStorage.setItem('backupTerakhir', n.toISOString()) } catch (e) {} }
  const hariSejak = terakhirLokal ? Math.floor((Date.now() - terakhirLokal.getTime()) / 86400000) : null

  // Supabase membatasi 1.000 baris per permintaan. Ambil semuanya per 1.000 baris supaya tabel besar tidak terpotong.
  // Urutan tambahan berdasarkan id menjaga halaman tidak tumpang tindih; bila tabel tidak punya kolom id, dicoba lagi tanpa itu.
  async function semua(bangun) {
    const ambil = async urutId => {
      let hasil = []
      for (let dari = 0; dari < 500000; dari += 1000) {
        let q = bangun()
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
  const tabelHilang = e => !e || e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache|Could not find the table/i.test(e.message || '')

  async function buatBackup() {
    setLoading(true)
    try {
      const XLSX = await import('xlsx')

      const [logistik, air, donasi, barangKeluar, pengadaan, users, layananKes, kegBersih, unitPerl, alatKes, orgData, pengData, relData, unitOrg, udok, pRen, pJad, pSdm, kLay, kKap, kPas, kRen, kAkt, kPet, rAgt, rQr, rSek] = await Promise.all([
        semua(() => supabase.from('logistik').select('*, profiles:petugas_id(nama_lengkap)').order('tanggal', { ascending: false })),
        semua(() => supabase.from('distribusi_air').select('*, profiles:petugas_id(nama_lengkap)').order('tanggal', { ascending: false })),
        semua(() => supabase.from('donasi').select('*, profiles:petugas_id(nama_lengkap)').order('tanggal', { ascending: false })),
        semua(() => supabase.from('barang_keluar').select('*, petugas:petugas_id(nama_lengkap)').order('tanggal', { ascending: false })),
        semua(() => supabase.from('pengadaan').select('*, petugas:petugas_id(nama_lengkap)').order('tanggal_pengajuan', { ascending: false })),
        semua(() => supabase.from('profiles').select('nama_lengkap, email, role, last_seen')),
        semua(() => supabase.from('layanan_kesehatan').select('*, profiles:petugas_id(nama_lengkap)').order('tanggal', { ascending: false })),
        semua(() => supabase.from('kegiatan_bersih').select('*, profiles:petugas_id(nama_lengkap)').order('tanggal', { ascending: false })),
        semua(() => supabase.from('unit_perlengkapan').select('*, profiles:petugas_id(nama_lengkap)').order('created_at', { ascending: false })),
        semua(() => supabase.from('alat_kesehatan').select('*, profiles:petugas_id(nama_lengkap)').order('created_at', { ascending: false })),
        semua(() => supabase.from('pmi_organisasi').select('*').order('urut')),
        semua(() => supabase.from('pmi_pengurus').select('kelompok, jabatan, nama, urut, pmi_organisasi(nama, urut, masa_bakti)')),
        semua(() => supabase.from('relawan').select('*, pmi_organisasi(nama, urut)')),
        semua(() => supabase.from('pmi_unit').select('*, pmi_organisasi(nama)')),
        semua(() => supabase.from('unit_dokumen').select('*').order('tanggal', { ascending: false })),
        semua(() => supabase.from('pusdiklat_rencana').select('*').order('tahun').order('bulan')),
        semua(() => supabase.from('pusdiklat_jadwal').select('*').order('tgl_mulai')),
        semua(() => supabase.from('pusdiklat_sdm_terlatih').select('*').order('tahun').order('bulan')),
        semua(() => supabase.from('klinik_layanan').select('*')),
        semua(() => supabase.from('klinik_kapitasi').select('*').order('tahun').order('bulan')),
        semua(() => supabase.from('klinik_pasien_harian').select('*').order('tanggal')),
        semua(() => supabase.from('klinik_rencana_giat').select('*').order('tahun').order('bulan')),
        semua(() => supabase.from('klinik_aktivitas').select('*').order('tanggal')),
        semua(() => supabase.from('klinik_jadwal_petugas').select('*').order('minggu_mulai')),
        semua(() => supabase.from('relawan_anggota').select('*').order('created_at', { ascending: false })),
        semua(() => supabase.from('relawan_qr').select('*').order('created_at', { ascending: false })),
        semua(() => supabase.from('relawan_sekolah').select('*').order('nama')),
      ])
      // Peringatan bila ada tabel yang gagal dibaca (bukan sekadar belum dibuat), supaya backup tidak diam-diam kurang lengkap
      const namaTabel = ['logistik', 'distribusi_air', 'donasi', 'barang_keluar', 'pengadaan', 'profiles', 'layanan_kesehatan', 'kegiatan_bersih', 'unit_perlengkapan', 'alat_kesehatan', 'pmi_organisasi', 'pmi_pengurus', 'relawan', 'pmi_unit', 'unit_dokumen', 'pusdiklat_rencana', 'pusdiklat_jadwal', 'pusdiklat_sdm_terlatih', 'klinik_layanan', 'klinik_kapitasi', 'klinik_pasien_harian', 'klinik_rencana_giat', 'klinik_aktivitas', 'klinik_jadwal_petugas', 'relawan_anggota', 'relawan_qr', 'relawan_sekolah']
      const gagal = [logistik, air, donasi, barangKeluar, pengadaan, users, layananKes, kegBersih, unitPerl, alatKes, orgData, pengData, relData, unitOrg, udok, pRen, pJad, pSdm, kLay, kKap, kPas, kRen, kAkt, kPet, rAgt, rQr, rSek].map((r, i) => (r.error && !tabelHilang(r.error) ? namaTabel[i] : null)).filter(Boolean)

      const wb = XLSX.utils.book_new()

      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((logistik.data||[]).map(r => ({
        'Tanggal': r.tanggal, 'Jenis Barang': r.jenis_barang, 'Jumlah': r.jumlah, 'Satuan': r.satuan,
        'Donatur': r.donatur, 'Petugas': r.profiles?.nama_lengkap||'', 'Link Bukti': r.file_bukti_url||'',
      }))), 'Logistik Masuk')

      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((air.data||[]).map(r => ({
        'Tanggal': r.tanggal, 'No Kendaraan': r.no_kendaraan, 'Kota': r.kota, 'Driver': r.driver,
        'Penerima Manfaat': r.penerima_manfaat, 'Liter': r.liter, 'Status': r.status, 'Petugas': r.profiles?.nama_lengkap||'',
      }))), 'Distribusi Air')

      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((donasi.data||[]).map(r => ({
        'Tanggal': r.tanggal, 'Donatur': r.donatur, 'Jenis Donasi': r.jenis_donasi,
        'Jumlah Unit': r.jumlah_unit, 'Nilai Bantuan': r.nilai_bantuan, 'Petugas': r.profiles?.nama_lengkap||'',
      }))), 'Donasi Barang')

      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((barangKeluar.data||[]).map(r => ({
        'Tanggal': r.tanggal, 'Barang': r.jenis_barang, 'Jumlah': r.jumlah, 'Satuan': r.satuan,
        'Tujuan': r.tujuan_penerima, 'No Surat Permintaan': r.nomor_surat_permintaan, 'Status': r.status,
        'Diajukan Oleh': r.petugas?.nama_lengkap||'',
      }))), 'Distribusi Barang Bantuan')

      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((pengadaan.data||[]).map(r => ({
        'Tgl Diajukan': r.tanggal_pengajuan, 'Barang': r.jenis_barang, 'Jumlah Dibutuhkan': r.jumlah_dibutuhkan,
        'Jumlah Diterima': r.jumlah_diterima, 'Alasan': r.alasan, 'Pemasok': r.pemasok, 'Status': r.status,
        'Diajukan Oleh': r.petugas?.nama_lengkap||'',
      }))), 'Pengadaan')

      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((layananKes.data||[]).map(r => ({
        'Tanggal': r.tanggal, 'Jenis Layanan': r.jenis_layanan, 'Kota/Kab': r.kota, 'Lokasi': r.lokasi || '',
        'Jumlah Penerima': r.jumlah_penerima ?? '', 'Jumlah Relawan': r.jumlah_relawan ?? '', 'Keterangan': r.keterangan || '',
        'Petugas': r.profiles?.nama_lengkap || '', 'Link Foto': r.file_bukti_url || '',
      }))), 'Layanan Kesehatan')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((kegBersih.data||[]).map(r => ({
        'Tanggal': r.tanggal, 'Kegiatan': r.jenis_kegiatan, 'Kota/Kab': r.kota, 'Lokasi': r.lokasi || '',
        'Jumlah Relawan': r.jumlah_relawan ?? '', 'Terlayani': r.jumlah_terlayani, 'Satuan': r.satuan || '', 'Keterangan': r.keterangan || '',
        'Petugas': r.profiles?.nama_lengkap || '', 'Link Foto': r.file_bukti_url || '',
      }))), 'WASH')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((unitPerl.data||[]).map(r => ({
        'Kategori': r.kategori, 'Unit / Perlengkapan': r.nama_unit, 'Jumlah': r.jumlah, 'Satuan': r.satuan || '',
        'Kondisi': r.kondisi || '', 'Lokasi Simpan': r.lokasi_simpan || '', 'Keterangan': r.keterangan || '',
        'Petugas': r.profiles?.nama_lengkap || '', 'Link Foto': r.file_bukti_url || '',
      }))), 'Produksi Unit')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((alatKes.data||[]).map(r => ({
        'Jenis': r.jenis, 'Jumlah': r.jumlah, 'Merk': r.merk || '', 'Satuan': r.satuan || '',
        'E.D (Kedaluwarsa)': r.tanggal_ed || '', 'Petugas': r.profiles?.nama_lengkap || '',
      }))), 'Alat Kesehatan')
      // Organisasi & Relawan (kosong bila tabel belum dibuat)
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((orgData.data||[]).map(r => ({
        'No': r.urut, 'Kab/Kota': r.nama, 'Ketua': r.ketua || '', 'Masa Bakti': r.masa_bakti || '', 'Tgl SK': r.tgl_sk || '', 'Ket': r.keterangan || '',
        'Kode Wilayah': r.kode_wilayah || '', 'Alamat Markas': r.markas_alamat || '', 'Telp/Fax/HP': r.markas_telp || '', 'E-mail': (r.markas_email || '').replace(/\n/g, '; '),
      }))), 'Organisasi (Ketua & Markas)')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((pengData.data||[])
        .sort((a, b) => ((a.pmi_organisasi?.urut || 0) - (b.pmi_organisasi?.urut || 0)) || ((a.urut || 0) - (b.urut || 0)))
        .map(r => ({ 'Kab/Kota': r.pmi_organisasi?.nama || '', 'Masa Bakti': r.pmi_organisasi?.masa_bakti || '', 'Kelompok': r.kelompok, 'Jabatan': r.jabatan, 'Nama': r.nama }))), 'Kepengurusan')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((relData.data||[])
        .sort((a, b) => (a.pmi_organisasi?.urut || 0) - (b.pmi_organisasi?.urut || 0))
        .map(r => ({ 'Kab/Kota': r.pmi_organisasi?.nama || '', 'KSR': r.ksr, 'TSR': r.tsr, 'DDS': r.dds, 'PMR Mula': r.pmr_mula, 'PMR Madya': r.pmr_madya, 'PMR Wira': r.pmr_wira, 'Diperbarui': r.diperbarui || '' }))), 'Relawan')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((unitOrg.data||[]).map(r => ({
        'Wilayah': r.pmi_organisasi?.nama || '', 'Jenis': r.jenis, 'Nama': r.nama, 'Alamat': r.alamat || '', 'Telepon': r.telp || '', 'E-mail': r.email || '', 'Penanggung Jawab': r.penanggung_jawab || '', 'Keterangan': r.keterangan || '',
      }))), 'Pusdiklat & Klinik')

      // Pusdiklat & Klinik (kosong bila tabel belum dibuat)
      const bln = n => ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'][n - 1] || ''
      const dok = (unit, jenis) => (udok.data || []).filter(r => r.unit === unit && r.jenis === jenis)
      const sheet = (rows, nama) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), nama)
      sheet(dok('pusdiklat', 'sk').map(r => ({ 'Nomor': r.nomor || '', 'Perihal': r.judul, 'Tanggal': r.tanggal || '', 'Tautan': r.link || '', 'Keterangan': r.keterangan || '' })), 'Pusdiklat - SK')
      sheet((pRen.data || []).map(r => ({ 'Tahun': r.tahun, 'Bulan': bln(r.bulan), 'Pelatihan': r.nama_pelatihan, 'Sasaran': r.sasaran || '', 'Target Peserta': r.target_peserta ?? '', 'Keterangan': r.keterangan || '' })), 'Pusdiklat - Rencana')
      sheet((pJad.data || []).map(r => ({ 'Mulai': r.tgl_mulai, 'Selesai': r.tgl_selesai || '', 'Pelatihan': r.nama_pelatihan, 'Tempat': r.tempat || '', 'Peserta': r.jumlah_peserta ?? '', 'Status': r.status || '', 'Keterangan': r.keterangan || '' })), 'Pusdiklat - Jadwal')
      sheet((pSdm.data || []).map(r => ({ 'Tahun': r.tahun, 'Bulan': bln(r.bulan), 'SDM Terlatih': r.jumlah_sdm, 'Keterangan': r.keterangan || '' })), 'Pusdiklat - SDM Terlatih')
      sheet(dok('pusdiklat', 'materi').map(r => ({ 'Kategori': r.kategori || '', 'Judul Materi': r.judul, 'Tanggal': r.tanggal || '', 'Tautan': r.link || '', 'Keterangan': r.keterangan || '' })), 'Pusdiklat - Materi')
      sheet(dok('klinik', 'sk').map(r => ({ 'Nomor': r.nomor || '', 'Perihal': r.judul, 'Tanggal': r.tanggal || '', 'Tautan': r.link || '', 'Keterangan': r.keterangan || '' })), 'Klinik - SK')
      sheet((kLay.data || []).map(r => ({ 'Jenis Layanan': r.jenis, 'Tersedia': r.aktif ? 'Ya' : 'Tidak', 'Keterangan': r.keterangan || '' })), 'Klinik - Jenis Layanan')
      sheet((kKap.data || []).map(r => ({ 'Tahun': r.tahun, 'Bulan': bln(r.bulan), 'Peserta': r.jumlah_peserta ?? '', 'Total Kapitasi (Rp)': r.total_rupiah ?? '', 'Keterangan': r.keterangan || '' })), 'Klinik - Kapitasi')
      sheet((kPas.data || []).map(r => ({ 'Tanggal': r.tanggal, 'Layanan': r.jenis_layanan, 'Kunjungan': r.kunjungan, 'Rujukan': r.rujukan, 'Keterangan': r.keterangan || '' })), 'Klinik - Laporan Harian')
      sheet((kRen.data || []).map(r => ({ 'Tahun': r.tahun, 'Bulan': bln(r.bulan), 'Kegiatan': r.kegiatan, 'Penanggung Jawab': r.penanggung_jawab || '', 'Keterangan': r.keterangan || '' })), 'Klinik - Rencana Giat')
      sheet((kAkt.data || []).map(r => ({ 'Tanggal': r.tanggal, 'Aktivitas': r.kegiatan, 'Penanggung Jawab': r.penanggung_jawab || '', 'Keterangan': r.keterangan || '' })), 'Klinik - Aktivitas')
      sheet((kPet.data || []).map(r => ({ 'Awal Minggu': r.minggu_mulai, 'Hari': r.hari, 'Shift': r.shift || '', 'Petugas': r.nama, 'Peran': r.peran || '' })), 'Klinik - Jadwal Petugas')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((users.data||[]).map(r => ({
        'Nama': r.nama_lengkap, 'Email': r.email, 'Role': r.role,
        'Terakhir Aktif': r.last_seen ? new Date(r.last_seen).toLocaleString('id-ID') : '',
      }))), 'Data User')

      // Relawan terdaftar lewat QR, kode QR, dan titik sekolah (kosong bila belum dipakai)
      const namaOrg = id => (orgData.data || []).find(o => o.id === id)?.nama || ''
      const namaSek = id => (rSek.data || []).find(x => x.id === id)?.nama || ''
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((rAgt.data || []).map(r => ({
        'PMI': namaOrg(r.organisasi_id), 'Jenis': r.jenis, 'Status': r.status, 'Nama': r.nama_lengkap, 'Jenis Kelamin': r.jenis_kelamin || '',
        'Tanggal Lahir': r.tanggal_lahir || '', 'Asal Sekolah/Instansi': r.asal || '', 'Sekolah (Peta)': namaSek(r.sekolah_id), 'Kelas': r.kelas || '',
        'Alamat': r.alamat || '', 'No HP': r.no_hp || '', 'Email': r.email || '', 'Gol. Darah': r.gol_darah || '',
        'Orang Tua/Wali/Kontak Darurat': r.kontak_darurat_nama || '', 'HP Orang Tua/Wali': r.kontak_darurat_hp || '',
        'Persetujuan Wali': r.persetujuan_wali ? 'Ya' : '', 'Tanggal Daftar': r.created_at ? new Date(r.created_at).toLocaleString('id-ID') : '', 'Sumber': r.sumber || '',
      }))), 'Relawan Terdaftar (QR)')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((rQr.data || []).map(r => ({
        'PMI': namaOrg(r.organisasi_id), 'Jenis': r.jenis || 'Semua', 'Sekolah/Instansi': namaSek(r.sekolah_id) || r.asal || '', 'Status': r.aktif ? 'Aktif' : 'Ditutup',
        'Berlaku Sampai': r.berlaku_sampai || '', 'Kuota': r.kuota ?? '', 'Dibuat': r.created_at ? new Date(r.created_at).toLocaleString('id-ID') : '',
      }))), 'Kode QR')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((rSek.data || []).map(r => ({
        'PMI': namaOrg(r.organisasi_id), 'Sekolah': r.nama, 'Alamat': r.alamat || '', 'Latitude': r.lat, 'Longitude': r.lng,
      }))), 'Peta Sekolah')

      const filename = `Backup-Portal-Logistik-PMI-Sumbar-${new Date().toISOString().slice(0,10)}.xlsx`
      // Tabel tambahan: markas, pesan, laporan PMR (foto tidak ikut, hanya nama berkasnya)
      for (const [tabel, lembar] of [['pmi_markas_staf', 'Markas'], ['pmi_pesan', 'Pesan'], ['pmi_laporan_pmr', 'Laporan PMR']]) {
        const h = await semua(() => supabase.from(tabel).select('*, pmi_organisasi(nama)').order('created_at'))
        if (h.error) { window.alert(`Peringatan: data ${lembar} tidak ikut tercadang (${h.error.message}).`); continue }
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((h.data || []).map(({ pmi_organisasi, ...r }) => ({ PMI: pmi_organisasi?.nama || '', ...r }))), lembar)
      }
      XLSX.writeFile(wb, filename)
      catatBackup()
      if (gagal.length) alert('Backup terunduh, tetapi tabel berikut gagal dibaca penuh sehingga mungkin kurang lengkap: ' + gagal.join(', ') + '. Coba lagi atau hubungi admin.')
    } catch (e) {
      alert('Gagal membuat backup: ' + e.message)
    }
    setLoading(false)
  }

  async function muatOto() {
    try {
      const r = await fetch('/api/backup/daftar', { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) { setOtoGalat(j.pesan || 'Gagal memuat daftar backup otomatis.'); return }
      setOtoGalat(''); setOto(j)
    } catch (e) { setOtoGalat('Gagal memuat daftar backup otomatis. Periksa internet lalu muat ulang.') }
  }
  useEffect(() => { if (peran === 'admin') muatOto() }, [peran])

  async function jalankanOto() {
    setOtoJalan(true); setOtoPesan('')
    try {
      const r = await fetch('/api/backup/harian', { method: 'POST' })
      const j = await r.json().catch(() => ({}))
      setOtoPesan(r.ok ? `Backup selesai: ${(j.total_baris || 0).toLocaleString('id-ID')} baris disimpan.` : (j.pesan || 'Backup gagal.'))
    } catch (e) { setOtoPesan('Backup gagal. Periksa internet lalu coba lagi.') }
    setOtoJalan(false); muatOto()
  }
  async function unduhOto(nama) {
    try {
      const r = await fetch('/api/backup/unduh?nama=' + encodeURIComponent(nama), { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok || !j.url) { alert(j.pesan || 'Gagal membuat tautan unduh.'); return }
      window.location.href = j.url
    } catch (e) { alert('Gagal mengunduh. Periksa internet lalu coba lagi.') }
  }
  const ukuranTeks = n => n == null ? '' : n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'
  const perTanggal = {}
  ;(oto?.berkas || []).forEach(b => { const t = b.nama.slice(0, 10); (perTanggal[t] = perTanggal[t] || {})[b.nama.endsWith('.xlsx') ? 'xlsx' : 'json'] = b })
  const tanggalOto = Object.keys(perTanggal).sort().reverse()
  const stOto = oto?.status
  const umurOto = stOto?.waktu ? Math.floor((Date.now() - new Date(stOto.waktu).getTime()) / 86400000) : null

  // Salinan mentah semua tabel (JSON): dipakai untuk memulihkan data, bukan untuk dibaca manusia
  async function buatJson() {
    setMuatJson(true)
    try {
      const tabel = ['logistik', 'distribusi_air', 'donasi', 'barang_keluar', 'pengadaan', 'profiles', 'layanan_kesehatan', 'kegiatan_bersih', 'unit_perlengkapan', 'alat_kesehatan', 'pmi_organisasi', 'pmi_pengurus', 'relawan', 'pmi_unit', 'unit_dokumen', 'pusdiklat_rencana', 'pusdiklat_jadwal', 'pusdiklat_sdm_terlatih', 'klinik_layanan', 'klinik_kapitasi', 'klinik_pasien_harian', 'klinik_rencana_giat', 'klinik_aktivitas', 'klinik_jadwal_petugas', 'relawan_anggota', 'relawan_qr', 'relawan_sekolah']
      const isi = {}, gagal = []
      for (const t of tabel) {
        const r = await semua(() => supabase.from(t).select('*'))
        if (r.error) { if (!tabelHilang(r.error)) gagal.push(t) } else isi[t] = r.data
      }
      const berkas = JSON.stringify({
        dibuat: new Date().toISOString(), aplikasi: 'portal-data-pmi-sumbar',
        jumlah_baris: Object.fromEntries(Object.entries(isi).map(([k, v]) => [k, v.length])), tabel: isi,
      })
      const url = URL.createObjectURL(new Blob([berkas], { type: 'application/json' }))
      const el = document.createElement('a'); el.href = url; el.download = `Backup-Mentah-PMI-Sumbar-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000)
      catatBackup()
      if (gagal.length) alert('Salinan terunduh, tetapi tabel berikut gagal dibaca penuh: ' + gagal.join(', ') + '. Coba lagi atau hubungi admin.')
    } catch (e) {
      alert('Gagal membuat salinan mentah: ' + e.message)
    }
    setMuatJson(false)
  }

  if (peran === undefined) return <div className="app"><Sidebar /><div className="main"><div className="kosong">Memuat…</div></div></div>
  if (peran !== 'admin') return (
    <div className="app"><Sidebar /><div className="main">
      <div className="topbar"><div><h1>Backup Data</h1><p className="desc">Halaman ini khusus admin karena berisi seluruh data, termasuk data pribadi pendaftar relawan.</p></div></div>
    </div></div>
  )

  return (
    <div className="app">
      <Sidebar />
      <div className="main">
        <div className="topbar">
          <div><h1>Backup Data</h1><p className="desc">Unduh seluruh data sebagai arsip cadangan di luar server. Paket gratis Supabase tidak membuat backup otomatis, jadi file ini penting.</p></div>
        </div>

        {hariSejak === null ? (
          <div className="kosong" style={{ marginBottom: 14, borderColor: '#E0A020' }}>Belum ada backup yang tercatat di perangkat ini. Buat backup sekarang.</div>
        ) : hariSejak > 7 ? (
          <div className="kosong" style={{ marginBottom: 14, borderColor: '#E0A020' }}>Backup terakhir di perangkat ini {hariSejak} hari lalu ({terakhirLokal.toLocaleDateString('id-ID')}). Sebaiknya buat yang baru.</div>
        ) : null}

        <div className="panel">
          <div className="panel-body" style={{padding:28, textAlign:'center'}}>
            <h3 style={{margin:'0 0 8px'}}>1. Backup Excel (untuk dibaca dan dilaporkan)</h3>
            <p style={{color:'var(--ink-soft)', fontSize:13.5, maxWidth:520, margin:'0 auto 20px'}}>
              Satu file Excel berisi semua data: logistik, distribusi, donasi, pengadaan, layanan kesehatan, WASH, produksi, organisasi, kepengurusan, Pusdiklat, Klinik, data user, serta <b>relawan terdaftar lewat QR, kode QR, dan peta sekolah</b>. Semua baris diambil, tidak terpotong.
            </p>
            <button className="btn btn-primary" onClick={buatBackup} disabled={loading || muatJson} style={{padding:'12px 28px', fontSize:14}}>
              {loading ? 'Menyiapkan file...' : 'Buat & Unduh Backup Excel'}
            </button>
          </div>
        </div>

        <div className="panel" style={{marginTop:14}}>
          <div className="panel-body" style={{padding:28, textAlign:'center'}}>
            <h3 style={{margin:'0 0 8px'}}>2. Salinan mentah (JSON, untuk memulihkan data)</h3>
            <p style={{color:'var(--ink-soft)', fontSize:13.5, maxWidth:520, margin:'0 auto 20px'}}>
              Berisi isi asli setiap tabel apa adanya, dipakai kalau data perlu dikembalikan ke database baru. Tidak untuk dibuka sehari-hari.
            </p>
            <button className="btn btn-ghost" onClick={buatJson} disabled={loading || muatJson} style={{padding:'12px 28px', fontSize:14}}>
              {muatJson ? 'Menyiapkan file...' : 'Unduh Salinan Mentah (JSON)'}
            </button>
            {lastBackup && (
              <div style={{marginTop:14, fontSize:12.5, color:'var(--stock)'}}>
                ✓ Backup terakhir dibuat: {lastBackup.toLocaleString('id-ID')}
              </div>
            )}
          </div>
        </div>

        <div className="panel" style={{marginTop:14}}>
          <div className="panel-body" style={{padding:24}}>
            <h3 style={{margin:'0 0 6px', textAlign:'center'}}>3. Backup otomatis harian</h3>
            <p style={{color:'var(--ink-soft)', fontSize:13.5, maxWidth:560, margin:'0 auto 14px', textAlign:'center'}}>
              Server menyalin semua data setiap hari pukul 02.00 WIB dan menyimpannya 30 hari terakhir di penyimpanan privat. Semua admin bisa mengunduhnya di sini tanpa perlu akun GitHub.
            </p>

            {otoGalat && <div className="kosong" role="alert" style={{marginBottom:12, borderColor:'#E0A020'}}>{otoGalat}</div>}
            {oto && !oto.siap.layanan && <div className="kosong" style={{marginBottom:12, borderColor:'#E0A020'}}>Backup otomatis belum aktif. Pasang <b>SUPABASE_SERVICE_ROLE_KEY</b> di Vercel (Settings, Environment Variables) lalu Redeploy.</div>}
            {oto && oto.siap.layanan && !oto.siap.jadwal && <div className="kosong" style={{marginBottom:12, borderColor:'#E0A020'}}>Jadwal harian belum aktif. Pasang <b>CRON_SECRET</b> (teks acak minimal 16 karakter) di Vercel lalu Redeploy. Tombol "Buat backup sekarang" di bawah tetap bisa dipakai.</div>}
            {stOto && stOto.ok === false && <div className="kosong" role="alert" style={{marginBottom:12, borderColor:'#B3261E', color:'#B3261E'}}>Backup otomatis terakhir <b>GAGAL</b> ({new Date(stOto.waktu).toLocaleString('id-ID')}): {stOto.pesan}</div>}
            {stOto && stOto.ok && umurOto > 2 && <div className="kosong" style={{marginBottom:12, borderColor:'#E0A020'}}>Backup otomatis terakhir sudah {umurOto} hari lalu. Jadwal harian mungkin tidak berjalan; periksa pengaturan Vercel.</div>}
            {oto && oto.siap.layanan && !stOto && tanggalOto.length === 0 && <div className="agt-sub" style={{textAlign:'center', marginBottom:12}}>Belum ada backup otomatis. Tekan tombol di bawah untuk mencoba sekarang.</div>}
            {stOto && stOto.ok && <div style={{textAlign:'center', fontSize:12.5, color:'var(--stock)', marginBottom:12}}>✓ Backup otomatis terakhir: {new Date(stOto.waktu).toLocaleString('id-ID')} · {stOto.total_baris?.toLocaleString('id-ID')} baris</div>}

            <div style={{textAlign:'center', marginBottom:14}}>
              <button className="btn btn-ghost" onClick={jalankanOto} disabled={otoJalan || !oto?.siap?.layanan} style={{padding:'10px 22px'}}>{otoJalan ? 'Menyalin data…' : 'Buat backup sekarang'}</button>
              {otoPesan && <div style={{marginTop:8, fontSize:13}} role="status">{otoPesan}</div>}
            </div>

            {tanggalOto.length > 0 && (
              <div style={{maxHeight:300, overflow:'auto', border:'1px solid var(--line)', borderRadius:10}}>
                {tanggalOto.map(t => (
                  <div key={t} style={{display:'flex', justifyContent:'space-between', alignItems:'center', gap:10, padding:'9px 12px', borderBottom:'1px dashed var(--line)', flexWrap:'wrap'}}>
                    <b style={{fontSize:14}}>{new Date(t + 'T00:00:00').toLocaleDateString('id-ID', { weekday:'long', day:'numeric', month:'long', year:'numeric' })}</b>
                    <span style={{display:'flex', gap:8}}>
                      {perTanggal[t].xlsx && <button className="btn btn-ghost" onClick={() => unduhOto(perTanggal[t].xlsx.nama)}>Excel {ukuranTeks(perTanggal[t].xlsx.ukuran)}</button>}
                      {perTanggal[t].json && <button className="btn btn-ghost" onClick={() => unduhOto(perTanggal[t].json.nama)}>JSON {ukuranTeks(perTanggal[t].json.ukuran)}</button>}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div style={{fontSize:12.5, color:'var(--ink-soft)', background:'var(--cream)', padding:14, borderRadius:10, marginTop:14, lineHeight:1.6}}>
          <strong>Aturan sederhana:</strong> backup otomatis tersimpan di proyek Supabase yang sama, jadi bila proyeknya sendiri bermasalah, ia ikut hilang. Karena itu unduh salinan setiap minggu dan simpan di Google Drive bersama PMI Sumbar <b>dengan akses terbatas</b>. Jangan dikirim lewat grup WhatsApp. File ini berisi data pribadi, termasuk data anak di bawah 18 tahun.
          <br /><strong>Belum termasuk:</strong> foto dan berkas yang diunggah (hanya tautannya yang tersimpan di file ini).
        </div>
      </div>
    </div>
  )
}

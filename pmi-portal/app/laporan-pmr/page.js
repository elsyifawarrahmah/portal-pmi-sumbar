'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import Sidebar from '@/components/Sidebar'
import { daftarPilihan } from '@/lib/sekolahResmi'

const KOSONG = { tanggal: '', sekolah: '', materi: '', peserta: '', catatan: '' }
// Foto diperkecil di HP sebelum diunggah
async function kecilkan(file) {
  const img = await createImageBitmap(file), s = Math.min(1, 1280 / Math.max(img.width, img.height))
  const c = document.createElement('canvas'); c.width = img.width * s; c.height = img.height * s
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.8))
}

export default function LaporanPmr() {
  const supabase = createClient()
  const [org, setOrg] = useState(null)
  const [rows, setRows] = useState([])
  const [f, setF] = useState(KOSONG)
  const [ubah, setUbah] = useState(null)
  const [foto, setFoto] = useState(null)
  const [pesan, setPesan] = useState('')
  const [sibuk, setSibuk] = useState(false)

  async function muat() {
    const { data, error } = await supabase.from('pmi_laporan_pmr').select('*, pmi_organisasi(nama)').order('tanggal', { ascending: false }).limit(1000)
    if (error) return setPesan('Laporan belum bisa dimuat: ' + error.message)
    setRows(data)
  }
  useEffect(() => {
    muat()
    ;(async () => {
      const { data: u } = await supabase.auth.getUser()
      const p = (await supabase.from('profiles').select('role, organisasi_id').eq('id', u.user.id).single()).data
      const o = p?.role === 'operator' && p.organisasi_id ? (await supabase.from('pmi_organisasi').select('id, nama, jenis').eq('id', p.organisasi_id).single()).data : null
      if (o && o.jenis !== 'provinsi') setOrg(o)
    })()
  }, [])

  async function simpan(e) {
    e.preventDefault(); setSibuk(true); setPesan('')
    try {
      const isi = { tanggal: f.tanggal, sekolah: f.sekolah.trim(), materi: f.materi.trim(), peserta: Number(f.peserta), catatan: f.catatan.trim() || null }
      if (foto) {
        const jalur = `${org.id}/${crypto.randomUUID()}.jpg`
        const up = await supabase.storage.from('laporan-pmr').upload(jalur, await kecilkan(foto), { contentType: 'image/jpeg' })
        if (up.error) throw up.error
        isi.foto = jalur
      }
      const q = ubah ? supabase.from('pmi_laporan_pmr').update(isi).eq('id', ubah) : supabase.from('pmi_laporan_pmr').insert({ ...isi, organisasi_id: org.id })
      const { data, error } = await q.select('id')
      if (error || !data?.length) throw error || new Error('tidak ada izin')
      const form = e.target; form.reset(); setF(KOSONG); setUbah(null); setFoto(null); setPesan('Laporan tersimpan.'); muat()
    } catch (x) { setPesan('Gagal menyimpan: ' + x.message) }
    setSibuk(false)
  }
  async function lihatFoto(jalur) {
    const tab = window.open('', '_blank')
    const { data, error } = await supabase.storage.from('laporan-pmr').createSignedUrl(jalur, 300)
    if (error) { tab?.close(); return setPesan('Foto gagal dibuka.') }
    if (tab) tab.location = data.signedUrl
  }
  function unduh() {
    const esc = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"' }
    const baris = [['PMI', 'Tanggal', 'Sekolah', 'Materi', 'Peserta', 'Catatan'], ...rows.map(r => [r.pmi_organisasi?.nama, r.tanggal, r.sekolah, r.materi, r.peserta, r.catatan])]
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF' + baris.map(b => b.map(esc).join(';')).join('\n')], { type: 'text/csv' })); a.download = 'laporan-pembinaan-pmr.csv'; a.click()
  }
  const kolom = (k, label, extra) => <div className="field"><label>{label}</label><input required value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} {...extra} /></div>

  return (
    <div className="app"><Sidebar /><div className="main">
      <div className="topbar"><div><h1>Laporan Pembinaan PMR</h1><p className="desc">{org ? 'Isi laporan kegiatan pembinaan. PMI Provinsi dapat memantaunya.' : 'Rekap laporan pembinaan dari PMI kab/kota.'}</p></div></div>
      {pesan && <div className="poster-pesan" role="status">{pesan}</div>}
      {org && <div className="panel" style={{ marginBottom: 16 }}><form className="panel-body" onSubmit={simpan}>
        {kolom('tanggal', 'Tanggal kegiatan', { type: 'date' })}
        {kolom('sekolah', 'Sekolah', { list: 'daftar-sekolah', placeholder: 'Pilih atau ketik' })}
        <datalist id="daftar-sekolah">{daftarPilihan(org.nama, []).map(s => <option key={s.id} value={s.nama} />)}</datalist>
        {kolom('materi', 'Materi', { maxLength: 500 })}
        {kolom('peserta', 'Jumlah peserta', { type: 'number', min: 1, max: 5000 })}
        {kolom('catatan', 'Catatan (boleh kosong)', { required: false })}
        <div className="field"><label>Foto kegiatan (boleh kosong)</label><input type="file" accept="image/*" onChange={e => setFoto(e.target.files[0] || null)} /></div>
        <button className="btn btn-primary" disabled={sibuk}>{sibuk ? 'Menyimpan…' : ubah ? 'Simpan perubahan' : 'Kirim laporan'}</button>
        {ubah && <button type="button" className="btn btn-ghost" onClick={() => { setUbah(null); setF(KOSONG) }}>Batal</button>}
      </form></div>}
      <p><b>{rows.length}</b> kegiatan · <b>{rows.reduce((n, r) => n + r.peserta, 0)}</b> peserta</p>
      {rows.length > 0 && <button className="btn btn-ghost" style={{ marginBottom: 12 }} onClick={unduh}>Unduh rekap (CSV)</button>}
      {rows.map(r => (
        <div key={r.id} className="panel" style={{ marginBottom: 10 }}><div className="panel-body">
          <b>{r.sekolah}</b><div>{new Date(r.tanggal + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })} · {r.peserta} peserta · {r.pmi_organisasi?.nama}</div>
          <div>{r.materi}</div>{r.catatan && <div style={{ opacity: .8 }}>{r.catatan}</div>}
          {r.foto && <button type="button" className="btn btn-ghost" onClick={() => lihatFoto(r.foto)}>Lihat foto</button>}
          {org && <button type="button" className="btn btn-ghost" onClick={() => { setUbah(r.id); setF({ tanggal: r.tanggal, sekolah: r.sekolah, materi: r.materi, peserta: String(r.peserta), catatan: r.catatan || '' }); window.scrollTo(0, 0) }}>Ubah</button>}
        </div></div>
      ))}
    </div></div>
  )
}

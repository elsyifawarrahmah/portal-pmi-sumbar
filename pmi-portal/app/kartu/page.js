'use client'
// Kartu anggota untuk relawan berstatus aktif. Foto hanya dipakai di perangkat, tidak diunggah.
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import Sidebar from '@/components/Sidebar'
import { labelJenis } from '@/lib/relawan'

const muatGambar = src => new Promise((ok, gagal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = gagal; i.src = src })

export default function Kartu() {
  const supabase = createClient()
  const [rows, setRows] = useState(null)
  const [cari, setCari] = useState('')
  const [pilih, setPilih] = useState(null)
  const [foto, setFoto] = useState('')
  const [gambar, setGambar] = useState('')
  const [galat, setGalat] = useState('')

  useEffect(() => {
    (async () => {
      const semua = []
      for (let d = 0; ; d += 1000) {
        const { data, error } = await supabase.from('relawan_anggota').select('id, nama_lengkap, jenis, asal, pmi_organisasi(nama)').eq('status', 'aktif').order('nama_lengkap').order('id').range(d, d + 999)
        if (error) return setGalat('Data gagal dimuat: ' + error.message)
        semua.push(...data)
        if (data.length < 1000) break
      }
      setRows(semua)
    })()
  }, [])

  useEffect(() => {
    if (!pilih) return
    let batal = false
    ;(async () => {
      const c = document.createElement('canvas'); c.width = 1012; c.height = 638
      const g = c.getContext('2d')
      g.fillStyle = '#fff'; g.fillRect(0, 0, 1012, 638)
      g.fillStyle = '#8B1024'; g.fillRect(0, 0, 1012, 150); g.fillRect(0, 610, 1012, 28)
      try { const logo = await muatGambar('/logo-pmi.png'), s = 110 / Math.max(logo.width, logo.height); g.fillStyle = '#fff'; g.fillRect(28, 15, 120, 120); g.drawImage(logo, 33, 20, logo.width * s, logo.height * s) } catch {}
      g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.fillText('KARTU ANGGOTA RELAWAN', 180, 68)
      g.font = '30px sans-serif'; g.fillText('Palang Merah Indonesia', 180, 112)
      g.fillStyle = '#eee'; g.fillRect(50, 195, 250, 330)
      if (foto) { const i = await muatGambar(foto), s = Math.max(250 / i.width, 330 / i.height), w = 250 / s, h = 330 / s; g.drawImage(i, (i.width - w) / 2, (i.height - h) / 2, w, h, 50, 195, 250, 330) }
      let y = 230
      for (const [label, isi] of [['Nama', pilih.nama_lengkap], ['Keanggotaan', labelJenis(pilih.jenis)], ['Asal', pilih.asal || '-'], ['PMI', pilih.pmi_organisasi?.nama || '-'], ['Nomor', pilih.id.slice(0, 8).toUpperCase()]]) {
        g.fillStyle = '#6B6460'; g.font = '22px sans-serif'; g.fillText(label, 340, y)
        g.fillStyle = '#1B1715'; g.font = 'bold 32px sans-serif'; g.fillText(String(isi), 340, y + 36, 640); y += 72
      }
      if (!batal) setGambar(c.toDataURL('image/png'))
    })()
    return () => { batal = true }
  }, [pilih, foto])

  const cocok = (rows || []).filter(r => r.nama_lengkap.toLowerCase().includes(cari.toLowerCase())).slice(0, 50)
  return (
    <div className="app"><Sidebar /><div className="main">
      <div className="topbar"><div><h1>Kartu Anggota</h1><p className="desc">Hanya untuk relawan yang sudah disetujui.</p></div></div>
      {galat && <div className="error-box">{galat}</div>}
      {rows?.length === 0 && <div className="kosong">Belum ada relawan aktif. Setujui dulu di Anggota &amp; Verifikasi.</div>}
      {rows?.length > 0 && <>
        <div className="field"><label>Cari nama</label><input value={cari} onChange={e => setCari(e.target.value)} /></div>
        <div className="field"><label>Pilih relawan</label><select value={pilih?.id || ''} onChange={e => { setPilih(rows.find(r => r.id === e.target.value) || null); setFoto(''); setGambar('') }}><option value="">— Pilih —</option>{cocok.map(r => <option key={r.id} value={r.id}>{r.nama_lengkap} · {r.asal || '-'}</option>)}</select></div>
      </>}
      {pilih && <>
        <div className="field"><label>Pas foto (boleh kosong)</label><input key={pilih.id} type="file" accept="image/*" onChange={e => { const x = e.target.files[0]; if (x) setFoto(URL.createObjectURL(x)) }} /></div>
        {gambar && <><img src={gambar} alt={'Kartu ' + pilih.nama_lengkap} style={{ width: '100%', maxWidth: 506, borderRadius: 14, border: '1px solid var(--line)', display: 'block', marginBottom: 10 }} />
          <a className="btn btn-primary" href={gambar} download={`kartu-${pilih.nama_lengkap}.png`} style={{ display: 'inline-block', textDecoration: 'none' }}>Unduh kartu</a></>}
      </>}
    </div></div>
  )
}

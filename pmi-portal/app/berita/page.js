'use client'
import { useEffect, useState } from 'react'
import Sidebar from '@/components/Sidebar'

const SUMBAR = /sumatera barat|sumbar|padang|pariaman|solok|bukittinggi|payakumbuh|sawahlunto|agam|pasaman|pesisir selatan|tanah datar|lima puluh|sijunjung|dharmasraya|mentawai/i

// Gambar disembunyikan bila BMKG tidak bisa memberikannya
function Gambar({ sumber, alt }) {
  const [i, setI] = useState(0)
  if (i >= sumber.length) return null
  return <a href={sumber[i]} target="_blank" rel="noreferrer"><img src={sumber[i]} alt={alt} onError={() => setI(i + 1)} style={{ display: 'block', width: '100%', maxWidth: 520, marginTop: 10, borderRadius: 12 }} /></a>
}

export default function Berita() {
  const [d, setD] = useState(null)
  const [muatUlang, setMuatUlang] = useState(false)
  const [jam, setJam] = useState('')
  const [galat, setGalat] = useState('')

  async function muat() {
    setMuatUlang(true)
    try {
      const r = await fetch('/api/berita', { cache: 'no-store' })
      if (!r.ok) throw new Error()
      setD(await r.json()); setGalat(''); setJam(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }))
    } catch { setGalat('Berita gagal dimuat. Coba lagi sebentar.') }
    setMuatUlang(false)
  }
  useEffect(() => { muat(); const t = setInterval(muat, 300000); return () => clearInterval(t) }, [])

  const cuaca = [...(d?.cuaca || [])].sort((a, b) => SUMBAR.test(b.judul + b.uraian) - SUMBAR.test(a.judul + a.uraian))
  const sumbar = cuaca.filter(c => SUMBAR.test(c.judul))
  const lain = cuaca.filter(c => !SUMBAR.test(c.judul))
  const kartu = (kunci, judul, isi, penting) => (
    <div key={kunci} className="panel" style={{ marginBottom: 10, borderLeft: penting ? '6px solid #C8102E' : undefined }}><div className="panel-body"><b>{judul}</b><div style={{ lineHeight: 1.6 }}>{isi}</div></div></div>
  )
  const lindu = (g, i) => kartu('g' + i, `M ${g.Magnitude} · ${g.Wilayah}`, <>{g.Tanggal} {g.Jam} · kedalaman {g.Kedalaman}{g.Dirasakan ? <><br />Dirasakan: {g.Dirasakan}</> : null}{g.Potensi ? <><br />{g.Potensi}</> : null}{g.Shakemap && <Gambar key={g.Shakemap} alt="Peta guncangan BMKG" sumber={[`https://data.bmkg.go.id/DataMKG/TEWS/${g.Shakemap}`, `https://cdn.bmkg.go.id/${g.Shakemap}`, `https://static.bmkg.go.id/${g.Shakemap}`]} />}</>, SUMBAR.test(g.Wilayah + ' ' + g.Dirasakan))
  const gagal = <div className="error-box">Data ini belum bisa diambil dari BMKG.</div>

  return (
    <div className="app"><Sidebar /><div className="main">
      <div className="topbar"><div><h1>Berita BMKG</h1><p className="desc">Gempa dan peringatan cuaca. Sumber: BMKG (Badan Meteorologi, Klimatologi, dan Geofisika).</p></div></div>
      <button className="btn btn-primary" onClick={muat} disabled={muatUlang}>{muatUlang ? 'Memuat…' : 'Muat ulang'}</button>{jam && <span style={{ marginLeft: 10, fontSize: 13 }}>Diambil pukul {jam}</span>}
      {galat && <div className="error-box">{galat}</div>}
      {d && <>
        <h3 style={{ margin: '18px 0 8px' }}>Peringatan cuaca Sumatera Barat</h3>
        {!d.cuaca ? gagal : sumbar.length ? sumbar.map((c, i) => kartu('c' + i, c.judul, <>{c.gambar && <Gambar key={c.gambar} alt="Infografik peringatan cuaca BMKG" sumber={[c.gambar]} />}<details><summary style={{ cursor: 'pointer', marginTop: 6 }}>Baca wilayah terdampak</summary>{c.uraian}</details><small>{new Date(c.waktu).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} WIB</small></>, true)) : <p>Tidak ada peringatan aktif untuk Sumatera Barat di data BMKG saat ini.</p>}
        <h3 style={{ margin: '18px 0 8px' }}>Gempa terbaru</h3>
        {d.terbaru ? lindu(d.terbaru, 0) : gagal}
        <h3 style={{ margin: '18px 0 8px' }}>Gempa yang dirasakan</h3>
        {d.dirasakan ? d.dirasakan.slice(0, 8).map((g, i) => lindu(g, i + 1)) : gagal}
        {lain.length > 0 && <details style={{ marginTop: 14 }}><summary>Peringatan cuaca provinsi lain ({lain.length})</summary>{lain.map((c, i) => kartu('l' + i, c.judul, c.uraian))}</details>}
      </>}
      <p style={{ fontSize: 13 }}>Untuk keputusan darurat, periksa juga <a href="https://www.bmkg.go.id" target="_blank" rel="noreferrer">bmkg.go.id</a>.</p>
    </div></div>
  )
}

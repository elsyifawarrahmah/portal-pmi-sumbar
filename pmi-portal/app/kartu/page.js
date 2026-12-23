'use client'
// Kartu anggota untuk relawan berstatus aktif. Foto hanya dipakai di perangkat, tidak diunggah.
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import Sidebar from '@/components/Sidebar'
import { gambarKartu } from '@/lib/gambarKartu'

export default function Kartu() {
  const supabase = createClient()
  const [rows, setRows] = useState(null)
  const [cari, setCari] = useState('')
  const [pilih, setPilih] = useState(null)
  const [foto, setFoto] = useState('')
  const [gambar, setGambar] = useState('')
  const [ttd, setTtd] = useState({ nama: '', jabatan: '' })
  const [galat, setGalat] = useState('')
  const [prov, setProv] = useState(false)
  const [nomor, setNomor] = useState('')
  const [info, setInfo] = useState('')

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser()
      const p = (await supabase.from('profiles').select('role, organisasi_id').eq('id', u.user.id).single()).data
      const o = p?.organisasi_id ? (await supabase.from('pmi_organisasi').select('jenis').eq('id', p.organisasi_id).single()).data : null
      setProv(p?.role === 'admin' || (p?.role === 'operator' && o?.jenis === 'provinsi'))
      const semua = []
      for (let d = 0; ; d += 1000) {
        const { data, error } = await supabase.from('relawan_anggota').select('*, pmi_organisasi(nama)').eq('status', 'aktif').order('nama_lengkap').order('id').range(d, d + 999)
        if (error) return setGalat('Data gagal dimuat: ' + error.message)
        semua.push(...data)
        if (data.length < 1000) break
      }
      setRows(semua)
    })()
  }, [])

  useEffect(() => {
    setGambar('')
    if (!pilih?.nomor_anggota) return
    let batal = false
    gambarKartu(pilih, foto, ttd).then(k => { if (!batal) setGambar(k) }).catch(() => { if (!batal) setInfo('Kartu gagal dibuat.') })
    return () => { batal = true }
  }, [pilih, foto, ttd])

  async function simpanNomor(e) {
    e.preventDefault(); setInfo('')
    const { error } = await supabase.rpc('beri_nomor_anggota', { p_id: pilih.id, p_nomor: nomor })
    if (error) return setInfo(error.code === '23505' ? 'Nomor itu sudah dipakai anggota lain.' : 'Gagal menyimpan: ' + error.message)
    const baru = { ...pilih, nomor_anggota: nomor.trim() || null }
    setPilih(baru); setRows(rows.map(r => r.id === baru.id ? baru : r)); setInfo('Nomor tersimpan.')
  }
  const cocok = (rows || []).filter(r => r.nama_lengkap.toLowerCase().includes(cari.toLowerCase())).slice(0, 50)
  return (
    <div className="app"><Sidebar /><div className="main">
      <div className="topbar"><div><h1>Kartu Anggota</h1><p className="desc">Hanya untuk relawan yang sudah disetujui.</p></div></div>
      {galat && <div className="error-box">{galat}</div>}
      {rows?.length === 0 && <div className="kosong">Belum ada relawan aktif. Setujui dulu di Anggota &amp; Verifikasi.</div>}
      {rows?.length > 0 && <>
        <div className="field"><label>Cari nama</label><input value={cari} onChange={e => setCari(e.target.value)} /></div>
        <div className="field"><label>Pilih relawan</label><select value={pilih?.id || ''} onChange={e => { setPilih(rows.find(r => r.id === e.target.value) || null); setFoto(''); setGambar(''); setInfo(''); setNomor(rows.find(r => r.id === e.target.value)?.nomor_anggota || '') }}><option value="">— Pilih —</option>{cocok.map(r => <option key={r.id} value={r.id}>{r.nama_lengkap} · {r.asal || '-'}{r.nomor_anggota ? '' : ' · belum bernomor'}</option>)}</select></div>
      </>}
      {pilih && <>
        {prov && <form onSubmit={simpanNomor}><div className="field"><label>Nomor anggota (diisi Provinsi)</label><input value={nomor} maxLength={40} onChange={e => setNomor(e.target.value)} /></div><button className="btn btn-ghost" style={{ marginBottom: 12 }}>Simpan nomor</button></form>}
        {info && <div className="poster-pesan" role="status">{info}</div>}
        <div className="field"><label>Pas foto (boleh kosong)</label><input key={pilih.id} type="file" accept="image/*" onChange={e => { const x = e.target.files[0]; if (x) setFoto(URL.createObjectURL(x)) }} /></div>
        {!pilih.nomor_anggota && <div className="error-box">Kartu baru bisa dibuat setelah Provinsi memberi nomor anggota.</div>}
        {pilih.nomor_anggota && [['jabatan', 'Jabatan penanda tangan'], ['nama', 'Nama penanda tangan']].map(([k, n]) => <div className="field" key={k}><label>{n}</label><input value={ttd[k]} maxLength={60} onChange={e => setTtd({ ...ttd, [k]: e.target.value })} /></div>)}
        {gambar && <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>{[['depan', 'Depan'], ['belakang', 'Belakang']].map(([k, n]) => <div key={k} style={{ width: '100%', maxWidth: 320 }}>
          <img src={gambar[k]} alt={`Kartu ${n}`} style={{ width: '100%', borderRadius: 18, border: '1px solid var(--line)', display: 'block', marginBottom: 8 }} />
          <a className="btn btn-primary" href={gambar[k]} download={`kartu-${n.toLowerCase()}-${pilih.nama_lengkap}.png`} style={{ display: 'inline-block', textDecoration: 'none' }}>Unduh {n}</a>
        </div>)}</div>}
      </>}
    </div></div>
  )
}

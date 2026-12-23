'use client'
// Ruang pesan per daerah dengan PMI Provinsi
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import Sidebar from '@/components/Sidebar'

export default function Pesan() {
  const supabase = createClient()
  const [ruang, setRuang] = useState([])
  const [org, setOrg] = useState('')
  const [prov, setProv] = useState(false)
  const [daftar, setDaftar] = useState([])
  const [isi, setIsi] = useState('')
  const [galat, setGalat] = useState('')

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser()
      const p = (await supabase.from('profiles').select('role, organisasi_id').eq('id', u.user.id).single()).data
      const o = (await supabase.from('pmi_organisasi').select('id, nama, jenis').order('urut')).data || []
      const saya = o.find(x => x.id === p?.organisasi_id)
      const pv = p?.role === 'admin' || (p?.role === 'operator' && saya?.jenis === 'provinsi')
      const r = pv ? o.filter(x => x.jenis !== 'provinsi') : p?.role === 'operator' && saya ? [saya] : []
      setProv(pv); setRuang(r); setOrg(r[0]?.id || '')
      if (!r.length) setGalat('Akun ini tidak punya ruang pesan.')
    })()
  }, [])

  async function muat() {
    const { data, error } = await supabase.from('pmi_pesan').select('*').eq('organisasi_id', org).order('id', { ascending: false }).limit(200)
    if (error) return setGalat('Pesan belum bisa dimuat: ' + error.message)
    setGalat(''); setDaftar(data.reverse())
  }
  useEffect(() => {
    if (!org) return
    setDaftar([]); muat()
    const t = setInterval(muat, 8000)
    return () => clearInterval(t)
  }, [org])

  async function kirim(e) {
    e.preventDefault()
    const teks = isi.trim()
    if (!teks) return
    const { error } = await supabase.from('pmi_pesan').insert({ organisasi_id: org, isi: teks })
    if (error) return setGalat('Pesan gagal terkirim: ' + error.message)
    setIsi(''); muat()
  }

  return (
    <div className="app"><Sidebar /><div className="main">
      <div className="topbar"><div><h1>Pesan</h1><p className="desc">{prov ? 'Pilih daerah, lalu balas pesannya.' : 'Tanya PMI Provinsi atau laporkan data yang salah.'} Daerah lain tidak dapat membacanya.</p></div></div>
      {galat && <div className="error-box">{galat}</div>}
      {prov && <div className="field"><label>Daerah</label><select value={org} onChange={e => setOrg(e.target.value)}>{ruang.map(o => <option key={o.id} value={o.id}>{o.nama}</option>)}</select></div>}
      {org && <div className="panel"><div className="panel-body">
        <div style={{ maxHeight: '55vh', overflowY: 'auto', display: 'flex', flexDirection: 'column-reverse' }}>
          <div>
            {daftar.length === 0 && <div style={{ textAlign: 'center', padding: 24 }}>Belum ada pesan.</div>}
            {daftar.map(m => {
              const kita = m.dari_prov === prov
              return (
                <div key={m.id} style={{ display: 'flex', justifyContent: kita ? 'flex-end' : 'flex-start', marginBottom: 10 }}>
                  <div style={{ maxWidth: '80%', padding: '8px 12px', borderRadius: 14, background: kita ? '#8B1024' : '#F1ECE8', color: kita ? '#fff' : '#1B1715' }}>
                    <div style={{ fontSize: 12, fontWeight: 700 }}>{m.nama || 'Tanpa nama'} · {m.dari_prov ? 'Provinsi' : 'Daerah'}</div>
                    <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{m.isi}</div>
                    <div style={{ fontSize: 11, opacity: .75, textAlign: 'right' }}>{new Date(m.created_at).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        <form onSubmit={kirim} style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <input aria-label="Tulis pesan" placeholder="Tulis pesan…" maxLength={1000} value={isi} onChange={e => setIsi(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
          <button className="btn btn-primary">Kirim</button>
        </form>
      </div></div>}
    </div></div>
  )
}

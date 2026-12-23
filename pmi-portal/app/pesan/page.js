'use client'
// Ruang pesan per daerah dengan PMI Provinsi
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import Sidebar from '@/components/Sidebar'
import { ruangTerakhir } from '@/components/LencanaPesan'

export default function Pesan() {
  const supabase = createClient()
  const [ruang, setRuang] = useState([])
  const [org, setOrg] = useState('')
  const [prov, setProv] = useState(false)
  const [daftar, setDaftar] = useState([])
  const [isi, setIsi] = useState('')
  const [galat, setGalat] = useState('')
  const [akhir, setAkhir] = useState(new Map())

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
  async function muatRuang() {
    const { data, error } = await supabase.from('pmi_pesan').select('organisasi_id, dari_prov, isi, id').order('id', { ascending: false }).limit(1000)
    if (!error) setAkhir(ruangTerakhir(data))
  }
  useEffect(() => {
    if (!prov) return
    muatRuang()
    const t = setInterval(muatRuang, 8000)
    return () => clearInterval(t)
  }, [prov])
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
    setIsi(''); muat(); if (prov) muatRuang()
  }

  return (
    <div className="app"><Sidebar /><div className="main">
      <div className="topbar"><div><h1>Pesan</h1><p className="desc">{prov ? 'Pilih daerah, lalu balas pesannya.' : 'Tanya PMI Provinsi atau laporkan data yang salah.'} Daerah lain tidak dapat membacanya.</p></div></div>
      {galat && <div className="error-box">{galat}</div>}
      {prov && <div className="panel" style={{ marginBottom: 14, maxHeight: 280, overflowY: 'auto' }}>
        {[...ruang].sort((a, b) => (akhir.get(b.id)?.id || 0) - (akhir.get(a.id)?.id || 0)).map(o => {
          const m = akhir.get(o.id), perlu = m && !m.dari_prov
          return (
            <button key={o.id} type="button" aria-pressed={org === o.id} onClick={() => setOrg(o.id)} style={{ display: 'flex', gap: 10, width: '100%', alignItems: 'center', padding: '10px 16px', border: 0, borderBottom: '1px solid var(--line)', borderLeft: '5px solid ' + (org === o.id ? '#8B1024' : 'transparent'), background: perlu ? '#FDF0D5' : 'transparent', color: perlu ? '#1B1715' : 'inherit', cursor: 'pointer', textAlign: 'left', font: 'inherit' }}>
              <span style={{ flex: 1, minWidth: 0 }}><b>{o.nama}</b><span style={{ display: 'block', fontSize: 13, opacity: .75, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m ? (m.dari_prov ? 'Anda: ' : '') + m.isi : 'Belum ada pesan'}</span></span>
              {perlu && <b style={{ fontSize: 12, color: '#8A5A00' }}>Perlu dibalas</b>}
            </button>
          )
        })}
      </div>}
      {prov && org && <h3 style={{ marginBottom: 8 }}>{ruang.find(o => o.id === org)?.nama}</h3>}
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

'use client'
// Jumlah ruang yang pesan terakhirnya dari pihak lain (belum dibalas)
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'

export function ruangTerakhir(pesan) {
  const m = new Map()
  for (const p of pesan) if (!m.has(p.organisasi_id)) m.set(p.organisasi_id, p) // urut dari terbaru
  return m
}
export default function LencanaPesan() {
  const [n, setN] = useState(0)
  useEffect(() => {
    const supabase = createClient()
    let batal = false
    async function cek() {
      const { data: u } = await supabase.auth.getUser()
      if (!u?.user) return
      const p = (await supabase.from('profiles').select('role, organisasi_id').eq('id', u.user.id).single()).data
      const o = p?.organisasi_id ? (await supabase.from('pmi_organisasi').select('jenis').eq('id', p.organisasi_id).single()).data : null
      const prov = p?.role === 'admin' || o?.jenis === 'provinsi'
      const { data, error } = await supabase.from('pmi_pesan').select('organisasi_id, dari_prov').order('id', { ascending: false }).limit(1000)
      if (!batal && !error) setN([...ruangTerakhir(data).values()].filter(x => x.dari_prov !== prov).length)
    }
    cek()
    const t = setInterval(cek, 20000)
    return () => { batal = true; clearInterval(t) }
  }, [])
  return n > 0 ? <span aria-label={n + ' pesan belum dibalas'} style={{ marginLeft: 8, minWidth: 20, padding: '1px 6px', borderRadius: 99, background: '#FFB300', color: '#3A2500', fontSize: 12, fontWeight: 800, textAlign: 'center', display: 'inline-block' }}>{n}</span> : null
}

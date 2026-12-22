'use client'
// Profil akun: lihat PMI yang dipegang, ubah nama, dan ganti sandi
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import Sidebar from '@/components/Sidebar'

export default function Profil() {
  const supabase = createClient()
  const [p, setP] = useState(null)
  const [nama, setNama] = useState('')
  const [sandi, setSandi] = useState('')
  const [ulang, setUlang] = useState('')
  const [pesan, setPesan] = useState('')

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data } = await supabase.from('profiles').select('nama_lengkap, role, organisasi_id').eq('id', user.id).maybeSingle()
      const o = data?.organisasi_id ? (await supabase.from('pmi_organisasi').select('nama').eq('id', data.organisasi_id).maybeSingle()).data : null
      setP({ id: user.id, email: user.email, role: data?.role, org: o?.nama })
      setNama(data?.nama_lengkap || '')
    })()
  }, [])

  async function simpanNama(e) {
    e.preventDefault()
    const { error } = await supabase.from('profiles').update({ nama_lengkap: nama.trim() }).eq('id', p.id)
    setPesan(error ? 'Nama gagal disimpan.' : 'Nama tersimpan.')
  }
  async function gantiSandi(e) {
    e.preventDefault()
    if (sandi !== ulang) return setPesan('Ulangan sandi tidak sama.')
    const { error } = await supabase.auth.updateUser({ password: sandi })
    setPesan(error ? 'Sandi gagal diganti: ' + error.message : 'Sandi sudah diganti.')
    if (!error) { setSandi(''); setUlang('') }
  }

  return (
    <div className="app"><Sidebar /><div className="main">
      <div className="topbar"><div><h1>Profil Saya</h1><p className="desc">{p ? `${p.email} · ${p.role || '-'}${p.org ? ' · ' + p.org : ''}` : 'Memuat...'}</p></div></div>
      {pesan && <div className="poster-pesan" role="status">{pesan}</div>}
      <div className="panel" style={{ marginBottom: 16 }}><form className="panel-body" onSubmit={simpanNama}>
        <div className="field"><label>Nama lengkap</label><input required minLength={2} value={nama} onChange={e => setNama(e.target.value)} /></div>
        <button className="btn btn-primary" disabled={!p}>Simpan nama</button>
      </form></div>
      <div className="panel"><form className="panel-body" onSubmit={gantiSandi}>
        <div className="field"><label>Sandi baru (minimal 8 karakter)</label><input type="password" required minLength={8} value={sandi} onChange={e => setSandi(e.target.value)} /></div>
        <div className="field"><label>Ulangi sandi baru</label><input type="password" required minLength={8} value={ulang} onChange={e => setUlang(e.target.value)} /></div>
        <button className="btn btn-primary" disabled={!p}>Ganti sandi</button>
      </form></div>
    </div></div>
  )
}

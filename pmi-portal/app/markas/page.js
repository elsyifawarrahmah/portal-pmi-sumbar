'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import Sidebar from '@/components/Sidebar'
import DaftarMarkas from '@/components/DaftarMarkas'

export default function Markas() {
  const supabase = createClient()
  const [org, setOrg] = useState(undefined)

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: p } = await supabase.from('profiles').select('role, organisasi_id').eq('id', user.id).maybeSingle()
      const o = p?.role === 'operator' && p.organisasi_id ? (await supabase.from('pmi_organisasi').select('id, nama, jenis').eq('id', p.organisasi_id).maybeSingle()).data : null
      setOrg(o && o.jenis !== 'provinsi' ? o : null)
    })()
  }, [])

  return (
    <div className="app"><Sidebar /><div className="main">
      <div className="topbar"><div><h1>Daftar Markas</h1><p className="desc">{org ? `Isi Kepala Markas dan staf PMI ${org.nama}. PMI Provinsi dapat memantaunya.` : 'Kepala Markas dan staf dari PMI kab/kota.'}</p></div></div>
      {org !== undefined && <DaftarMarkas orgId={org?.id} bisaUbah={!!org} />}
    </div></div>
  )
}

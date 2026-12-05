'use client'
// Pengelolaan operator PMI. Admin dan operator PMI Provinsi menambah operator untuk PMI mana pun;
// operator PMI kab/kota hanya untuk PMI-nya sendiri. Mengubah peran akun tetap khusus admin.
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import Sidebar from '@/components/Sidebar'

const ROLE = { admin: 'Admin', operator: 'Operator', petugas: 'Petugas', viewer: 'Hanya melihat' }
const acak = () => { const h = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; const a = new Uint32Array(10); crypto.getRandomValues(a); a.forEach(v => { s += h[v % h.length] }); return s }

export default function Operator() {
  const supabase = createClient()
  const [me, setMe] = useState(null)
  const [orgSaya, setOrgSaya] = useState(null)
  const [uid, setUid] = useState(null)
  const [akun, setAkun] = useState([])
  const [orgs, setOrgs] = useState([])
  const [muat, setMuat] = useState(true)
  const [tab, setTab] = useState('operator')
  const [pesan, setPesan] = useState('')
  const [f, setF] = useState({ nama: '', email: '', password: '', organisasi_id: '' })
  const [kirim, setKirim] = useState(false)
  const [hasil, setHasil] = useState(null)
  const [tanpaKunci, setTanpaKunci] = useState(false)

  const info = t => { setPesan(t); clearTimeout(info.t); info.t = setTimeout(() => setPesan(''), 5000) }
  async function muatData() {
    const { data: u } = await supabase.auth.getUser()
    let role = '', orgId = null
    if (u?.user) { const r = await supabase.from('profiles').select('role, organisasi_id').eq('id', u.user.id).maybeSingle(); role = r.data?.role || ''; orgId = r.data?.organisasi_id || null }
    setMe(role); setOrgSaya(orgId); setUid(u?.user?.id || null)
    // Admin membaca semua akun; operator memakai fungsi yang hanya mengembalikan operator dalam cakupannya
    const [a, o] = await Promise.all([
      role === 'admin'
        ? supabase.from('profiles').select('id, nama_lengkap, role, organisasi_id, last_seen').order('nama_lengkap')
        : role === 'operator' ? supabase.rpc('pd_daftar_operator') : Promise.resolve({ data: [] }),
      supabase.from('pmi_organisasi').select('id, nama, jenis, urut').order('urut'),
    ])
    setAkun((a.data || []).map(x => ({ role: 'operator', ...x }))); setOrgs(o.data || [])
    // Operator kota: PMI-nya langsung terpilih di formulir
    if (role === 'operator' && orgId) setF(p => ({ ...p, organisasi_id: p.organisasi_id || orgId }))
    setMuat(false)
  }
  useEffect(() => { muatData() }, [])

  const namaOrg = id => orgs.find(o => o.id === id)?.nama
  const adalahAdmin = me === 'admin'
  const orgPegang = orgs.find(o => o.id === orgSaya)
  // PMI yang boleh dipilih saat menambah operator: admin dan operator Provinsi = semua, operator kota = PMI-nya saja
  // Operator Provinsi menambah operator untuk PMI kab/kota mana pun; operator Provinsi baru hanya oleh admin
  const orgBisa = adalahAdmin ? orgs : orgPegang?.jenis === 'provinsi' ? orgs.filter(o => o.jenis !== 'provinsi') : orgs.filter(o => o.id === orgSaya)
  const tampil = useMemo(() => tab === 'operator' ? akun.filter(a => a.role === 'operator') : akun, [akun, tab])

  async function ubah(a, patch) {
    const baru = { ...a, ...patch }
    if (baru.role === 'operator' && !baru.organisasi_id) { setAkun(p => p.map(x => x.id === a.id ? baru : x)); info('Pilih PMI untuk operator ini, lalu perubahan tersimpan.'); return }
    const { error } = await supabase.from('profiles').update({ role: baru.role, organisasi_id: baru.role === 'operator' ? baru.organisasi_id : null }).eq('id', a.id)
    if (error) { info('Gagal menyimpan: ' + error.message); return }
    setAkun(p => p.map(x => x.id === a.id ? baru : x)); info(`${a.nama_lengkap || 'Akun'} diperbarui.`)
  }

  async function tambah(e) {
    e.preventDefault(); setKirim(true); setHasil(null); setTanpaKunci(false)
    try {
      const res = await fetch('/api/operator', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) })
      const j = await res.json().catch(() => ({}))
      if (res.status === 501) setTanpaKunci(true)
      else if (!res.ok) info(j.pesan || 'Gagal menambah operator.')
      else { setHasil({ email: f.email, password: f.password, org: namaOrg(f.organisasi_id) }); setF({ nama: '', email: '', password: '', organisasi_id: f.organisasi_id }); muatData() }
    } catch { info('Tidak dapat terhubung ke server.') }
    setKirim(false)
  }

  if (!muat && me !== 'admin' && me !== 'operator') return (
    <div className="app"><Sidebar /><div className="main"><div className="topbar"><div><h1>Operator</h1></div></div><div className="kosong">Halaman ini hanya untuk admin dan operator PMI.</div></div></div>
  )

  return (
    <div className="app">
      <Sidebar />
      <div className="main">
        <div className="topbar"><div><h1>Operator PMI</h1>
          <p className="desc">Operator PMI kab/kota hanya melihat dan mengelola relawan PMI-nya sendiri. Admin dan operator PMI Provinsi dapat memantau semuanya. {adalahAdmin ? 'Anda dapat menambah operator untuk PMI mana pun.' : orgPegang?.jenis === 'provinsi' ? 'Anda dapat menambah operator untuk PMI kota/kabupaten mana pun.' : `Anda dapat menambah operator untuk PMI ${orgPegang?.nama || 'Anda'}.`}</p></div></div>
        {pesan && <div className="poster-pesan" role="status">{pesan}</div>}

        <div className="panel" style={{ marginBottom: 16 }}>
          <div className="panel-head"><h3>Tambah operator baru</h3></div>
          <form className="panel-body" onSubmit={tambah}>
            <div className="pf-grid">
              <label>Nama lengkap<input required minLength={2} value={f.nama} onChange={e => setF({ ...f, nama: e.target.value })} placeholder="Nama operator" /></label>
              <label>Email<input required type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="email@contoh.com" /></label>
              <label>PMI yang dipegang<select required value={f.organisasi_id} onChange={e => setF({ ...f, organisasi_id: e.target.value })}>{orgBisa.length > 1 && <option value="">Pilih PMI…</option>}{orgBisa.map(o => <option key={o.id} value={o.id}>{o.jenis === 'provinsi' ? 'PMI Provinsi (memantau semua)' : 'PMI ' + o.nama}</option>)}</select></label>
              <label>Kata sandi sementara<span style={{ display: 'flex', gap: 8 }}><input required minLength={8} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} placeholder="Minimal 8 karakter" style={{ flex: 1, minWidth: 0 }} /><button type="button" className="btn btn-ghost" onClick={() => setF({ ...f, password: acak() })}>Buat acak</button></span></label>
            </div>
            <div style={{ marginTop: 14 }}><button className="btn btn-primary" disabled={kirim}>{kirim ? 'Membuat akun…' : 'Tambah Operator'}</button></div>
            {hasil && <div className="poster-pesan" style={{ marginTop: 12 }}>Operator dibuat untuk <b>PMI {hasil.org}</b>. Berikan data masuk ini kepada yang bersangkutan dan minta ia mengganti kata sandinya:<br /><b>Email:</b> {hasil.email} &nbsp; <b>Kata sandi sementara:</b> {hasil.password}</div>}
            {tanpaKunci && (
              <div className="pl-warn" style={{ marginTop: 12, display: 'block' }}>
                <b>Pembuatan akun otomatis belum aktif</b> karena kunci layanan Supabase belum dipasang di server. Ada dua cara:
                <ol style={{ margin: '6px 0 0', paddingLeft: 20 }}>
                  <li><b>Tanpa pengaturan tambahan:</b> minta calon operator membuka halaman login lalu menekan &quot;Daftar di sini&quot;. Setelah akunnya muncul di tabel di bawah (tab &quot;Semua akun&quot;), ubah perannya menjadi <b>Operator</b> dan pilih PMI-nya.</li>
                  <li><b>Otomatis:</b> di Vercel (Settings, Environment Variables) tambahkan <code>SUPABASE_SERVICE_ROLE_KEY</code> berisi kunci &quot;service_role&quot; dari Supabase (Project Settings, API), lalu Redeploy. Kunci ini rahasia, jangan dibagikan.</li>
                </ol>
              </div>
            )}
          </form>
        </div>

        <div className="agt-bar"><span style={{ display: 'flex', gap: 6 }}>
          {(adalahAdmin ? [['operator', 'Operator'], ['semua', 'Semua akun']] : [['operator', 'Operator']]).map(([k, n]) => <button key={k} type="button" className={'qr-chips-btn' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{n}</button>)}
        </span><span>{tampil.length} akun</span></div>

        {muat ? <div className="kosong">Memuat…</div> : tampil.length === 0 ? <div className="kosong">{tab === 'operator' ? 'Belum ada operator. Tambahkan lewat formulir di atas.' : 'Belum ada akun.'}</div> : (
          <div className="agt-daftar">{tampil.map(a => (
            <div key={a.id} className="agt-kartu" style={{ padding: '12px 14px', display: 'grid', gap: 8 }}>
              <div><div className="agt-nama">{a.nama_lengkap || '(tanpa nama)'}</div>
                <div className="agt-sub">{a.last_seen ? 'Terakhir online ' + new Date(a.last_seen).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Belum pernah online'}</div></div>
              {adalahAdmin && a.id === uid ? (
                <div className="agt-sub">Ini akun Anda sendiri. Peran tidak bisa diubah dari sini supaya Anda tidak kehilangan akses admin. Minta admin lain jika perlu.</div>
              ) : adalahAdmin ? (
                <div className="pf-grid" style={{ marginTop: 0 }}>
                  <label>Peran<select value={a.role} onChange={e => ubah(a, { role: e.target.value })}>{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                  <label>PMI<select value={a.organisasi_id || ''} disabled={a.role !== 'operator'} onChange={e => ubah(a, { organisasi_id: e.target.value || null })}><option value="">{a.role === 'operator' ? 'Pilih PMI…' : '-'}</option>{orgs.map(o => <option key={o.id} value={o.id}>{o.nama}</option>)}</select></label>
                </div>
              ) : <div className="agt-sub">Operator · PMI {namaOrg(a.organisasi_id) || '-'} (perubahan peran hanya oleh admin)</div>}
            </div>))}</div>
        )}
      </div>
    </div>
  )
}

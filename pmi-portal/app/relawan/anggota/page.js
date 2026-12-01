'use client'
// Anggota relawan yang mendaftar (lewat QR atau manual): monitor, verifikasi, dan ekspor.
// Operator hanya melihat/mengelola relawan PMI-nya; admin dan operator Provinsi memantau semua PMI.
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase-browser'
import Sidebar from '@/components/Sidebar'
import { JENIS_RELAWAN, labelJenis, STATUS_RELAWAN } from '@/lib/relawan'

const waLink = hp => { const d = String(hp || '').replace(/[^0-9]/g, ''); return d ? 'https://wa.me/' + (d.startsWith('0') ? '62' + d.slice(1) : d) : '#' }
const umur = t => { if (!t) return ''; const l = new Date(t), n = new Date(); let a = n.getFullYear() - l.getFullYear(); if (n < new Date(n.getFullYear(), l.getMonth(), l.getDate())) a--; return a >= 0 ? a + ' th' : '' }
const BARU = { organisasi_id: '', jenis: 'pmr_madya', nama_lengkap: '', no_hp: '', jenis_kelamin: '', tanggal_lahir: '', asal: '', kelas: '', alamat: '' }

export default function Anggota() {
  const supabase = createClient()
  const [rows, setRows] = useState([])
  const [orgs, setOrgs] = useState([])
  const [profil, setProfil] = useState(null)
  const [uid, setUid] = useState(null)
  const [muat, setMuat] = useState(true)
  const [galatMuat, setGalatMuat] = useState('')
  const [fOrg, setFOrg] = useState('')
  const [fJenis, setFJenis] = useState('')
  const [fStatus, setFStatus] = useState('')
  const [cari, setCari] = useState('')
  const [buka, setBuka] = useState(null)
  const [pesan, setPesan] = useState('')
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState(BARU)
  const [simpan, setSimpan] = useState(false)

  const info = t => { setPesan(t); clearTimeout(info.t); info.t = setTimeout(() => setPesan(''), 4500) }

  async function muatData() {
    setMuat(true)
    const { data: u } = await supabase.auth.getUser()
    setUid(u?.user?.id || null)
    if (u?.user) { const r = await supabase.from('profiles').select('role, organisasi_id').eq('id', u.user.id).maybeSingle(); setProfil(r.data) }
    const { data: o } = await supabase.from('pmi_organisasi').select('id, slug, nama, jenis, urut').order('urut')
    setOrgs(o || [])
    const { data, error } = await supabase.from('relawan_anggota').select('*, pmi_organisasi(nama, slug)').order('created_at', { ascending: false }).limit(5000)
    if (error) {
      const belum = error.code === '42P01' || error.code === 'PGRST205' || /relawan_anggota/.test(error.message || '')
      setGalatMuat(belum ? 'Tabel relawan_anggota belum dibuat. Jalankan supabase-migrasi-relawan-pendaftaran.sql di Supabase (SQL Editor) satu kali.' : 'Gagal memuat: ' + error.message)
      setRows([])
    } else { setGalatMuat(''); setRows(data || []) }
    setMuat(false)
  }
  useEffect(() => { muatData() }, [])

  const role = profil?.role
  const orgSaya = orgs.find(o => o.id === profil?.organisasi_id)
  const bolehKelola = r => role === 'admin' || (role === 'operator' && r.organisasi_id === profil?.organisasi_id)
  const adaBanyakOrg = useMemo(() => new Set(rows.map(r => r.organisasi_id)).size > 1 || role === 'admin' || orgSaya?.jenis === 'provinsi', [rows, role, orgSaya])
  const orgBisaTambah = role === 'admin' ? orgs : orgs.filter(o => o.id === profil?.organisasi_id)

  const tersaring = useMemo(() => {
    const k = cari.trim().toLowerCase()
    return rows.filter(r => (!fOrg || r.organisasi_id === fOrg) && (!fJenis || r.jenis === fJenis) && (!fStatus || r.status === fStatus)
      && (!k || [r.nama_lengkap, r.asal, r.no_hp, r.kelas].some(x => String(x || '').toLowerCase().includes(k))))
  }, [rows, fOrg, fJenis, fStatus, cari])

  const hit = (arr, f) => arr.filter(f).length
  const ringkas = { total: rows.length, menunggu: hit(rows, r => r.status === 'menunggu'), aktif: hit(rows, r => r.status === 'aktif'), lain: hit(rows, r => r.status === 'ditolak' || r.status === 'nonaktif') }
  const rekap = useMemo(() => {
    const m = {}
    rows.forEach(r => {
      const k = r.organisasi_id; m[k] = m[k] || { id: k, nama: r.pmi_organisasi?.nama || '-', total: 0, menunggu: 0, aktif: 0, pmr: 0, ksr: 0, tsr: 0, dds: 0 }
      const x = m[k]; x.total++; if (r.status === 'menunggu') x.menunggu++; if (r.status === 'aktif') x.aktif++
      if (r.jenis.startsWith('pmr')) x.pmr++; else x[r.jenis]++
    })
    return Object.values(m).sort((a, b) => b.total - a.total)
  }, [rows])

  async function ubahStatus(r, status) {
    const { error } = await supabase.from('relawan_anggota').update({ status, diverifikasi_oleh: uid, diverifikasi_at: new Date().toISOString() }).eq('id', r.id)
    if (error) { info('Gagal: ' + error.message); return }
    setRows(p => p.map(x => x.id === r.id ? { ...x, status } : x)); info(`${r.nama_lengkap}: ${STATUS_RELAWAN[status].label}`)
  }
  async function hapus(r) {
    if (!confirm(`Hapus data ${r.nama_lengkap}? Tindakan ini tidak dapat dibatalkan.`)) return
    const { error } = await supabase.from('relawan_anggota').delete().eq('id', r.id)
    if (error) { info('Gagal menghapus: ' + error.message); return }
    setRows(p => p.filter(x => x.id !== r.id)); info('Data dihapus.')
  }
  const menungguBisa = tersaring.filter(r => r.status === 'menunggu' && bolehKelola(r))
  async function setujuiSemua() {
    if (!menungguBisa.length || !confirm(`Setujui ${menungguBisa.length} pendaftar yang tampil?`)) return
    const ids = menungguBisa.map(r => r.id)
    const { error } = await supabase.from('relawan_anggota').update({ status: 'aktif', diverifikasi_oleh: uid, diverifikasi_at: new Date().toISOString() }).in('id', ids)
    if (error) { info('Gagal: ' + error.message); return }
    setRows(p => p.map(x => ids.includes(x.id) ? { ...x, status: 'aktif' } : x)); info(`${ids.length} pendaftar disetujui.`)
  }

  async function tambah(e) {
    e.preventDefault(); setSimpan(true)
    const org = form.organisasi_id || orgBisaTambah[0]?.id
    const { data, error } = await supabase.from('relawan_anggota').insert({
      organisasi_id: org, jenis: form.jenis, status: 'aktif', sumber: 'manual', nama_lengkap: form.nama_lengkap.trim(), no_hp: form.no_hp.replace(/[^0-9+]/g, ''),
      jenis_kelamin: form.jenis_kelamin || null, tanggal_lahir: form.tanggal_lahir || null, asal: form.asal || null, kelas: form.kelas || null, alamat: form.alamat || null,
      diverifikasi_oleh: uid, diverifikasi_at: new Date().toISOString(),
    }).select('*, pmi_organisasi(nama, slug)').single()
    setSimpan(false)
    if (error) { info(error.code === '23505' ? 'Relawan dengan nama dan nomor HP yang sama sudah ada.' : 'Gagal menyimpan: ' + error.message); return }
    setRows(p => [data, ...p]); setModal(false); setForm(BARU); info('Relawan ditambahkan.')
  }

  async function unduhExcel() {
    const XLSX = await import('xlsx')
    const aoa = [['PMI', 'Jenis', 'Status', 'Nama', 'Jenis kelamin', 'Tanggal lahir', 'Asal sekolah/instansi', 'Kelas', 'Alamat', 'No HP', 'Email', 'Gol. darah', 'Kontak darurat', 'HP darurat', 'Tanggal daftar', 'Sumber'],
      ...tersaring.map(r => [r.pmi_organisasi?.nama, labelJenis(r.jenis), STATUS_RELAWAN[r.status]?.label, r.nama_lengkap, r.jenis_kelamin, r.tanggal_lahir, r.asal, r.kelas, r.alamat, r.no_hp, r.email, r.gol_darah, r.kontak_darurat_nama, r.kontak_darurat_hp, new Date(r.created_at).toLocaleString('id-ID'), r.sumber])]
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Relawan')
    if (adaBanyakOrg) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['PMI', 'Total', 'Menunggu', 'Aktif', 'PMR', 'KSR', 'TSR', 'DDS'], ...rekap.map(x => [x.nama, x.total, x.menunggu, x.aktif, x.pmr, x.ksr, x.tsr, x.dds])]), 'Rekap per PMI')
    XLSX.writeFile(wb, `relawan-terdaftar-${new Date().toISOString().slice(0, 10)}.xlsx`)
  }

  return (
    <div className="app">
      <Sidebar />
      <div className="main">
        <div className="topbar">
          <div><h1>Anggota &amp; Verifikasi Relawan</h1>
            <p className="desc">{role === 'operator' && orgSaya?.jenis !== 'provinsi' ? `Pendaftar relawan PMI ${orgSaya?.nama || ''}.` : 'Pantau pendaftar relawan dari seluruh PMI kab/kota.'} Pendaftar baru dari kode QR menunggu persetujuan di sini.</p></div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link href="/relawan/pendaftaran" className="btn btn-ghost">Kode QR Pendaftaran</Link>
            {(role === 'admin' || role === 'operator') && <button className="btn btn-primary" onClick={() => { setForm({ ...BARU, organisasi_id: orgBisaTambah[0]?.id || '' }); setModal(true) }}>+ Tambah Manual</button>}
          </div>
        </div>

        {galatMuat && <div className="kosong">{galatMuat}</div>}
        {pesan && <div className="poster-pesan" role="status">{pesan}</div>}

        {!galatMuat && <>
          <div className="angka-grid">
            <div className="angka-kotak" style={{ '--warna': '#1F5E99' }}><div className="angka-nilai">{ringkas.total.toLocaleString('id-ID')}</div><div className="angka-judul">Total pendaftar</div><div className="angka-ket">Semua status</div></div>
            <div className="angka-kotak" style={{ '--warna': '#B7791F' }}><div className="angka-nilai">{ringkas.menunggu.toLocaleString('id-ID')}</div><div className="angka-judul">Menunggu verifikasi</div><div className="angka-ket">Perlu ditinjau pengurus</div></div>
            <div className="angka-kotak" style={{ '--warna': '#2D6A4F' }}><div className="angka-nilai">{ringkas.aktif.toLocaleString('id-ID')}</div><div className="angka-judul">Relawan aktif</div><div className="angka-ket">Sudah disetujui</div></div>
            <div className="angka-kotak" style={{ '--warna': '#6B5B5D' }}><div className="angka-nilai">{ringkas.lain.toLocaleString('id-ID')}</div><div className="angka-judul">Ditolak / nonaktif</div><div className="angka-ket">Tidak dihitung aktif</div></div>
          </div>

          {adaBanyakOrg && rekap.length > 0 && (
            <div className="panel" style={{ marginBottom: 16 }}>
              <div className="panel-head"><h3>Rekap per PMI</h3></div>
              <div className="panel-body" style={{ overflowX: 'auto' }}>
                <table className="rekap-tabel"><thead><tr><th>PMI</th><th>Total</th><th>Menunggu</th><th>Aktif</th><th>PMR</th><th>KSR</th><th>TSR</th><th>DDS</th></tr></thead>
                  <tbody>{rekap.map(x => <tr key={x.id} className={fOrg === x.id ? 'on' : ''} onClick={() => setFOrg(fOrg === x.id ? '' : x.id)}><td>{x.nama}</td><td><b>{x.total}</b></td><td>{x.menunggu || '-'}</td><td>{x.aktif || '-'}</td><td>{x.pmr || '-'}</td><td>{x.ksr || '-'}</td><td>{x.tsr || '-'}</td><td>{x.dds || '-'}</td></tr>)}</tbody></table>
                <p className="poster-bantu" style={{ margin: '8px 0 0' }}>Klik baris untuk menyaring daftar di bawah menurut PMI tersebut.</p>
              </div>
            </div>
          )}

          <div className="agt-saring">
            <input className="agt-cari" placeholder="Cari nama, sekolah, atau nomor HP…" value={cari} onChange={e => setCari(e.target.value)} />
            {adaBanyakOrg && <select value={fOrg} onChange={e => setFOrg(e.target.value)}><option value="">Semua PMI</option>{orgs.map(o => <option key={o.id} value={o.id}>{o.nama}</option>)}</select>}
            <select value={fJenis} onChange={e => setFJenis(e.target.value)}><option value="">Semua jenis</option>{JENIS_RELAWAN.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
            <select value={fStatus} onChange={e => setFStatus(e.target.value)}><option value="">Semua status</option>{Object.entries(STATUS_RELAWAN).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          </div>
          <div className="agt-bar">
            <span>{tersaring.length.toLocaleString('id-ID')} data</span>
            <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {menungguBisa.length > 0 && <button className="btn btn-primary" onClick={setujuiSemua}>Setujui {menungguBisa.length} yang menunggu</button>}
              <button className="btn btn-ghost" onClick={unduhExcel} disabled={!tersaring.length}>Unduh Excel</button>
            </span>
          </div>

          {muat ? <div className="kosong">Memuat…</div> : tersaring.length === 0 ? <div className="kosong">{rows.length === 0 ? 'Belum ada pendaftar. Bagikan kode QR dari menu Pendaftaran QR agar calon relawan bisa mendaftar.' : 'Tidak ada data yang cocok dengan penyaringan.'}</div> : (
            <div className="agt-daftar">
              {tersaring.map(r => { const st = STATUS_RELAWAN[r.status] || STATUS_RELAWAN.menunggu, kelola = bolehKelola(r), terbuka = buka === r.id; return (
                <div key={r.id} className="agt-kartu">
                  <div className="agt-atas" onClick={() => setBuka(terbuka ? null : r.id)} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && setBuka(terbuka ? null : r.id)}>
                    <div style={{ minWidth: 0 }}>
                      <div className="agt-nama">{r.nama_lengkap}</div>
                      <div className="agt-sub">{[r.asal, r.kelas, umur(r.tanggal_lahir)].filter(Boolean).join(' · ') || '-'}{adaBanyakOrg ? ` · PMI ${r.pmi_organisasi?.nama || ''}` : ''}</div>
                    </div>
                    <div className="agt-chips"><span className="agt-chip" style={{ background: '#FDECEE', color: '#C8102E' }}>{labelJenis(r.jenis)}</span><span className="agt-chip" style={{ background: st.bg, color: st.warna }}>{st.label}</span></div>
                  </div>
                  {terbuka && (
                    <div className="agt-rinci">
                      <div><b>HP/WA:</b> <a href={waLink(r.no_hp)} target="_blank" rel="noreferrer">{r.no_hp}</a></div>
                      {r.email && <div><b>Email:</b> {r.email}</div>}
                      {r.alamat && <div><b>Alamat:</b> {r.alamat}</div>}
                      <div><b>Jenis kelamin:</b> {r.jenis_kelamin === 'L' ? 'Laki-laki' : r.jenis_kelamin === 'P' ? 'Perempuan' : '-'} · <b>Gol. darah:</b> {r.gol_darah || '-'}</div>
                      {(r.kontak_darurat_nama || r.kontak_darurat_hp) && <div><b>Kontak darurat:</b> {r.kontak_darurat_nama} {r.kontak_darurat_hp}</div>}
                      <div className="agt-sub">Daftar {new Date(r.created_at).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · {r.sumber === 'qr' ? 'lewat QR' : 'input manual'}</div>
                      {kelola ? (
                        <div className="agt-aksi">
                          {r.status !== 'aktif' && <button className="btn btn-primary" onClick={() => ubahStatus(r, 'aktif')}>Setujui</button>}
                          {r.status === 'menunggu' && <button className="btn btn-ghost" onClick={() => ubahStatus(r, 'ditolak')}>Tolak</button>}
                          {r.status === 'aktif' && <button className="btn btn-ghost" onClick={() => ubahStatus(r, 'nonaktif')}>Nonaktifkan</button>}
                          <button className="btn btn-ghost" style={{ color: '#B3261E' }} onClick={() => hapus(r)}>Hapus</button>
                        </div>
                      ) : <div className="agt-sub">Hanya dapat dilihat (data milik PMI lain).</div>}
                    </div>
                  )}
                </div>) })}
            </div>
          )}
        </>}
      </div>

      {modal && (
        <div className="modal-ov" onClick={e => { if (e.target === e.currentTarget) setModal(false) }}>
          <form className="modal-kotak" onSubmit={tambah} style={{ maxWidth: 540 }}>
            <div className="modal-kepala"><h3 style={{ margin: 0 }}>Tambah Relawan Manual</h3><button type="button" onClick={() => setModal(false)} className="modal-x" aria-label="Tutup">&times;</button></div>
            <div className="modal-isi">
              <div className="pf-grid">
                {orgBisaTambah.length > 1 && <label className="pf-lebar">PMI<select value={form.organisasi_id} onChange={e => setForm({ ...form, organisasi_id: e.target.value })}>{orgBisaTambah.map(o => <option key={o.id} value={o.id}>{o.nama}</option>)}</select></label>}
                <label>Jenis<select value={form.jenis} onChange={e => setForm({ ...form, jenis: e.target.value })}>{JENIS_RELAWAN.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
                <label>Jenis kelamin<select value={form.jenis_kelamin} onChange={e => setForm({ ...form, jenis_kelamin: e.target.value })}><option value="">-</option><option value="L">Laki-laki</option><option value="P">Perempuan</option></select></label>
                <label className="pf-lebar">Nama lengkap *<input required minLength={3} value={form.nama_lengkap} onChange={e => setForm({ ...form, nama_lengkap: e.target.value })} /></label>
                <label>No. HP/WA *<input required type="tel" value={form.no_hp} onChange={e => setForm({ ...form, no_hp: e.target.value })} /></label>
                <label>Tanggal lahir<input type="date" value={form.tanggal_lahir} onChange={e => setForm({ ...form, tanggal_lahir: e.target.value })} /></label>
                <label>Asal sekolah/instansi<input value={form.asal} onChange={e => setForm({ ...form, asal: e.target.value })} /></label>
                <label>Kelas<input value={form.kelas} onChange={e => setForm({ ...form, kelas: e.target.value })} /></label>
                <label className="pf-lebar">Alamat<input value={form.alamat} onChange={e => setForm({ ...form, alamat: e.target.value })} /></label>
              </div>
            </div>
            <div className="modal-kaki"><button type="button" className="btn btn-ghost" onClick={() => setModal(false)}>Batal</button><button type="submit" className="btn btn-primary" disabled={simpan}>{simpan ? 'Menyimpan…' : 'Simpan'}</button></div>
          </form>
        </div>
      )}
    </div>
  )
}

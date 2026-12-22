'use client'
// Kepala Markas dan staf. orgId kosong = semua PMI yang boleh dilihat. bisaUbah = tampilkan formulir.
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'

export default function DaftarMarkas({ orgId, bisaUbah }) {
  const supabase = createClient()
  const [rows, setRows] = useState([])
  const [f, setF] = useState({ jabatan: 'Staf', nama: '', tugas: '' })
  const [pesan, setPesan] = useState('')

  async function muat() {
    let q = supabase.from('pmi_markas_staf').select('*, pmi_organisasi(nama, urut)').order('jabatan').order('created_at')
    if (orgId) q = q.eq('organisasi_id', orgId)
    const { data, error } = await q
    if (error) return setPesan('Daftar markas belum aktif atau gagal dimuat.')
    setRows((data || []).sort((a, b) => (a.pmi_organisasi?.urut || 0) - (b.pmi_organisasi?.urut || 0)))
  }
  useEffect(() => { muat() }, [orgId])

  async function tambah(e) {
    e.preventDefault()
    const { error } = await supabase.from('pmi_markas_staf').insert({ organisasi_id: orgId, jabatan: f.jabatan, nama: f.nama.trim(), tugas: f.tugas.trim() || null })
    if (error) return setPesan('Gagal menyimpan: ' + error.message)
    setF({ jabatan: 'Staf', nama: '', tugas: '' }); setPesan(''); muat()
  }
  async function hapus(r) {
    if (!window.confirm('Hapus ' + r.nama + '?')) return
    const { error } = await supabase.from('pmi_markas_staf').delete().eq('id', r.id)
    if (error) return setPesan('Gagal menghapus: ' + error.message)
    muat()
  }

  return (
    <div className="panel" style={{ marginBottom: 16 }}>
      <div className="panel-head"><h3>Kepala Markas dan Staf</h3></div>
      <div className="panel-body">
        {pesan && <div className="error-box">{pesan}</div>}
        {bisaUbah && orgId && (
          <form onSubmit={tambah}>
            <div className="field"><label>Jabatan</label><select value={f.jabatan} onChange={e => setF({ ...f, jabatan: e.target.value })}><option>Kepala Markas</option><option>Staf</option></select></div>
            <div className="field"><label>Nama lengkap</label><input required minLength={2} maxLength={100} value={f.nama} onChange={e => setF({ ...f, nama: e.target.value })} /></div>
            <div className="field"><label>Bagian / tugas (boleh kosong)</label><input value={f.tugas} onChange={e => setF({ ...f, tugas: e.target.value })} /></div>
            <button className="btn btn-primary" style={{ marginBottom: 14 }}>Tambah</button>
          </form>
        )}
        {rows.length === 0 && <div>Belum ada data.</div>}
        {rows.map(r => (
          <div key={r.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', borderTop: '1px solid var(--line)' }}>
            <div style={{ flex: 1 }}><b>{r.nama}</b><div style={{ fontSize: 13 }}>{r.jabatan}{r.tugas ? ' · ' + r.tugas : ''}{!orgId ? ' · ' + (r.pmi_organisasi?.nama || '') : ''}</div></div>
            {bisaUbah && <button type="button" className="btn btn-ghost" onClick={() => hapus(r)}>Hapus</button>}
          </div>
        ))}
      </div>
    </div>
  )
}

'use client'
// Kepala Markas dan staf. orgId kosong = semua PMI yang boleh dilihat. bisaUbah = tampilkan formulir.
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'

export default function DaftarMarkas({ orgId, bisaUbah }) {
  const supabase = createClient()
  const [rows, setRows] = useState([])
  const [f, setF] = useState({ jabatan: 'Staf', nama: '', tugas: '' })
  const [pesan, setPesan] = useState('')
  const [ubah, setUbah] = useState(null)
  const [buka, setBuka] = useState(null)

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
  async function simpanUbah(e) {
    e.preventDefault()
    const { data, error } = await supabase.from('pmi_markas_staf').update({ jabatan: ubah.jabatan, nama: ubah.nama.trim(), tugas: (ubah.tugas || '').trim() || null }).eq('id', ubah.id).select('id')
    if (error || !data?.length) return setPesan('Gagal menyimpan: ' + (error?.message || 'tidak ada izin.'))
    setUbah(null); setPesan(''); muat()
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
        {rows.length === 0 && <div style={{ textAlign: 'center', padding: 24, border: '1px dashed var(--line)', borderRadius: 14 }}>Belum ada Kepala Markas atau staf yang diisi.</div>}
        {rows.map(r => {
          const terbuka = buka === r.id
          const inisial = r.nama.trim().split(/\s+/).slice(0, 2).map(k => k[0]).join('').toUpperCase()
          return (
            <div key={r.id} style={{ borderTop: '1px dashed var(--line)' }}>
              <button type="button" onClick={() => setBuka(terbuka ? null : r.id)} aria-expanded={terbuka} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, width: '100%', alignItems: 'center', padding: '14px 0', background: 'none', border: 0, cursor: 'pointer', textAlign: 'left', font: 'inherit' }}>
                <span style={{ flex: '1 1 160px', fontWeight: 600, color: 'var(--ink-soft)' }}>{r.jabatan}</span>
                <span style={{ flex: '2 1 200px', fontWeight: r.jabatan === 'Kepala Markas' ? 700 : 500 }}>{r.nama}</span>
                <span style={{ color: '#8B1024', fontSize: 13, fontWeight: 700 }}>{terbuka ? 'Tutup ▴' : 'Lihat ▾'}</span>
              </button>
              {terbuka && (
                <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', padding: 16, marginBottom: 14, borderRadius: 14, background: '#FBECEE', color: '#1B1715' }}>
                  <div aria-hidden="true" style={{ width: 64, height: 64, borderRadius: '50%', background: '#8B1024', color: '#fff', fontWeight: 700, fontSize: 20, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{inisial}</div>
                  <div style={{ flex: 1, minWidth: 180, lineHeight: 1.7 }}>
                    <div style={{ fontWeight: 700, fontSize: 18 }}>{r.nama}</div>
                    <div>Jabatan: {r.jabatan}</div>
                    <div>Bagian / tugas: {r.tugas || 'belum diisi'}</div>
                    <div>PMI: {r.pmi_organisasi?.nama || '-'}</div>
                    <div>Diisi pada: {new Date(r.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
                  </div>
                  {bisaUbah && <><button type="button" className="btn btn-ghost" onClick={() => setUbah({ ...r, tugas: r.tugas || '' })}>Ubah</button><button type="button" className="btn btn-ghost" onClick={() => hapus(r)}>Hapus</button></>}
                  {ubah?.id === r.id && (
                    <form onSubmit={simpanUbah} style={{ width: '100%' }}>
                      <div className="field"><label>Jabatan</label><select value={ubah.jabatan} onChange={e => setUbah({ ...ubah, jabatan: e.target.value })}><option>Kepala Markas</option><option>Staf</option></select></div>
                      <div className="field"><label>Nama lengkap</label><input required minLength={2} maxLength={100} value={ubah.nama} onChange={e => setUbah({ ...ubah, nama: e.target.value })} /></div>
                      <div className="field"><label>Bagian / tugas</label><input value={ubah.tugas} onChange={e => setUbah({ ...ubah, tugas: e.target.value })} /></div>
                      <button className="btn btn-primary">Simpan</button> <button type="button" className="btn btn-ghost" onClick={() => setUbah(null)}>Batal</button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

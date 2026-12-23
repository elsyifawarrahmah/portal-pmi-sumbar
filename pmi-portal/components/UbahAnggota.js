'use client'
// Betulkan data pendaftar (nama, asal, kelas, nomor HP, jenis)
import { useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { JENIS_RELAWAN } from '@/lib/relawan'

export default function UbahAnggota({ r, onSelesai }) {
  const supabase = createClient()
  const [f, setF] = useState(null)
  const [galat, setGalat] = useState('')
  if (!f) return <button type="button" className="btn btn-ghost" onClick={() => setF({ nama_lengkap: r.nama_lengkap || '', asal: r.asal || '', kelas: r.kelas || '', no_hp: r.no_hp || '', jenis: r.jenis })}>Ubah data</button>

  async function simpan(e) {
    e.preventDefault()
    const isi = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || null]))
    // Nama sekolah berubah: sambungan ke titik peta lama dilepas agar tidak salah sekolah
    if ((isi.asal || '') !== (r.asal || '')) isi.sekolah_id = null
    const { data, error } = await supabase.from('relawan_anggota').update(isi).eq('id', r.id).select('id')
    if (error || !data?.length) return setGalat('Gagal menyimpan: ' + (error?.message || 'tidak ada izin mengubah data ini.'))
    setF(null); onSelesai()
  }
  const kolom = (k, label, wajib) => <div className="field"><label>{label}</label><input required={wajib} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></div>
  return (
    <form onSubmit={simpan} style={{ width: '100%' }}>
      {galat && <div className="error-box">{galat}</div>}
      {kolom('nama_lengkap', 'Nama lengkap', true)}
      {kolom('asal', 'Asal sekolah / instansi')}
      {kolom('kelas', 'Kelas')}
      {kolom('no_hp', 'Nomor HP', !!r.no_hp)}
      <div className="field"><label>Jenis</label><select value={f.jenis} onChange={e => setF({ ...f, jenis: e.target.value })}>{JENIS_RELAWAN.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></div>
      <button className="btn btn-primary">Simpan</button> <button type="button" className="btn btn-ghost" onClick={() => setF(null)}>Batal</button>
    </form>
  )
}

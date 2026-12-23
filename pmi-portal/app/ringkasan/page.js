'use client'
// Ringkasan semua PMI kab/kota untuk Provinsi, dengan unduhan CSV per kota dan per sekolah
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import Sidebar from '@/components/Sidebar'
import { kunciSekolah } from '@/lib/cocokSekolah'

function unduh(nama, baris) {
  // Awalan ' mencegah isi dari pendaftar dibaca Excel sebagai rumus
  const esc = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"' }
  const url = URL.createObjectURL(new Blob(['\uFEFF' + baris.map(b => b.map(esc).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a'); a.href = url; a.download = `${nama}-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url)
}

export default function Ringkasan() {
  const supabase = createClient()
  const [d, setD] = useState(null)
  const [galat, setGalat] = useState('')

  useEffect(() => {
    (async () => {
      try {
        const { data: u } = await supabase.auth.getUser()
        const p = (await supabase.from('profiles').select('role, organisasi_id').eq('id', u.user.id).single()).data
        const o = await supabase.from('pmi_organisasi').select('id, nama, jenis, urut').order('urut')
        if (o.error) throw o.error
        if (!(p?.role === 'admin' || (p?.role === 'operator' && o.data.find(x => x.id === p.organisasi_id)?.jenis === 'provinsi'))) throw new Error('Halaman ini untuk admin dan operator Provinsi.')
        const semua = []
        for (let dari = 0; ; dari += 1000) {
          const h = await supabase.from('relawan_anggota').select('organisasi_id, asal, status').order('id').range(dari, dari + 999)
          if (h.error) throw h.error
          semua.push(...h.data)
          if (h.data.length < 1000) break
        }
        const op = await supabase.rpc('pd_daftar_operator')
        const kota = o.data.filter(x => x.jenis !== 'provinsi').map(x => {
          const a = semua.filter(r => r.organisasi_id === x.id), n = s => a.filter(r => r.status === s).length
          return { ...x, total: a.length, aktif: n('aktif'), tunggu: n('menunggu'), operator: op.error ? null : op.data.filter(y => y.organisasi_id === x.id).length }
        })
        const sek = {}
        for (const r of semua) {
          const k = r.organisasi_id + '|' + kunciSekolah(r.asal)
          sek[k] ||= { pmi: o.data.find(x => x.id === r.organisasi_id)?.nama, nama: r.asal || 'Asal belum diisi', total: 0, aktif: 0, tunggu: 0 }
          sek[k].total++
          if (r.status === 'aktif') sek[k].aktif++
          if (r.status === 'menunggu') sek[k].tunggu++
        }
        setD({ kota, sekolah: Object.values(sek).sort((a, b) => String(a.pmi).localeCompare(String(b.pmi)) || b.total - a.total) })
      } catch (e) { setGalat(e.message) }
    })()
  }, [])

  return (
    <div className="app"><Sidebar /><div className="main">
      <div className="topbar"><div><h1>Ringkasan Kab/Kota</h1><p className="desc">Siapa yang sudah mengisi, punya operator, dan masih menunggu verifikasi.</p></div></div>
      {galat && <div className="error-box">{galat}</div>}
      {!d && !galat && <div className="kosong">Memuat…</div>}
      {d && <>
        <p><b>{d.kota.filter(k => k.total).length}</b> dari {d.kota.length} PMI sudah ada data · <b>{d.kota.filter(k => k.operator === 0).length}</b> belum punya operator · <b>{d.kota.reduce((n, k) => n + k.tunggu, 0)}</b> menunggu verifikasi</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <button className="btn btn-primary" onClick={() => unduh('rekap-per-kota', [['PMI', 'Operator', 'Total pendaftar', 'Aktif', 'Menunggu'], ...d.kota.map(k => [k.nama, k.operator ?? '-', k.total, k.aktif, k.tunggu])])}>Unduh per Kota</button>
          <button className="btn btn-ghost" onClick={() => unduh('rekap-per-sekolah', [['PMI', 'Sekolah/instansi', 'Total pendaftar', 'Aktif', 'Menunggu'], ...d.sekolah.map(s => [s.pmi, s.nama, s.total, s.aktif, s.tunggu])])}>Unduh per Sekolah</button>
        </div>
        <div className="panel" style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{['PMI', 'Operator', 'Total', 'Aktif', 'Menunggu'].map(h => <th key={h} style={{ textAlign: 'left', padding: 10 }}>{h}</th>)}</tr></thead>
            <tbody>{d.kota.map(k => <tr key={k.id} style={{ borderTop: '1px solid var(--line)' }}>
              <td style={{ padding: 10, fontWeight: 700 }}>{k.nama}</td>
              <td style={{ padding: 10 }}>{k.operator === null ? '-' : k.operator || 'Belum ada'}</td>
              <td style={{ padding: 10 }}>{k.total || 'Belum mengisi'}</td><td style={{ padding: 10 }}>{k.aktif}</td><td style={{ padding: 10 }}>{k.tunggu}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </>}
    </div></div>
  )
}

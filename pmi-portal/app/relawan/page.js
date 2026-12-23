'use client'
// Relawan PMI per kab/kota: KSR, TSR, DDS, dan PMR (Mula, Madya, Wira).
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase-browser'
import Sidebar from '@/components/Sidebar'
import { hitungRelawan } from '@/lib/hitungRelawan'

const KOLOM = [['ksr', 'KSR'], ['tsr', 'TSR'], ['dds', 'DDS'], ['pmr_mula', 'Mula'], ['pmr_madya', 'Madya'], ['pmr_wira', 'Wira']]
const fmt = n => Number(n || 0).toLocaleString('id-ID')
const totalPmr = r => Number(r.pmr_mula || 0) + Number(r.pmr_madya || 0) + Number(r.pmr_wira || 0)
const totalBaris = r => Number(r.ksr || 0) + Number(r.tsr || 0) + Number(r.dds || 0) + totalPmr(r)

export default function RelawanPage() {
  const supabase = createClient()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true); setLoadError('')
    try {
      const { data: u } = await supabase.auth.getUser()
      const p = (await supabase.from('profiles').select('role, organisasi_id').eq('id', u.user.id).single()).data
      const o = await supabase.from('pmi_organisasi').select('id, nama, slug, jenis, urut').order('urut')
      if (o.error) throw o.error
      const saya = o.data.find(x => x.id === p?.organisasi_id)
      const semuaPmi = p?.role === 'admin' || (p?.role === 'operator' && saya?.jenis === 'provinsi')
      const boleh = semuaPmi ? o.data : p?.role === 'operator' && saya ? [saya] : []
      if (!boleh.length) throw new Error('Akun ini tidak punya akses ke data anggota.')
      const anggota = []
      for (let dari = 0; ; dari += 1000) {
        const { data, error } = await supabase.from('relawan_anggota').select('organisasi_id, jenis, status').order('id').range(dari, dari + 999)
        if (error) throw error
        anggota.push(...data)
        if (data.length < 1000) break
      }
      setRows(hitungRelawan(boleh, anggota))
    } catch (e) {
      // Lebih baik kosong dengan pesan daripada menampilkan angka nol yang keliru
      setRows([]); setLoadError('Data gagal dimuat: ' + e.message)
    }
    setLoading(false)
  }

  const filtered = rows.filter(r => (r.pmi_organisasi?.nama || '').toLowerCase().includes(search.toLowerCase()))
  const jumlah = k => filtered.reduce((s, r) => s + Number(r[k] || 0), 0)
  const jumlahTotal = filtered.reduce((s, r) => s + totalBaris(r), 0)

  function exportCSV() {
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`
    const header = ['No', 'Kab/Kota', 'KSR', 'TSR', 'DDS', 'PMR Mula', 'PMR Madya', 'PMR Wira', 'Total aktif', 'Menunggu verifikasi']
    const baris = filtered.map((r, i) => [i + 1, r.pmi_organisasi?.nama, r.ksr, r.tsr, r.dds, r.pmr_mula, r.pmr_madya, r.pmr_wira, totalBaris(r), r.menunggu])
    baris.push(['', 'TOTAL', jumlah('ksr'), jumlah('tsr'), jumlah('dds'), jumlah('pmr_mula'), jumlah('pmr_madya'), jumlah('pmr_wira'), jumlahTotal, jumlah('menunggu')])
    const csv = '\uFEFF' + [header.map(esc).join(';'), ...baris.map(b => b.map(esc).join(';'))].join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const a = document.createElement('a'); a.href = url; a.download = `relawan-pmi-sumbar-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url)
  }

  return (
    <div className="app">
      <Sidebar />
      <div className="main">
        <div className="topbar">
          <div><h1>Relawan PMI</h1><p className="desc">Dihitung otomatis dari anggota yang sudah disetujui. Pendaftar yang masih menunggu belum masuk total.</p></div>
        </div>

        {loadError && <div className="error-box" style={{ marginBottom: 18 }}>{loadError}</div>}

        <div className="org-ringkas">
          <div className="org-stat"><div className="org-stat-angka">{fmt(jumlah('menunggu'))}</div><div><Link href="/relawan/anggota">Menunggu verifikasi</Link></div></div>
          <div className="org-stat"><div className="org-stat-angka">{fmt(jumlahTotal)}</div><div>Total relawan</div></div>
          <div className="org-stat"><div className="org-stat-angka">{fmt(jumlah('ksr') + jumlah('tsr'))}</div><div>KSR + TSR</div></div>
          <div className="org-stat"><div className="org-stat-angka">{fmt(jumlah('pmr_mula') + jumlah('pmr_madya') + jumlah('pmr_wira'))}</div><div>PMR</div></div>
        </div>

        <div className="panel">
          <div className="panel-head" style={{ flexWrap: 'wrap', gap: 8 }}>
            <input placeholder="Cari kab/kota..." value={search} onChange={e => setSearch(e.target.value)} style={{ maxWidth: 260 }} />
            <button className="btn btn-ghost" onClick={exportCSV}>Export Excel (CSV)</button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="tabel-relawan">
              <thead>
                <tr>
                  <th rowSpan={2}>No</th><th rowSpan={2}>Kab/Kota</th><th rowSpan={2} className="num">KSR</th><th rowSpan={2} className="num">TSR</th><th rowSpan={2} className="num">DDS</th>
                  <th colSpan={3} style={{ textAlign: 'center' }}>PMR</th><th rowSpan={2} className="num">Total</th><th rowSpan={2} className="num">Menunggu</th>
                </tr>
                <tr><th className="num">Mula</th><th className="num">Madya</th><th className="num">Wira</th></tr>
              </thead>
              <tbody>
                {loading ? <tr><td colSpan={11} style={{ textAlign: 'center', padding: 30 }}>Memuat...</td></tr> :
                filtered.length === 0 ? <tr><td colSpan={11} style={{ textAlign: 'center', padding: 30, color: 'var(--ink-soft)' }}>Tidak ada data.</td></tr> :
                filtered.map((r, i) => (
                  <tr key={r.id}>
                    <td data-label="No">{i + 1}</td>
                    <td data-label="Kab/Kota"><Link href={'/organisasi/' + (r.pmi_organisasi?.slug || '')} className="org-link">{r.pmi_organisasi?.nama}</Link></td>
                    {KOLOM.map(([k, l]) => <td key={k} className="num" data-label={k.startsWith('pmr') ? 'PMR ' + l : l}>{fmt(r[k])}</td>)}
                    <td className="num" data-label="Total"><strong>{fmt(totalBaris(r))}</strong></td>
                    <td className="num" data-label="Menunggu">{fmt(r.menunggu)}</td>
                  </tr>
                ))}
              </tbody>
              {!loading && filtered.length > 0 && (
                <tfoot>
                  <tr className="baris-total">
                    <td></td><td><strong>TOTAL</strong></td>
                    {KOLOM.map(([k]) => <td key={k} className="num"><strong>{fmt(jumlah(k))}</strong></td>)}
                    <td className="num"><strong>{fmt(jumlahTotal)}</strong></td><td className="num">{fmt(jumlah('menunggu'))}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
        <div className="org-kecil" style={{ marginTop: 4 }}>KSR: Korps Sukarela · TSR: Tenaga Sukarela · DDS: Donor Darah Sukarela · PMR: Palang Merah Remaja · Ubah data lewat Anggota &amp; Verifikasi.</div>
      </div>

    </div>
  )
}

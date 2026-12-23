'use client'
// Pendaftar dikelompokkan per asal sekolah/instansi. Data dibatasi aturan database (operator daerah hanya daerahnya).
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { waktuWib } from '@/lib/waktu'
import { namaBaku } from '@/lib/sekolahResmi'
import { kunciSekolah as kunci } from '@/lib/cocokSekolah'

// "SMKN 1 Payakumbuh", "smk n 1 payakumbuh", dan "SMK Negeri 1 Payakumbuh" dianggap sama

export default function KelompokAsal({ org, jenis, status, cari, versi, namaPmi, bolehKelola, uid, onUbah }) {
  const supabase = createClient()
  const [grup, setGrup] = useState([])
  const [buka, setBuka] = useState('')
  const [galat, setGalat] = useState('')
  const [ganda, setGanda] = useState([])
  const [ulang, setUlang] = useState(0)

  async function setujui(nama, daftar) {
    if (!window.confirm(`Setujui ${daftar.length} pendaftar dari ${nama}? Pastikan nama-namanya sudah dicek.`)) return
    const { error } = await supabase.from('relawan_anggota').update({ status: 'aktif', diverifikasi_oleh: uid, diverifikasi_at: new Date().toISOString() }).in('id', daftar.map(r => r.id)).eq('status', 'menunggu')
    if (error) return window.alert('Gagal menyetujui: ' + error.message)
    setUlang(n => n + 1); onUbah?.()
  }

  useEffect(() => {
    let batal = false
    ;(async () => {
      const semua = []
      for (let dari = 0; ; dari += 1000) {
        let q = supabase.from('relawan_anggota').select('id, organisasi_id, nama_lengkap, asal, kelas, jenis, status, no_hp, tanggal_lahir, created_at').order('nama_lengkap').order('id').range(dari, dari + 999)
        if (org) q = q.eq('organisasi_id', org)
        if (jenis) q = jenis === 'pmr' ? q.like('jenis', 'pmr%') : q.eq('jenis', jenis)
        if (status) q = q.eq('status', status)
        const { data, error } = await q
        if (error) return !batal && setGalat('Kelompok sekolah gagal dimuat.')
        semua.push(...data)
        if (data.length < 1000) break
      }
      const orang = {}
      for (const r of semua) (orang[r.nama_lengkap.trim().toLowerCase().replace(/\s+/g, ' ')] ||= []).push(r)
      const hp = r => String(r.no_hp || '').replace(/\D/g, '').replace(/^62/, '0')
      if (!batal) setGanda(Object.values(orang).filter(g => g.some((a, i) => g.some((b, j) => i < j && ((hp(a) && hp(a) === hp(b)) || (a.tanggal_lahir && a.tanggal_lahir === b.tanggal_lahir))))))
      const peta = {}
      for (const r of semua) {
        const k = kunci(r.asal) || '-'
        peta[k] ||= { k, nama: namaBaku(String(r.asal || '').trim()) || 'Asal belum diisi', isi: [] }
        peta[k].isi.push(r)
      }
      if (!batal) { setGalat(''); setGrup(Object.values(peta).sort((a, b) => b.isi.length - a.isi.length)) }
    })()
    return () => { batal = true }
  }, [org, jenis, status, versi, ulang])

  const q = String(cari || '').trim().toLowerCase()
  const tampil = grup.filter(g => !q || g.nama.toLowerCase().includes(q) || g.isi.some(r => [r.nama_lengkap, r.no_hp, r.kelas].join(' ').toLowerCase().includes(q)))
  const pil = (teks, warna = '#8B1024', latar = '#FBECEE') => <span key={teks} style={{ padding: '3px 10px', borderRadius: 99, fontSize: 12, fontWeight: 700, color: warna, background: latar }}>{teks}</span>

  if (galat) return <div className="error-box">{galat}</div>
  return (
    <div style={{ marginBottom: 16 }}>
      {ganda.length > 0 && <div className="error-box"><b>Kemungkinan data ganda ({ganda.length}):</b> {ganda.map(g => `${g[0].nama_lengkap} (${g.length}x)`).join(', ')}. Cek di Daftar Nama, lalu hapus yang dobel.</div>}
      <div style={{ fontWeight: 700, marginBottom: 10 }}>{tampil.length} sekolah / instansi · {tampil.reduce((n, g) => n + g.isi.length, 0)} orang</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12, alignItems: 'start' }}>
        {tampil.map(g => {
          const terbuka = buka === g.k
          const tunggu = g.isi.filter(r => r.status === 'menunggu').length
          const pmi = namaPmi?.find(o => o.id === g.isi[0].organisasi_id)?.nama
          return (
            <div key={g.k} style={{ gridColumn: terbuka ? '1 / -1' : 'auto', border: '1px solid var(--line)', borderTop: '5px solid #8B1024', borderRadius: 14, background: '#fff', color: '#1B1715' }}>
              <button type="button" aria-expanded={terbuka} onClick={() => setBuka(terbuka ? '' : g.k)} style={{ display: 'block', width: '100%', padding: 14, background: 'none', border: 0, cursor: 'pointer', textAlign: 'left', font: 'inherit', color: 'inherit' }}>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{g.nama}</div>
                {pmi && <div style={{ fontSize: 12, color: '#6B6460' }}>PMI {pmi}</div>}
                <div style={{ fontSize: 28, fontWeight: 700, color: '#8B1024', margin: '6px 0' }}>{g.isi.length} <span style={{ fontSize: 14 }}>orang</span></div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {['pmr', 'ksr', 'tsr', 'dds'].map(j => { const n = g.isi.filter(r => String(r.jenis).startsWith(j)).length; return n ? pil(j.toUpperCase() + ' ' + n) : null })}
                  {tunggu > 0 && pil(tunggu + ' menunggu', '#8A5A00', '#FDF0D5')}
                </div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#8B1024', marginTop: 10 }}>{terbuka ? 'Tutup ▴' : 'Lihat nama ▾'}</div>
              </button>
              {terbuka && (
                <div style={{ padding: '0 14px 12px' }}>
                  {(() => { const bisa = g.isi.filter(r => r.status === 'menunggu' && bolehKelola?.(r)); return bisa.length > 0 && <button type="button" className="btn btn-primary" style={{ marginBottom: 10 }} onClick={() => setujui(g.nama, bisa)}>Setujui {bisa.length} yang menunggu</button> })()}
                  {g.isi.map((r, i) => (
                    <div key={r.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, padding: '9px 0', borderTop: '1px dashed var(--line)' }}>
                      <span style={{ width: 26, color: '#6B6460' }}>{i + 1}.</span>
                      <b style={{ flex: '2 1 180px' }}>{r.nama_lengkap}</b>
                      <span style={{ flex: '1 1 120px' }}>{String(r.jenis).replace('_', ' ').toUpperCase()}{r.kelas ? ' · ' + r.kelas : ''}</span>
                      <span style={{ flex: '1 1 120px' }}>{r.no_hp || '-'}</span>
                      <span style={{ textTransform: 'capitalize' }}>{r.status}</span>
                      <span style={{ flexBasis: '100%', paddingLeft: 36, fontSize: 12, color: '#6B6460' }}>Mendaftar: {waktuWib(r.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

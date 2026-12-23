'use client'
// Pendaftar dikelompokkan per asal sekolah/instansi. Data dibatasi aturan database (operator daerah hanya daerahnya).
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'

// "SMKN 1 Payakumbuh", "smk n 1 payakumbuh", dan "SMK Negeri 1 Payakumbuh" dianggap sama
const kunci = s => String(s || '').toLowerCase().replace(/negeri/g, 'n').replace(/\bkota\b/g, '').replace(/[^a-z0-9]/g, '')

export default function KelompokAsal({ org, jenis, status, versi }) {
  const supabase = createClient()
  const [grup, setGrup] = useState([])
  const [buka, setBuka] = useState('')
  const [galat, setGalat] = useState('')

  useEffect(() => {
    let batal = false
    ;(async () => {
      const semua = []
      for (let dari = 0; ; dari += 1000) {
        let q = supabase.from('relawan_anggota').select('id, nama_lengkap, asal, kelas, jenis, status, no_hp').order('nama_lengkap').order('id').range(dari, dari + 999)
        if (org) q = q.eq('organisasi_id', org)
        if (jenis) q = jenis === 'pmr' ? q.like('jenis', 'pmr%') : q.eq('jenis', jenis)
        if (status) q = q.eq('status', status)
        const { data, error } = await q
        if (error) return !batal && setGalat('Kelompok sekolah gagal dimuat.')
        semua.push(...data)
        if (data.length < 1000) break
      }
      const peta = {}
      for (const r of semua) {
        const k = kunci(r.asal) || '-'
        peta[k] ||= { k, nama: String(r.asal || '').trim() || 'Asal belum diisi', isi: [] }
        peta[k].isi.push(r)
      }
      if (!batal) { setGalat(''); setGrup(Object.values(peta).sort((a, b) => b.isi.length - a.isi.length)) }
    })()
    return () => { batal = true }
  }, [org, jenis, status, versi])

  return (
    <div className="panel" style={{ marginBottom: 16 }}>
      <div className="panel-head"><h3>Kelompok per Sekolah / Instansi ({grup.length})</h3></div>
      <div className="panel-body" style={{ maxHeight: 460, overflowY: 'auto' }}>
        {galat && <div className="error-box">{galat}</div>}
        {!galat && grup.length === 0 && <div>Belum ada data.</div>}
        {grup.map(g => (
          <div key={g.k} style={{ borderTop: '1px dashed var(--line)' }}>
            <button type="button" aria-expanded={buka === g.k} onClick={() => setBuka(buka === g.k ? '' : g.k)} style={{ display: 'flex', width: '100%', gap: 10, alignItems: 'center', padding: '12px 0', background: 'none', border: 0, cursor: 'pointer', textAlign: 'left', font: 'inherit' }}>
              <span style={{ flex: 1, fontWeight: 700 }}>{g.nama}</span>
              <span style={{ fontWeight: 700, color: '#8B1024' }}>{g.isi.length} orang {buka === g.k ? '▴' : '▾'}</span>
            </button>
            {buka === g.k && (
              <ol style={{ margin: '0 0 12px', padding: '10px 14px 10px 36px', borderRadius: 12, background: '#FBECEE', color: '#1B1715', lineHeight: 1.8 }}>
                {g.isi.map(r => <li key={r.id}><b>{r.nama_lengkap}</b> · {String(r.jenis).replace('_', ' ').toUpperCase()}{r.kelas ? ' · ' + r.kelas : ''} · {r.status}{r.no_hp ? ' · ' + r.no_hp : ''}</li>)}
              </ol>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

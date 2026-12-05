'use client'
// Peta Sekolah: monitoring pendaftaran relawan (PMR, KSR, TSR, DDS) per sekolah.
// - Setiap sekolah adalah satu titik di peta (Leaflet + OpenStreetMap). Besar titik = jumlah pendaftar,
//   warna = hijau (semua sudah diverifikasi), kuning (ada yang menunggu), abu (belum ada pendaftar).
// - Klik titik atau nama sekolah untuk melihat pendaftar, lalu buka daftar lengkap atau buat kode QR sekolah itu.
// - Admin dan operator PMI kab/kota menandai titik sekolah PMI-nya sendiri. Operator Provinsi hanya memantau.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import 'leaflet/dist/leaflet.css'
import { createClient } from '@/lib/supabase-browser'
import Sidebar from '@/components/Sidebar'
import { labelJenis, STATUS_RELAWAN } from '@/lib/relawan'

const PUSAT = [-0.95, 100.35] // Sumatera Barat
const WARNA = { kosong: '#9A8F8C', menunggu: '#E0A020', aman: '#2D6A4F', garis: '#7A0C20' }
const warnaTitik = s => (Number(s.total) === 0 ? WARNA.kosong : Number(s.menunggu) > 0 ? WARNA.menunggu : WARNA.aman)
const radiusTitik = s => 7 + Math.min(15, Math.sqrt(Number(s.total)) * 2.2)
const bulat = n => Math.round(n * 1e6) / 1e6

export default function PetaSekolah() {
  const supabase = createClient()
  const [orgs, setOrgs] = useState([])
  const [profil, setProfil] = useState(null)
  const [muat, setMuat] = useState(true)
  const [galat, setGalat] = useState('')
  const [sekolah, setSekolah] = useState([])
  const [belum, setBelum] = useState([])
  const [fOrg, setFOrg] = useState('')
  const [pilihId, setPilihId] = useState('')
  const [anggota, setAnggota] = useState([])
  const [form, setForm] = useState(null) // null = mode lihat; objek = sedang menandai / memindahkan titik
  const [simpan, setSimpan] = useState(false)
  const [cari, setCari] = useState('')
  const [hasil, setHasil] = useState([])
  const [mencari, setMencari] = useState(false)
  const [pesan, setPesan] = useState('')
  const [siap, setSiap] = useState(false)

  const wadah = useRef(null)
  const peta = useRef(null)
  const LRef = useRef(null)
  const grup = useRef(null)
  const penanda = useRef({})   // id sekolah -> marker
  const pin = useRef(null)
  const formRef = useRef(null); formRef.current = form
  const kunciFit = useRef('')
  const timerPesan = useRef(null)

  const info = t => { setPesan(t); clearTimeout(timerPesan.current); timerPesan.current = setTimeout(() => setPesan(''), 5000) }

  const role = profil?.role
  const orgSaya = orgs.find(o => o.id === profil?.organisasi_id)
  const admin = role === 'admin'
  const operatorKota = role === 'operator' && !!orgSaya && orgSaya.jenis !== 'provinsi'
  const bolehTambah = admin || operatorKota
  const bolehKelola = orgId => admin || (operatorKota && orgId === profil?.organisasi_id)
  const orgTambah = admin ? (orgs.filter(o => o.jenis !== 'provinsi').length ? orgs.filter(o => o.jenis !== 'provinsi') : orgs) : orgs.filter(o => o.id === profil?.organisasi_id)
  const banyakOrg = new Set(sekolah.map(s => s.organisasi_id)).size > 1 || admin || orgSaya?.jenis === 'provinsi'

  const tampil = sekolah.filter(s => !fOrg || s.organisasi_id === fOrg)
  const terpilih = sekolah.find(s => s.id === pilihId) || null
  const jml = k => tampil.reduce((n, s) => n + Number(s[k] || 0), 0)

  // ---------- data ----------
  async function muatData() {
    const { data, error } = await supabase.rpc('relawan_peta')
    if (error) {
      const belumAda = error.code === '42883' || error.code === 'PGRST202' || /relawan_peta/.test(error.message || '')
      setGalat(belumAda ? 'Fitur Peta Sekolah belum aktif. Jalankan supabase-migrasi-relawan-peta.sql di Supabase (SQL Editor) satu kali.' : 'Gagal memuat peta: ' + error.message)
      setSekolah([]); return
    }
    setGalat(''); setSekolah(data || [])
    const b = await supabase.rpc('relawan_asal_belum_dipetakan')
    setBelum(b.error ? [] : b.data || [])
  }

  useEffect(() => {
    ;(async () => {
      const { data: u } = await supabase.auth.getUser()
      if (u?.user) { const r = await supabase.from('profiles').select('role, organisasi_id').eq('id', u.user.id).maybeSingle(); setProfil(r.data) }
      const { data: o } = await supabase.from('pmi_organisasi').select('id, slug, nama, jenis, urut').order('urut')
      setOrgs(o || [])
      await muatData()
      setMuat(false)
    })()
  }, [])

  // Pendaftar sekolah yang dipilih
  useEffect(() => {
    if (!pilihId) { setAnggota([]); return }
    let batal = false
    supabase.from('relawan_anggota').select('id, nama_lengkap, jenis, status, created_at').eq('sekolah_id', pilihId).order('created_at', { ascending: false }).limit(30)
      .then(({ data }) => { if (!batal) setAnggota(data || []) })
    return () => { batal = true }
  }, [pilihId, sekolah])

  // ---------- peta ----------
  useEffect(() => {
    let batal = false
    ;(async () => {
      const L = (await import('leaflet')).default
      if (batal || !wadah.current || peta.current) return
      LRef.current = L
      const m = L.map(wadah.current, { center: PUSAT, zoom: 9, minZoom: 6, maxZoom: 19, scrollWheelZoom: true })
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
      }).addTo(m)
      grup.current = L.layerGroup().addTo(m)
      m.on('click', e => { if (formRef.current) setForm(f => ({ ...f, lat: bulat(e.latlng.lat), lng: bulat(e.latlng.lng) })) })
      peta.current = m
      setTimeout(() => m.invalidateSize(), 150)
      setSiap(true)
    })()
    return () => { batal = true; if (peta.current) { peta.current.remove(); peta.current = null }; setSiap(false) }
  }, [])

  // Gambar titik-titik sekolah
  useEffect(() => {
    const L = LRef.current, m = peta.current
    if (!siap || !L || !m) return
    grup.current.clearLayers(); penanda.current = {}
    const modeForm = !!form
    tampil.forEach(s => {
      const aktif = s.id === pilihId
      const c = L.circleMarker([s.lat, s.lng], {
        radius: radiusTitik(s), color: aktif ? '#1B1715' : WARNA.garis, weight: aktif ? 4 : 2,
        fillColor: warnaTitik(s), fillOpacity: 0.85, interactive: !modeForm, bubblingMouseEvents: false,
      })
      c.bindTooltip(`${s.nama} · ${s.total} pendaftar`, { direction: 'top' })
      c.on('click', () => setPilihId(s.id))
      c.addTo(grup.current)
      penanda.current[s.id] = c
    })
    // Sesuaikan zoom ke titik yang tampil (sekali per perubahan filter, bukan setiap data berubah)
    const kunci = fOrg + ':' + (tampil.length > 0 ? 'ada' : 'kosong')
    if (tampil.length > 0 && kunciFit.current !== kunci) {
      kunciFit.current = kunci
      m.fitBounds(L.latLngBounds(tampil.map(s => [s.lat, s.lng])), { padding: [40, 40], maxZoom: 15 })
    }
  }, [siap, sekolah, fOrg, pilihId, !!form])

  // Titik penanda baru / yang dipindahkan
  useEffect(() => {
    const L = LRef.current, m = peta.current
    if (!siap || !L || !m) return
    if (pin.current) { pin.current.remove(); pin.current = null }
    if (form && form.lat != null && form.lng != null) {
      pin.current = L.circleMarker([form.lat, form.lng], { radius: 11, color: '#0B3C8C', weight: 3, fillColor: '#3B82F6', fillOpacity: 0.55, interactive: false }).addTo(m)
    }
    m.getContainer().style.cursor = form ? 'crosshair' : ''
  }, [siap, form?.lat, form?.lng, !!form])

  function fokusKe(lat, lng, zoom = 16) { peta.current?.setView([lat, lng], Math.max(peta.current.getZoom(), zoom)) }
  function pilihDariDaftar(s) { setPilihId(s.id); fokusKe(s.lat, s.lng, 14) }

  // ---------- pencarian lokasi (OpenStreetMap Nominatim) ----------
  async function cariLokasi(e) {
    e?.preventDefault()
    const q = cari.trim()
    if (q.length < 3) { info('Ketik minimal 3 huruf, misalnya "SMKN 1 Padang".'); return }
    setMencari(true); setHasil([])
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=id&accept-language=id&q=' + encodeURIComponent(q))
      const j = await r.json()
      const h = (j || []).map(x => ({ nama: x.display_name, lat: Number(x.lat), lng: Number(x.lon) }))
      setHasil(h)
      if (!h.length) info('Lokasi tidak ditemukan. Coba nama lain, atau klik langsung di peta.')
    } catch { info('Pencarian lokasi gagal. Klik langsung di peta untuk menandai.') }
    setMencari(false)
  }
  function pakaiHasil(h) {
    fokusKe(h.lat, h.lng, 17)
    if (formRef.current) setForm(f => ({ ...f, lat: bulat(h.lat), lng: bulat(h.lng) }))
    setHasil([])
  }

  // ---------- tandai / ubah / hapus sekolah ----------
  function mulaiTandai(isi = {}) {
    setPilihId(''); setHasil([])
    setForm({ id: null, nama: isi.nama || '', alamat: '', organisasi_id: isi.organisasi_id || (operatorKota ? profil.organisasi_id : (fOrg && orgTambah.some(o => o.id === fOrg) ? fOrg : orgTambah[0]?.id || '')), lat: null, lng: null })
    if (isi.nama) setCari(isi.nama)
  }
  function mulaiUbah(s) {
    setForm({ id: s.id, nama: s.nama, alamat: s.alamat || '', organisasi_id: s.organisasi_id, lat: s.lat, lng: s.lng })
    fokusKe(s.lat, s.lng, 16)
  }
  async function simpanSekolah(e) {
    e.preventDefault()
    const nama = form.nama.trim()
    if (nama.length < 3) { info('Nama sekolah minimal 3 huruf.'); return }
    if (!form.organisasi_id) { info('Pilih PMI pemilik sekolah.'); return }
    if (form.lat == null || form.lng == null) { info('Klik lokasi sekolah di peta dulu (atau cari namanya di kotak pencarian).'); return }
    setSimpan(true)
    const isi = { nama, alamat: form.alamat.trim() || null, lat: bulat(form.lat), lng: bulat(form.lng) }
    const r = form.id
      ? await supabase.from('relawan_sekolah').update(isi).eq('id', form.id).select('id').single()
      : await supabase.from('relawan_sekolah').insert({ ...isi, organisasi_id: form.organisasi_id }).select('id').single()
    setSimpan(false)
    if (r.error) {
      info(r.error.code === '23505' ? 'Sekolah dengan nama itu sudah ditandai untuk PMI ini.'
        : r.error.code === '42501' || /row-level security/.test(r.error.message || '') ? 'Anda tidak berwenang menandai sekolah untuk PMI ini.'
        : r.error.code === '42P01' || r.error.code === 'PGRST205' ? 'Tabel sekolah belum ada. Jalankan supabase-migrasi-relawan-peta.sql.'
        : 'Gagal menyimpan: ' + r.error.message)
      return
    }
    // Pendaftar lama dengan nama sekolah yang sama langsung terhubung
    const h = await supabase.rpc('relawan_hubungkan_sekolah')
    const n = h.error ? 0 : Number(h.data || 0)
    setForm(null); setCari(''); setHasil([])
    await muatData(); setPilihId(r.data.id)
    info(`Titik sekolah disimpan.${n ? ` ${n} pendaftar lama otomatis terhubung.` : ''}`)
  }
  async function hapusSekolah(s) {
    if (!confirm(`Hapus titik "${s.nama}" dari peta? Data pendaftar tetap tersimpan, hanya tidak lagi terhubung ke sekolah ini. Kode QR sekolah ini juga lepas dari sekolah.`)) return
    const { error } = await supabase.from('relawan_sekolah').delete().eq('id', s.id)
    if (error) { info('Gagal menghapus: ' + error.message); return }
    setPilihId(''); await muatData(); info('Titik sekolah dihapus.')
  }

  // ---------- tampilan ----------
  const ringkasChip = (label, nilai, bg, warna) => (
    <span className="agt-chip" style={{ background: bg, color: warna, fontSize: 13 }}>{nilai} {label}</span>
  )

  return (
    <div className="app">
      <Sidebar />
      <div className="main">
        <div className="topbar">
          <div>
            <h1>Peta Sekolah</h1>
            <p className="desc">Pantau pendaftaran relawan per sekolah. Klik titik atau nama sekolah untuk melihat pendaftarnya. {bolehTambah ? 'Tandai lokasi sekolah di PMI Anda agar muncul di peta.' : 'Titik sekolah ditandai oleh PMI kota/kabupaten masing-masing; Anda memantau semuanya.'}</p>
          </div>
          {banyakOrg && sekolah.length > 0 && (
            <select value={fOrg} onChange={e => { setFOrg(e.target.value); setPilihId('') }} aria-label="Saring menurut PMI" style={{ font: 'inherit', fontSize: 15, padding: '9px 12px', borderRadius: 10, border: '1px solid var(--line)', background: '#fff' }}>
              <option value="">Semua PMI</option>
              {[...new Map(sekolah.map(s => [s.organisasi_id, s.organisasi])).entries()].map(([id, nama]) => <option key={id} value={id}>PMI {nama}</option>)}
            </select>
          )}
        </div>

        {galat && <div className="kosong" role="alert" style={{ marginBottom: 14, borderColor: '#E0A020' }}>{galat}</div>}

        {!galat && !muat && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            {ringkasChip('sekolah', tampil.length.toLocaleString('id-ID'), '#EFE8E8', '#4A403C')}
            {ringkasChip('pendaftar', jml('total').toLocaleString('id-ID'), '#E5F1E7', '#2D6A4F')}
            {ringkasChip('menunggu verifikasi', jml('menunggu').toLocaleString('id-ID'), '#FDEFD5', '#B7791F')}
            {ringkasChip('aktif', jml('aktif').toLocaleString('id-ID'), '#E5F1E7', '#2D6A4F')}
          </div>
        )}

        <div className="pt-grid">
          {/* ---------- Peta ---------- */}
          <div className="pt-peta">
            <form className="pt-cari" onSubmit={cariLokasi}>
              <input value={cari} onChange={e => setCari(e.target.value)} placeholder="Cari lokasi, mis. SMKN 1 Padang" aria-label="Cari lokasi di peta" />
              <button className="btn btn-ghost" type="submit" disabled={mencari}>{mencari ? 'Mencari…' : 'Cari'}</button>
            </form>
            {hasil.length > 0 && (
              <div className="pt-hasil">
                {hasil.map((h, i) => <button type="button" key={i} onClick={() => pakaiHasil(h)}>{h.nama}</button>)}
              </div>
            )}
            {form && <div className="pt-petunjuk">{form.lat == null ? 'Klik lokasi sekolah di peta untuk menaruh titik biru.' : 'Titik biru sudah ditaruh. Klik tempat lain di peta untuk memindahkannya, lalu simpan.'}</div>}
            <div ref={wadah} className="pt-map" role="application" aria-label="Peta sekolah pendaftar relawan" />
            <div className="pt-legenda">
              <span><i className="pt-titik" style={{ background: WARNA.aman }} />Semua terverifikasi</span>
              <span><i className="pt-titik" style={{ background: WARNA.menunggu }} />Ada yang menunggu</span>
              <span><i className="pt-titik" style={{ background: WARNA.kosong }} />Belum ada pendaftar</span>
              <span>Besar titik = jumlah pendaftar</span>
            </div>
          </div>

          {/* ---------- Panel kanan ---------- */}
          <div className="pt-panel">
            {form && (
              <form className="pt-kartu" onSubmit={simpanSekolah} style={{ borderColor: '#3B82F6' }}>
                <h3>{form.id ? 'Ubah titik sekolah' : 'Tandai sekolah baru'}</h3>
                <div className="pf-grid" style={{ gridTemplateColumns: '1fr', marginTop: 0 }}>
                  <label>Nama sekolah / instansi<input value={form.nama} onChange={e => setForm({ ...form, nama: e.target.value })} maxLength={150} placeholder="Contoh: SMKN 1 Padang" required /></label>
                  <label>Alamat <em>(opsional)</em><input value={form.alamat} onChange={e => setForm({ ...form, alamat: e.target.value })} maxLength={300} /></label>
                  {admin && !form.id && (
                    <label>PMI pemilik<select value={form.organisasi_id} onChange={e => setForm({ ...form, organisasi_id: e.target.value })}>{orgTambah.map(o => <option key={o.id} value={o.id}>PMI {o.nama}</option>)}</select></label>
                  )}
                </div>
                <div className="agt-sub" style={{ margin: '8px 0' }}>Koordinat: {form.lat != null ? `${form.lat}, ${form.lng}` : 'belum dipilih (klik di peta)'}</div>
                <div className="agt-aksi">
                  <button className="btn btn-primary" type="submit" disabled={simpan}>{simpan ? 'Menyimpan…' : 'Simpan titik'}</button>
                  <button className="btn btn-ghost" type="button" onClick={() => { setForm(null); setHasil([]) }}>Batal</button>
                </div>
              </form>
            )}

            {!form && bolehTambah && !galat && (
              <button className="btn btn-primary" onClick={() => mulaiTandai()}>+ Tandai Sekolah di Peta</button>
            )}

            {terpilih && !form && (
              <div className="pt-kartu">
                <div className="agt-nama">{terpilih.nama}</div>
                <div className="agt-sub">PMI {terpilih.organisasi}{terpilih.alamat ? ' · ' + terpilih.alamat : ''}</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '10px 0' }}>
                  {ringkasChip('pendaftar', terpilih.total, '#EFE8E8', '#4A403C')}
                  {Number(terpilih.menunggu) > 0 && ringkasChip('menunggu', terpilih.menunggu, '#FDEFD5', '#B7791F')}
                  {Number(terpilih.aktif) > 0 && ringkasChip('aktif', terpilih.aktif, '#E5F1E7', '#2D6A4F')}
                </div>
                <div className="agt-sub" style={{ marginBottom: 8 }}>
                  {[['PMR', terpilih.pmr], ['KSR', terpilih.ksr], ['TSR', terpilih.tsr], ['DDS', terpilih.dds]].filter(([, n]) => Number(n) > 0).map(([k, n]) => `${k} ${n}`).join(' · ') || 'Belum ada pendaftar dari sekolah ini.'}
                </div>
                {anggota.length > 0 && (
                  <div className="pt-daftar" style={{ maxHeight: 220, marginBottom: 10 }}>
                    {anggota.map(a => (
                      <div key={a.id} className="pt-baris">
                        <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><b>{a.nama_lengkap}</b><br /><small>{labelJenis(a.jenis)}</small></span>
                        <span className="agt-chip" style={{ background: STATUS_RELAWAN[a.status]?.bg || '#EFE8E8', color: STATUS_RELAWAN[a.status]?.warna || '#4A403C' }}>{STATUS_RELAWAN[a.status]?.label || a.status}</span>
                      </div>
                    ))}
                    {Number(terpilih.total) > anggota.length && <div className="agt-sub">Menampilkan {anggota.length} terbaru dari {terpilih.total}.</div>}
                  </div>
                )}
                <div className="agt-aksi">
                  <Link className="btn btn-primary" href={`/relawan/anggota?sekolah=${terpilih.id}`}>Buka daftar & verifikasi</Link>
                  <Link className="btn btn-ghost" href={`/relawan/pendaftaran?sekolah=${terpilih.id}`}>Kode QR sekolah ini</Link>
                </div>
                {bolehKelola(terpilih.organisasi_id) && (
                  <div className="agt-aksi">
                    <button className="btn btn-ghost" onClick={() => mulaiUbah(terpilih)}>Pindahkan / ubah titik</button>
                    <button className="btn btn-ghost" style={{ color: '#B3261E' }} onClick={() => hapusSekolah(terpilih)}>Hapus titik</button>
                  </div>
                )}
              </div>
            )}

            {!form && bolehTambah && belum.length > 0 && (
              <div className="pt-kartu">
                <h3>Belum ada di peta</h3>
                <div className="agt-sub" style={{ marginBottom: 8 }}>Nama sekolah yang diisi pendaftar tapi belum ditandai lokasinya.</div>
                <div className="pt-daftar" style={{ maxHeight: 190 }}>
                  {belum.filter(b => admin || b.organisasi_id === profil?.organisasi_id).map((b, i) => (
                    <div key={i} className="pt-baris">
                      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><b>{b.asal}</b><br /><small>{b.jumlah} pendaftar{admin ? ' · PMI ' + b.organisasi : ''}</small></span>
                      <button className="btn btn-ghost" onClick={() => mulaiTandai({ nama: b.asal, organisasi_id: b.organisasi_id })}>Tandai</button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!form && (
              <div className="pt-kartu">
                <h3>Daftar sekolah ({tampil.length})</h3>
                {muat ? <div className="agt-sub">Memuat…</div> : tampil.length === 0 ? (
                  <div className="agt-sub">{galat ? '' : bolehTambah ? 'Belum ada sekolah ditandai. Tekan "Tandai Sekolah di Peta" lalu klik lokasinya.' : 'Belum ada sekolah yang ditandai oleh PMI kota/kabupaten.'}</div>
                ) : (
                  <div className="pt-daftar" style={{ maxHeight: 320 }}>
                    {tampil.map(s => (
                      <button key={s.id} type="button" className={'pt-item' + (s.id === pilihId ? ' on' : '')} onClick={() => pilihDariDaftar(s)}>
                        <span style={{ minWidth: 0, textAlign: 'left', overflowWrap: 'anywhere' }}><b>{s.nama}</b>{banyakOrg && <><br /><small>PMI {s.organisasi}</small></>}</span>
                        <span className="agt-chip" style={{ background: Number(s.total) === 0 ? '#EFE8E8' : Number(s.menunggu) > 0 ? '#FDEFD5' : '#E5F1E7', color: Number(s.total) === 0 ? '#6B5B5D' : Number(s.menunggu) > 0 ? '#B7791F' : '#2D6A4F' }}>{s.total}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {pesan && <div role="status" style={{ position: 'fixed', left: '50%', bottom: 22, transform: 'translateX(-50%)', background: '#1B1715', color: '#fff', padding: '11px 18px', borderRadius: 12, fontSize: 14, zIndex: 2000, maxWidth: '92vw', boxShadow: '0 6px 24px rgba(0,0,0,.25)' }}>{pesan}</div>}
      </div>
    </div>
  )
}

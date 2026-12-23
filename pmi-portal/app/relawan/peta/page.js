'use client'
// Peta Sekolah: monitoring pendaftaran relawan (PMR, KSR, TSR, DDS) per sekolah.
// - Setiap sekolah adalah satu titik di peta (Leaflet + OpenStreetMap). Besar titik = jumlah pendaftar,
//   warna = hijau (semua sudah diverifikasi), kuning (ada yang menunggu), abu (belum ada pendaftar).
// - Klik titik atau nama sekolah untuk melihat pendaftar, lalu buka daftar lengkap atau buat kode QR sekolah itu.
// - Admin dan operator PMI kab/kota menandai titik sekolah PMI-nya sendiri, atau mengimpor daftar sekolah otomatis dari
//   OpenStreetMap. Operator Provinsi hanya memantau.
import { gabungSekolah } from '@/lib/cocokSekolah'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import 'leaflet/dist/leaflet.css'
import { createClient } from '@/lib/supabase-browser'
import Sidebar from '@/components/Sidebar'
import { labelJenis, STATUS_RELAWAN } from '@/lib/relawan'
import { KATEGORI, KATEGORI_BAWAAN, cariRelasi, ambilSekolahOsm, daftarDariBaris } from '@/lib/osm-sekolah'

const PUSAT = [-0.95, 100.35] // Sumatera Barat
const WARNA = { kosong: '#9A8F8C', menunggu: '#E0A020', aman: '#2D6A4F', garis: '#7A0C20' }
const warnaTitik = s => (Number(s.total) === 0 ? WARNA.kosong : Number(s.menunggu) > 0 ? WARNA.menunggu : WARNA.aman)
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
// Pin sekolah (SVG, tanpa berkas gambar): warna = status, angka = jumlah pendaftar
const pinIkon = (L, warna, angka, aktif) => L.divIcon({
  className: 'pt-pin', iconSize: [30, 40], iconAnchor: [15, 39], popupAnchor: [0, -34],
  html: `<svg width="30" height="40" viewBox="0 0 30 40" aria-hidden="true"><path d="M15 39C15 39 2 24 2 14a13 13 0 0 1 26 0c0 10-13 25-13 25z" fill="${warna}" stroke="${aktif ? '#1B1715' : '#7A0C20'}" stroke-width="${aktif ? 3 : 2}"/><circle cx="15" cy="14" r="8.5" fill="#fff"/><text x="15" y="18" text-anchor="middle" font-size="${angka > 99 ? 9 : 11}" font-weight="700" fill="#4A403C" font-family="Inter,Arial,sans-serif">${angka > 0 ? angka : ''}</text></svg>`,
})
// Beberapa sekolah berdekatan digabung menjadi satu lingkaran berisi jumlah sekolahnya
const klasterIkon = (L, n, warna) => L.divIcon({
  className: 'pt-klaster', iconSize: [40, 40], iconAnchor: [20, 20],
  html: `<div style="width:40px;height:40px;border-radius:50%;background:${warna};border:3px solid #fff;box-shadow:0 0 0 2px #7A0C20,0 2px 8px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;color:#fff;font:700 14px Inter,Arial,sans-serif;text-shadow:0 1px 2px rgba(0,0,0,.5)">${n}</div>`,
})
const popupSekolah = s => `<div style="min-width:210px">
  <div style="font-weight:700;font-size:15px;margin-bottom:2px">${esc(s.nama)}</div>
  <div style="color:#6B5B5D;font-size:12.5px;margin-bottom:6px">PMI ${esc(s.organisasi)}${s.alamat ? ' · ' + esc(s.alamat) : ''}</div>
  <div style="font-size:13px;margin-bottom:8px"><b>${Number(s.total)}</b> pendaftar${Number(s.menunggu) ? ` · <span style="color:#B7791F"><b>${Number(s.menunggu)}</b> menunggu</span>` : ''}${Number(s.aktif) ? ` · <span style="color:#2D6A4F"><b>${Number(s.aktif)}</b> aktif</span>` : ''}</div>
  <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:13px;font-weight:600">
    <a href="/relawan/anggota?sekolah=${encodeURIComponent(s.id)}">Daftar &amp; verifikasi</a>
    <a href="/relawan/pendaftaran?sekolah=${encodeURIComponent(s.id)}">Kode QR</a>
    <a href="https://www.google.com/maps/search/?api=1&query=${Number(s.lat)},${Number(s.lng)}" target="_blank" rel="noopener">Google Maps</a>
  </div></div>`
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
  const [impor, setImpor] = useState(null) // null = tertutup; {tahap:'awal'|'cari'|'siap'|'simpan', orgId, daftar, pilih, galat, wilayah}

  const wadah = useRef(null)
  const peta = useRef(null)
  const LRef = useRef(null)
  const grup = useRef(null)
  const penanda = useRef({})   // id sekolah -> marker
  const pin = useRef(null)
  const formRef = useRef(null); formRef.current = form
  const kunciFit = useRef('')
  const gambarRef = useRef(null)      // fungsi penggambar pin, dipanggil juga saat zoom berubah
  const tampilRef = useRef([])
  const pilihRef = useRef('')
  const bukaPopup = useRef('')        // id sekolah yang popup-nya harus dibuka setelah pin tergambar
  const terpilihLama = useRef('')
  const kunciGambar = useRef('')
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
  tampilRef.current = tampil; pilihRef.current = pilihId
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
    const semua = []
    for (let dari = 0; ; dari += 1000) {
      const h = await supabase.from('relawan_anggota').select('id, organisasi_id, sekolah_id, asal, nama_lengkap, jenis, kelas, no_hp, status').order('nama_lengkap').order('id').range(dari, dari + 999)
      if (h.error) { setGalat('Gagal memuat pendaftar: ' + h.error.message); setSekolah([]); return }
      semua.push(...h.data)
      if (h.data.length < 1000) break
    }
    setGalat(''); setSekolah(gabungSekolah(data || [], semua))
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

  // Pendaftar sekolah yang dipilih; panelnya digulir agar terlihat di HP
  useEffect(() => {
    setAnggota(sekolah.find(s => s.id === pilihId)?.daftar || [])
    if (pilihId) setTimeout(() => document.getElementById('kartu-sekolah')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 400)
  }, [pilihId, sekolah])

  // ---------- peta ----------
  useEffect(() => {
    let batal = false
    ;(async () => {
      const L = (await import('leaflet')).default
      if (batal || !wadah.current || peta.current) return
      LRef.current = L
      const m = L.map(wadah.current, { center: PUSAT, zoom: 9, minZoom: 6, maxZoom: 19, scrollWheelZoom: true })
      const dasar = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
      }).addTo(m)
      const satelit = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19, maxNativeZoom: 19,
        attribution: 'Citra &copy; Esri, Maxar, Earthstar Geographics, dan komunitas pengguna GIS',
      })
      L.control.layers({ Peta: dasar, Satelit: satelit }, null, { position: 'topright', collapsed: false }).addTo(m)
      grup.current = L.layerGroup().addTo(m)
      m.on('zoomend', () => gambarRef.current && gambarRef.current(false))
      m.on('moveend', () => { if (gambarRef.current && m.getZoom() >= 16) gambarRef.current(true) })
      m.on('click', e => { if (formRef.current) setForm(f => ({ ...f, lat: bulat(e.latlng.lat), lng: bulat(e.latlng.lng) })) })
      peta.current = m
      setTimeout(() => m.invalidateSize(), 150)
      setSiap(true)
    })()
    return () => { batal = true; if (peta.current) { peta.current.remove(); peta.current = null }; setSiap(false) }
  }, [])

  // Gambar pin sekolah. Sekolah yang berdekatan digabung menjadi lingkaran angka pada zoom jauh; pada zoom dekat
  // semuanya tampil sebagai pin dengan nama sekolahnya.
  useEffect(() => {
    const L = LRef.current, m = peta.current
    if (!siap || !L || !m) return
    const gambar = (paksa = true) => {
      const modeForm = !!formRef.current, z = m.getZoom(), daftar = tampilRef.current, terpilihId = pilihRef.current
      // Gambar ulang hanya bila tingkat penggabungan berubah (zoom di bawah 16) atau datanya berubah
      const kunciBaru = `${z >= 16 ? 'dekat' : z}|${modeForm}|${terpilihId}|${daftar.length}`
      if (!paksa && kunciBaru === kunciGambar.current) return
      kunciGambar.current = kunciBaru
      // Popup yang sedang terbuka dipertahankan walau pin digambar ulang
      const terbuka = Object.keys(penanda.current).find(id => penanda.current[id].isPopupOpen && penanda.current[id].isPopupOpen())
      grup.current.clearLayers(); penanda.current = {}
      const sel = new Map()
      // Zoom dekat: gambar hanya sekolah yang berada di layar (plus sedikit di sekitarnya) supaya tetap ringan
      const batas = z >= 16 ? m.getBounds().pad(0.4) : null
      daftar.filter(x => !batas || x.id === terpilihId || batas.contains([x.lat, x.lng])).forEach(x => {
        let kunci
        if (z >= 16 || x.id === terpilihId) kunci = 'id:' + x.id
        else { const pt = m.project([x.lat, x.lng], z); kunci = Math.floor(pt.x / 56) + ':' + Math.floor(pt.y / 56) }
        if (!sel.has(kunci)) sel.set(kunci, [])
        sel.get(kunci).push(x)
      })
      for (const items of sel.values()) {
        if (items.length === 1) {
          const x = items[0], aktif = x.id === terpilihId
          const mk = L.marker([x.lat, x.lng], { icon: pinIkon(L, warnaTitik(x), Number(x.total), aktif), interactive: !modeForm, keyboard: !modeForm, title: x.nama, zIndexOffset: aktif ? 1000 : 0 })
          mk.bindTooltip(z >= 16 ? esc(x.nama) : `${esc(x.nama)} · ${Number(x.total)} pendaftar`, { permanent: z >= 16, direction: z >= 16 ? 'right' : 'top', offset: z >= 16 ? [12, -22] : [0, -34], className: 'pt-label' })
          mk.bindPopup(popupSekolah(x), { maxWidth: 280 })
          mk.on('click', () => { bukaPopup.current = x.id; setPilihId(x.id) })
          mk.addTo(grup.current); penanda.current[x.id] = mk
        } else {
          const tot = items.reduce((n, x) => n + Number(x.total), 0), mnt = items.some(x => Number(x.menunggu) > 0)
          const warna = tot === 0 ? WARNA.kosong : mnt ? WARNA.menunggu : WARNA.aman
          const pusat = [items.reduce((n, x) => n + x.lat, 0) / items.length, items.reduce((n, x) => n + x.lng, 0) / items.length]
          const kl = L.marker(pusat, { icon: klasterIkon(L, items.length, warna), interactive: !modeForm, keyboard: false })
          kl.bindTooltip(`${items.length} sekolah · ${tot} pendaftar. Ketuk untuk memperbesar`, { direction: 'top', offset: [0, -16], className: 'pt-label' })
          kl.on('click', () => m.fitBounds(L.latLngBounds(items.map(x => [x.lat, x.lng])), { padding: [60, 60], maxZoom: 17 }))
          kl.addTo(grup.current)
        }
      }
      if (terbuka && penanda.current[terbuka]) penanda.current[terbuka].openPopup()
      // Popup sekolah yang dipilih dari daftar dibuka setelah petanya mendekat dan pinnya tergambar
      if (bukaPopup.current && penanda.current[bukaPopup.current] && pilihRef.current === bukaPopup.current) { penanda.current[bukaPopup.current].openPopup(); bukaPopup.current = '' }
    }
    gambarRef.current = gambar
    gambar(true)
    // Sesuaikan zoom ke titik yang tampil (sekali per perubahan filter, bukan setiap data berubah)
    const kunci = fOrg + ':' + (tampil.length > 0 ? 'ada' : 'kosong')
    if (tampil.length > 0 && kunciFit.current !== kunci) {
      kunciFit.current = kunci
      m.fitBounds(L.latLngBounds(tampil.map(x => [x.lat, x.lng])), { padding: [40, 40], maxZoom: 15 })
    }
  }, [siap, sekolah, fOrg, !!form])

  // Sekolah terpilih: pinnya disorot dan popup-nya dibuka (tanpa menggambar ulang semua pin)
  useEffect(() => {
    const L = LRef.current
    if (!siap || !L) return
    const ganti = (id, aktif) => {
      const mk = penanda.current[id], x = tampilRef.current.find(y => y.id === id)
      if (mk && x) { mk.setIcon(pinIkon(L, warnaTitik(x), Number(x.total), aktif)); mk.setZIndexOffset(aktif ? 1000 : 0) }
    }
    if (terpilihLama.current && terpilihLama.current !== pilihId) ganti(terpilihLama.current, false)
    if (pilihId) {
      ganti(pilihId, true)
      if (bukaPopup.current === pilihId && penanda.current[pilihId]) { penanda.current[pilihId].openPopup(); bukaPopup.current = '' }
    }
    terpilihLama.current = pilihId
  }, [pilihId, siap])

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
  function pilihDariDaftar(s) { bukaPopup.current = s.id; setPilihId(s.id); fokusKe(s.lat, s.lng, 16) }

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
  // Nama sekolah yang diketik pendaftar (mis. "PNP") dihubungkan ke sekolah yang sudah ada di peta
  async function hubungkanAsal(b) {
    if (!terpilih || terpilih.organisasi_id !== b.organisasi_id) return
    if (!confirm(`Hubungkan ${b.jumlah} pendaftar yang mengetik "${b.asal}" ke "${terpilih.nama}"? Nama sekolah mereka akan disamakan dengan nama di peta.`)) return
    const { data, error } = await supabase.rpc('relawan_hubungkan_asal', { p_org: b.organisasi_id, p_asal: b.asal, p_sekolah: terpilih.id })
    if (error) { info(error.code === '42883' || error.code === 'PGRST202' ? 'Fitur ini belum aktif. Jalankan supabase-migrasi-hubungkan-asal.sql di Supabase (SQL Editor) satu kali.' : 'Gagal menghubungkan: ' + error.message); return }
    await muatData(); info(`${Number(data || 0)} pendaftar terhubung ke ${terpilih.nama}.`)
  }
  async function hapusSekolah(s) {
    if (!confirm(`Hapus titik "${s.nama}" dari peta? Data pendaftar tetap tersimpan, hanya tidak lagi terhubung ke sekolah ini. Kode QR sekolah ini juga lepas dari sekolah.`)) return
    const { error } = await supabase.from('relawan_sekolah').delete().eq('id', s.id)
    if (error) { info('Gagal menghapus: ' + error.message); return }
    setPilihId(''); await muatData(); info('Titik sekolah dihapus.')
  }

  // ---------- impor sekolah dari OpenStreetMap ----------
  function bukaImpor() {
    setForm(null); setPilihId(''); setHasil([])
    setImpor({ tahap: 'awal', orgId: operatorKota ? profil.organisasi_id : (fOrg && orgTambah.some(o => o.id === fOrg) ? fOrg : orgTambah[0]?.id || ''), daftar: [], pilih: { ...KATEGORI_BAWAAN }, galat: '' })
  }
  async function cariSekolahOtomatis() {
    const org = orgs.find(o => o.id === impor.orgId)
    if (!org) { setImpor(i => ({ ...i, galat: 'Pilih PMI dulu.' })); return }
    setImpor(i => ({ ...i, tahap: 'cari', sumber: 'osm', galat: '' }))
    try {
      const rel = await cariRelasi(org.nama)
      const daftar = await ambilSekolahOsm(rel.id)
      setImpor(i => ({ ...i, tahap: 'siap', daftar, wilayah: rel.nama }))
    } catch (e) { setImpor(i => ({ ...i, tahap: 'awal', galat: e.message || 'Gagal mengambil data sekolah.' })) }
  }
  // Cadangan bila server peta sibuk: baca daftar sekolah dari berkas Excel/CSV (kolom nama, alamat, lat, lng)
  async function imporDariBerkas(file) {
    if (!file) return
    setImpor(i => ({ ...i, tahap: 'cari', sumber: 'berkas', galat: '' }))
    try {
      const XLSX = await import('xlsx')
      const csv = /\.(csv|txt|tsv)$/i.test(file.name)
      // CSV dibaca sebagai teks mentah supaya koma desimal ("-0,9492") tidak diubah menjadi angka ribuan
      const wb = csv ? XLSX.read((await file.text()).replace(/^\ufeff/, ''), { type: 'string', raw: true }) : XLSX.read(await file.arrayBuffer(), { type: 'array' })
      const baris = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' })
      const { daftar, dilewati } = daftarDariBaris(baris)
      if (!daftar.length) throw new Error('Tidak ada baris yang sah. Pastikan ada kolom nama, lat, dan lng (alamat boleh kosong).')
      setImpor(i => ({ ...i, tahap: 'siap', daftar, wilayah: `berkas ${file.name}${dilewati ? ` (${dilewati} baris dilewati)` : ''}` }))
    } catch (e) { setImpor(i => ({ ...i, tahap: 'awal', galat: e.message || 'Gagal membaca berkas.' })) }
  }
  function unduhContohBerkas() {
    const isi = '\ufeffnama,alamat,lat,lng\nSMAN 1 Padang,Jl. Contoh No. 1,-0.9492,100.3543\nSMKN 2 Padang,Jl. Contoh No. 2,-0.9100,100.4000\n'
    const url = URL.createObjectURL(new Blob([isi], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a'); a.href = url; a.download = 'contoh-daftar-sekolah.csv'; document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  }
  async function imporSekarang(baru) {
    if (!baru.length) return
    setImpor(i => ({ ...i, tahap: 'simpan', galat: '' }))
    let masuk = 0
    for (let i = 0; i < baru.length; i += 300) {
      const potong = baru.slice(i, i + 300).map(x => ({ nama: x.nama, alamat: x.alamat, lat: x.lat, lng: x.lng }))
      const { data, error } = await supabase.rpc('relawan_impor_sekolah', { p_org: impor.orgId, p_data: potong })
      if (error) {
        const hilang = error.code === '42883' || error.code === 'PGRST202'
        setImpor(x => ({ ...x, tahap: 'siap', galat: hilang ? 'Fungsi impor belum aktif. Jalankan supabase-migrasi-impor-sekolah.sql di Supabase (SQL Editor) satu kali.' : /row-level security/.test(error.message || '') ? 'Anda tidak berwenang menambah sekolah untuk PMI ini.' : 'Gagal menyimpan: ' + error.message }))
        if (masuk) { await muatData() }
        return
      }
      masuk += Number(data || 0)
    }
    const h = await supabase.rpc('relawan_hubungkan_sekolah')
    const n = h.error ? 0 : Number(h.data || 0)
    kunciFit.current = ''
    setImpor(null); await muatData()
    info(`${masuk.toLocaleString('id-ID')} sekolah diimpor.${n ? ` ${n} pendaftar lama otomatis terhubung.` : ''}`)
  }
  // Hitung hasil impor: sekolah baru (belum ada di PMI itu) per kategori
  const imporOrg = impor ? orgs.find(o => o.id === impor.orgId) : null
  const sudahAda = new Set(sekolah.filter(x => x.organisasi_id === impor?.orgId).map(x => x.nama.trim().toLowerCase()))
  const imporBaru = impor?.tahap === 'siap' || impor?.tahap === 'simpan' ? impor.daftar.filter(x => !sudahAda.has(x.nama.toLowerCase())) : []
  const imporCacah = k => imporBaru.filter(x => x.kategori === k).length
  const imporTerpilih = imporBaru.filter(x => impor.pilih[x.kategori])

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
            <p className="desc">Pantau pendaftaran relawan per sekolah. Klik titik atau nama sekolah untuk melihat pendaftarnya. {bolehTambah ? 'Impor sekolah otomatis atau tandai lokasinya satu per satu agar muncul di peta.' : 'Titik sekolah ditandai oleh PMI kota/kabupaten masing-masing; Anda memantau semuanya.'}</p>
          </div>
          {banyakOrg && sekolah.length > 0 && (
            <select value={fOrg} onChange={e => { setFOrg(e.target.value); setPilihId('') }} aria-label="Saring menurut PMI" style={{ font: 'inherit', fontSize: 15, padding: '9px 12px', borderRadius: 10, border: '1px solid var(--line)', background: '#fff', minWidth: 220, maxWidth: 340 }}>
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
              <span>Angka di pin = jumlah pendaftar</span>
              <span>Lingkaran angka = beberapa sekolah berdekatan (ketuk untuk memperbesar)</span>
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

            {!form && !impor && bolehTambah && !galat && !muat && tampil.length === 0 && (
              <div className="pt-kartu" style={{ borderColor: '#E0A020', background: '#FFFBF0' }}>
                <h3>Belum ada sekolah di peta</h3>
                <div className="agt-sub" style={{ marginBottom: 10 }}>Peta hanya menampilkan sekolah yang sudah ditandai. Cara tercepat: impor daftar sekolah beserta lokasinya otomatis dari OpenStreetMap, lalu cukup rapikan seperlunya.</div>
                <button className="btn btn-primary" onClick={bukaImpor}>Impor sekolah otomatis</button>
              </div>
            )}

            {impor && !form && (
              <div className="pt-kartu" style={{ borderColor: '#3B82F6' }}>
                <h3>Impor sekolah dari OpenStreetMap</h3>
                <div className="agt-sub" style={{ marginBottom: 10 }}>Mengambil daftar sekolah dan lokasinya di wilayah PMI yang dipilih dari data peta terbuka. Hasilnya bisa dipindahkan atau dihapus satu per satu. Data &copy; kontributor OpenStreetMap.</div>
                {admin && impor.tahap === 'awal' && (
                  <label style={{ display: 'block', marginBottom: 10, fontSize: 13, fontWeight: 600 }}>PMI
                    <select value={impor.orgId} onChange={e => setImpor({ ...impor, orgId: e.target.value })} style={{ display: 'block', width: '100%', font: 'inherit', fontSize: 15, padding: '9px 12px', borderRadius: 10, border: '1px solid var(--line)', marginTop: 4 }}>
                      {orgTambah.map(o => <option key={o.id} value={o.id}>PMI {o.nama}</option>)}
                    </select>
                  </label>
                )}
                {!admin && imporOrg && impor.tahap === 'awal' && <div style={{ fontSize: 14, marginBottom: 10 }}>Wilayah: <b>PMI {imporOrg.nama}</b></div>}
                {impor.galat && <div role="alert" style={{ background: '#FAE8E6', color: '#B3261E', padding: '8px 12px', borderRadius: 9, fontSize: 13, marginBottom: 10 }}>{impor.galat}</div>}

                {impor.tahap === 'awal' && (
                  <div className="agt-aksi">
                    <button className="btn btn-primary" onClick={cariSekolahOtomatis}>Cari sekolah</button>
                    <button className="btn btn-ghost" onClick={() => setImpor(null)}>Batal</button>
                  </div>
                )}
                {impor.tahap === 'awal' && (
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed var(--line)' }}>
                    <div className="agt-sub" style={{ marginBottom: 8 }}>Server peta sibuk atau sekolah belum lengkap? Impor dari berkas Excel/CSV berisi kolom <b>nama, alamat, lat, lng</b>.</div>
                    <div className="agt-aksi">
                      <label className="btn btn-ghost" style={{ cursor: 'pointer', textTransform: 'none', letterSpacing: 0, fontWeight: 600 }}>Pilih berkas
                        <input type="file" accept=".csv,.xlsx,.xls,.txt" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; imporDariBerkas(f) }} />
                      </label>
                      <button className="btn btn-ghost" onClick={unduhContohBerkas}>Unduh contoh berkas</button>
                    </div>
                  </div>
                )}
                {impor.tahap === 'cari' && <div className="agt-sub">{impor.sumber === 'berkas' ? 'Membaca berkas…' : `Mencari sekolah di PMI ${imporOrg?.nama}… Ini bisa memakan waktu sampai 1 menit.`}</div>}
                {(impor.tahap === 'siap' || impor.tahap === 'simpan') && (
                  <>
                    <div className="agt-sub" style={{ marginBottom: 8 }}>Ditemukan <b>{impor.daftar.length}</b> sekolah di {impor.wilayah}. <b>{imporBaru.length}</b> belum ada di peta. Pilih jenis yang diimpor:</div>
                    <div style={{ display: 'grid', gap: 6, marginBottom: 10 }}>
                      {KATEGORI.map(([k, nama]) => (
                        <label key={k} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
                          <input type="checkbox" style={{ width: 'auto' }} checked={!!impor.pilih[k]} disabled={impor.tahap === 'simpan' || imporCacah(k) === 0} onChange={e => setImpor({ ...impor, pilih: { ...impor.pilih, [k]: e.target.checked } })} />
                          <span>{nama} <b>({imporCacah(k)})</b></span>
                        </label>
                      ))}
                    </div>
                    <div className="agt-aksi">
                      <button className="btn btn-primary" disabled={impor.tahap === 'simpan' || imporTerpilih.length === 0} onClick={() => imporSekarang(imporTerpilih)}>{impor.tahap === 'simpan' ? 'Menyimpan…' : `Impor ${imporTerpilih.length} sekolah`}</button>
                      <button className="btn btn-ghost" disabled={impor.tahap === 'simpan'} onClick={() => setImpor(null)}>Batal</button>
                    </div>
                  </>
                )}
              </div>
            )}

            {!form && !impor && bolehTambah && !galat && (
              <div className="agt-aksi">
                <button className="btn btn-primary" onClick={() => mulaiTandai()}>+ Tandai Sekolah di Peta</button>
                {tampil.length > 0 && <button className="btn btn-ghost" onClick={bukaImpor}>Impor sekolah otomatis</button>}
              </div>
            )}

            {terpilih && !form && !impor && (
              <div className="pt-kartu" id="kartu-sekolah">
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
                  <div className="pt-daftar" style={{ maxHeight: 360, marginBottom: 10 }}>
                    {anggota.map(a => (
                      <div key={a.id} className="pt-baris">
                        <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><b>{a.nama_lengkap}</b><br /><small>{[labelJenis(a.jenis), a.kelas, a.no_hp].filter(Boolean).join(' · ')}{!a.sekolah_id ? ' · dicocokkan dari nama sekolah' : ''}</small></span>
                        <span className="agt-chip" style={{ background: STATUS_RELAWAN[a.status]?.bg || '#EFE8E8', color: STATUS_RELAWAN[a.status]?.warna || '#4A403C' }}>{STATUS_RELAWAN[a.status]?.label || a.status}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="agt-aksi">
                  <Link className="btn btn-primary" href="/relawan/anggota">Buka daftar & verifikasi</Link>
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

            {!form && !impor && bolehTambah && belum.length > 0 && (
              <div className="pt-kartu">
                <h3>Belum ada di peta</h3>
                <div className="agt-sub" style={{ marginBottom: 8 }}>Nama sekolah yang diketik pendaftar tetapi belum terhubung ke titik di peta (mis. singkatan seperti "PNP"). Ada dua cara: <b>Tandai lokasi</b> bila sekolahnya belum ada di peta, atau <b>Hubungkan</b> bila sekolahnya sudah ada (klik sekolahnya dulu di peta atau daftar).</div>
                {terpilih && <div style={{ background: '#E8F0FE', color: '#0B3C8C', borderRadius: 9, padding: '7px 11px', fontSize: 13, marginBottom: 8 }}>Sekolah terpilih: <b>{terpilih.nama}</b></div>}
                <div className="pt-daftar" style={{ maxHeight: 230 }}>
                  {belum.filter(b => admin || b.organisasi_id === profil?.organisasi_id).map((b, i) => (
                    <div key={i} className="pt-baris">
                      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><b>{b.asal}</b><br /><small>{b.jumlah} pendaftar{admin ? ' · PMI ' + b.organisasi : ''}</small></span>
                      <span style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'stretch' }}>
                        {terpilih && terpilih.organisasi_id === b.organisasi_id && bolehKelola(b.organisasi_id) && <button className="btn btn-primary" onClick={() => hubungkanAsal(b)}>Hubungkan</button>}
                        <button className="btn btn-ghost" onClick={() => mulaiTandai({ nama: b.asal, organisasi_id: b.organisasi_id })}>Tandai lokasi</button>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!form && !impor && (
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

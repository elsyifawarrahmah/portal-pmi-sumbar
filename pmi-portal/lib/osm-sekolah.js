// Mengambil daftar sekolah dan lokasinya dari OpenStreetMap (data terbuka, © kontributor OpenStreetMap, lisensi ODbL).
// Dipanggil dari browser: Nominatim untuk menemukan batas wilayah, Overpass untuk daftar sekolah di dalam batas itu.
export const ENDPOINT_OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']

// Urutan tampil dan nama kategori. "sd" tidak dicentang bawaan karena PMR/KSR umumnya SMP ke atas.
export const KATEGORI = [
  ['smp', 'SMP / MTs'],
  ['sma', 'SMA / SMK / MA'],
  ['kampus', 'Perguruan tinggi'],
  ['sd', 'SD / MI'],
  ['lain', 'Lainnya'],
]
export const KATEGORI_BAWAAN = { smp: true, sma: true, kampus: true, sd: false, lain: true }

const KAMPUS = /(^|[^A-Z])(UNIVERSITAS|INSTITUT|POLITEKNIK|AKADEMI|SEKOLAH TINGGI|STIKES|STIKOM|STAIN|UIN|IAIN|UNIV)([^A-Z]|$)/
const SMP = /(^|[^A-Z])(SMP[A-Z]{0,3}|MTS[A-Z]{0,2}|SLTP|SEKOLAH MENENGAH PERTAMA|MADRASAH TSANAWIYAH)([^A-Z]|$)/
const SMA = /(^|[^A-Z])(SMA[A-Z]{0,3}|SMK[A-Z]{0,3}|SMTA|SLTA|SMU|MAN|MAS|MA(?![A-Z'’‘`])|SEKOLAH MENENGAH ATAS|SEKOLAH MENENGAH KEJURUAN|MADRASAH ALIYAH)([^A-Z]|$)/
const SD = /(^|[^A-Z])(SD[A-Z]{0,3}|MI[NS]?|SEKOLAH DASAR|MADRASAH IBTIDAIYAH)([^A-Z]|$)/

export function kategoriSekolah(nama, tags = {}) {
  const n = String(nama || '').toUpperCase()
  if (tags.amenity === 'college' || tags.amenity === 'university' || KAMPUS.test(n)) return 'kampus'
  if (SMP.test(n)) return 'smp'
  if (SMA.test(n)) return 'sma'
  if (SD.test(n)) return 'sd'
  return 'lain'
}

export const queryOverpass = relId =>
  `[out:json][timeout:60];area(${3600000000 + Number(relId)})->.a;(nwr["amenity"="school"]["name"](area.a);nwr["amenity"~"^(college|university)$"]["name"](area.a););out center tags;`

function alamatDari(t = {}) {
  const jalan = t['addr:street'] ? (t['addr:housenumber'] ? `${t['addr:street']} No. ${t['addr:housenumber']}` : t['addr:street']) : ''
  return [jalan, t['addr:suburb'] || t['addr:subdistrict'], t['addr:city']].filter(Boolean).join(', ').slice(0, 300) || null
}

// Ubah hasil Overpass menjadi daftar sekolah bersih tanpa nama ganda
export function ubahElemen(elemen) {
  const lihat = new Set(), hasil = []
  for (const el of elemen || []) {
    const lat = Number(el.lat ?? el.center?.lat), lng = Number(el.lon ?? el.center?.lon)
    const nama = String(el.tags?.name || '').trim().replace(/\s+/g, ' ').slice(0, 150)
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || nama.length < 3) continue
    const kunci = nama.toLowerCase()
    if (lihat.has(kunci)) continue
    lihat.add(kunci)
    hasil.push({ nama, alamat: alamatDari(el.tags), lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, kategori: kategoriSekolah(nama, el.tags) })
  }
  return hasil
}

async function ambilJson(url, opsi, batasMs) {
  const kendali = new AbortController(), timer = setTimeout(() => kendali.abort(), batasMs)
  try {
    const r = await fetch(url, { ...opsi, signal: kendali.signal })
    if (!r.ok) throw new Error('HTTP ' + r.status)
    return await r.json()
  } finally { clearTimeout(timer) }
}

// Cari relasi batas wilayah, mis. "Kota Padang"
export async function cariRelasi(namaWilayah) {
  const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&countrycodes=id&accept-language=id&q=' + encodeURIComponent(namaWilayah + ', Sumatera Barat')
  const j = await ambilJson(url, {}, 20000)
  const r = (j || []).find(x => x.osm_type === 'relation' && (x.category === 'boundary' || x.type === 'administrative')) || (j || []).find(x => x.osm_type === 'relation')
  if (!r) throw new Error(`Batas wilayah "${namaWilayah}" tidak ditemukan di OpenStreetMap.`)
  return { id: Number(r.osm_id), nama: r.display_name }
}

// Ambil semua sekolah di dalam batas wilayah; mencoba beberapa server Overpass bila satu sibuk
export async function ambilSekolahOsm(relId) {
  let terakhir = null
  for (const ep of ENDPOINT_OVERPASS) {
    try {
      const j = await ambilJson(ep, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(queryOverpass(relId)) }, 75000)
      if (!Array.isArray(j.elements)) throw new Error('Jawaban tidak dikenal')
      return ubahElemen(j.elements)
    } catch (e) { terakhir = e }
  }
  throw new Error('Server data peta sedang sibuk atau tidak dapat dihubungi (' + (terakhir?.message || 'galat') + '). Coba lagi beberapa menit lagi.')
}

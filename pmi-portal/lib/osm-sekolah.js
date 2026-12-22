// Mengambil daftar sekolah dan lokasinya dari OpenStreetMap (data terbuka, © kontributor OpenStreetMap, lisensi ODbL).
// Dipanggil dari browser: Nominatim untuk menemukan batas wilayah, Overpass untuk daftar sekolah di dalam batas itu.
// Beberapa server publik dicoba sekaligus; yang pertama menjawab dengan benar dipakai.
export const ENDPOINT_OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]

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
  `[out:json][timeout:50];area(${3600000000 + Number(relId)})->.a;(nwr["amenity"="school"]["name"](area.a);nwr["amenity"~"^(college|university)$"]["name"](area.a););out center tags;`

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

// Ambil pesan galat yang bisa dibaca dari halaman XML/HTML milik server Overpass
export function ringkasBalasan(teks) {
  const t = String(teks || '')
  const m = t.match(/<remark>([\s\S]*?)<\/remark>/i) || t.match(/Error<\/strong>:?\s*([\s\S]*?)<\/p>/i) || t.match(/<title>([\s\S]*?)<\/title>/i)
  return (m ? m[1] : t).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)
}

async function panggilOverpass(endpoint, query, kendali) {
  const r = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(query), signal: kendali.signal })
  const teks = await r.text()
  if (!r.ok) throw new Error('HTTP ' + r.status + (ringkasBalasan(teks) ? ' (' + ringkasBalasan(teks) + ')' : ''))
  let j
  try { j = JSON.parse(teks) } catch (e) { throw new Error('balasan bukan data: ' + (ringkasBalasan(teks) || 'kosong')) }
  if (!Array.isArray(j.elements)) throw new Error('jawaban tidak dikenal')
  // Server kadang tetap menjawab tetapi menandai kegagalan (waktu habis, memori) dan hasilnya tidak lengkap
  if (j.remark && /error|timed out|memory/i.test(j.remark)) throw new Error(String(j.remark).slice(0, 140))
  return j.elements
}

// Ambil semua sekolah di dalam batas wilayah. Semua server dicoba bersamaan; yang pertama berhasil dipakai.
// Bila semua gagal, pesan galat menyebut alasan tiap server.
export async function ambilSekolahOsm(relId, { batasMs = 60000 } = {}) {
  const query = queryOverpass(relId), kendali = new AbortController(), alasan = []
  const timer = setTimeout(() => kendali.abort(), batasMs)
  try {
    const elemen = await Promise.any(ENDPOINT_OVERPASS.map(ep => panggilOverpass(ep, query, kendali).catch(e => {
      alasan.push(new URL(ep).hostname + ': ' + (e.name === 'AbortError' ? 'terlalu lama' : e.message))
      throw e
    })))
    return ubahElemen(elemen)
  } catch (e) {
    // Cadangan: minta server portal mengambilkan datanya
    try {
      const j = await ambilJson('/api/sekolah?rel=' + Number(relId), {}, 58000)
      if (Array.isArray(j.elements)) return ubahElemen(j.elements)
    } catch (x) {}
    throw new Error('Server data peta tidak dapat diambil (' + alasan.join(' | ') + '). Coba lagi beberapa menit lagi, atau pakai impor dari berkas Excel/CSV.')
  } finally { clearTimeout(timer); kendali.abort() }
}

// Cadangan tanpa internet ke server peta: baris dari berkas Excel/CSV (kolom nama, alamat, lat, lng; nama kolom fleksibel)
const KOLOM = { nama: /^(nama|nama[_ ]?sekolah|sekolah|name)$/i, alamat: /^(alamat|address)$/i, lat: /^(lat|latitude|lintang)$/i, lng: /^(lng|lon|long|longitude|bujur)$/i }
export function daftarDariBaris(baris) {
  const hasil = [], lihat = new Set(); let dilewati = 0
  for (const b of baris || []) {
    const ambil = re => { const k = Object.keys(b).find(x => re.test(String(x).replace(/^\ufeff/, '').trim().replace(/^["']+|["']+$/g, ''))); return k === undefined ? '' : b[k] }
    const nama = String(ambil(KOLOM.nama)).trim().replace(/\s+/g, ' ').slice(0, 150)
    const lat = Number(String(ambil(KOLOM.lat)).replace(',', '.')), lng = Number(String(ambil(KOLOM.lng)).replace(',', '.'))
    const sah = nama.length >= 3 && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)
    if (!sah || lihat.has(nama.toLowerCase())) { dilewati++; continue }
    lihat.add(nama.toLowerCase())
    hasil.push({ nama, alamat: String(ambil(KOLOM.alamat)).trim().slice(0, 300) || null, lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, kategori: kategoriSekolah(nama) })
  }
  return { daftar: hasil, dilewati }
}

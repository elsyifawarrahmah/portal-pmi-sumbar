// Perantara data terbuka BMKG (gempa dan peringatan dini cuaca). Sumber wajib dicantumkan: BMKG.
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
const ambil = async url => {
  const r = await fetch(url, { next: { revalidate: 60 }, signal: AbortSignal.timeout(9000) })
  if (!r.ok) throw new Error('gagal')
  return r
}
const gempa = async nama => (await (await ambil(`https://data.bmkg.go.id/DataMKG/TEWS/${nama}.json`)).json()).Infogempa.gempa
const bersih = s => String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').trim()
async function cuaca() {
  const xml = await (await ambil('https://www.bmkg.go.id/alerts/nowcast/id')).text()
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
    const isi = tag => bersih(m[1].match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1])
    return { judul: isi('title'), uraian: isi('description'), waktu: isi('pubDate'), tautan: isi('link') }
  })
}

// Infografik resmi BMKG ada di berkas detail peringatan (hanya diambil untuk Sumatera Barat)
async function denganGambar(daftar) {
  let n = 0
  return Promise.all(daftar.map(async c => {
    if (!/sumatera barat/i.test(c.judul) || n++ >= 3 || !c.tautan.startsWith('https://www.bmkg.go.id/')) return c
    try {
      const xml = await (await ambil(c.tautan)).text()
      const web = bersih(xml.match(/<web>([\s\S]*?)<\/web>/)?.[1])
      return /^https:\/\/[a-z0-9.-]*bmkg\.go\.id\//i.test(web) ? { ...c, gambar: web } : c
    } catch { return c }
  }))
}

export async function GET() {
  const [a, b, c] = await Promise.allSettled([gempa('autogempa'), gempa('gempadirasakan'), cuaca().then(denganGambar)])
  const nilai = x => (x.status === 'fulfilled' ? x.value : null)
  return NextResponse.json({ terbaru: nilai(a), dirasakan: nilai(b), cuaca: nilai(c) })
}

// Jalur cadangan impor sekolah: server portal yang mengambil data bila browser gagal. Hanya untuk pengguna login (middleware).
import { NextResponse } from 'next/server'
import { ENDPOINT_OVERPASS, queryOverpass } from '@/lib/osm-sekolah'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request) {
  const rel = Number(new URL(request.url).searchParams.get('rel'))
  if (!Number.isInteger(rel) || rel <= 0) return NextResponse.json({ pesan: 'Wilayah tidak valid.' }, { status: 400 })
  try {
    const elements = await Promise.any(ENDPOINT_OVERPASS.map(async ep => {
      const r = await fetch(ep, { method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(50000), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'PortalDataPMISumbar/1.0 (https://portal-pmi-sumbar.vercel.app)' }, body: 'data=' + encodeURIComponent(queryOverpass(rel)) })
      const j = await r.json()
      if (!r.ok || !Array.isArray(j.elements) || /error|timed out|memory/i.test(j.remark || '')) throw new Error('gagal')
      return j.elements
    }))
    return NextResponse.json({ elements })
  } catch { return NextResponse.json({ pesan: 'Server peta belum menjawab.' }, { status: 502 }) }
}

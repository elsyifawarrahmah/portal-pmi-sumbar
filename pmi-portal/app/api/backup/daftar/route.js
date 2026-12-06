// Daftar backup otomatis yang tersimpan + status terakhir. Hanya admin.
import { NextResponse } from 'next/server'
import { BUCKET, NAMA_BERKAS } from '@/lib/backup-server'
import { klienLayanan, jadwalSiap, pastikanAdmin } from '@/lib/backup-auth'

export const dynamic = 'force-dynamic'

export async function GET() {
  const a = await pastikanAdmin()
  if (!a.ok) return NextResponse.json({ pesan: a.pesan }, { status: a.status })
  const siap = { layanan: !!process.env.SUPABASE_SERVICE_ROLE_KEY, jadwal: jadwalSiap() }
  if (!siap.layanan) return NextResponse.json({ siap, status: null, berkas: [] })
  const admin = klienLayanan()
  const { data, error } = await admin.storage.from(BUCKET).list('', { limit: 1000 })
  if (error) {
    if (/not found/i.test(error.message || '')) return NextResponse.json({ siap, status: null, berkas: [] }) // belum pernah backup
    return NextResponse.json({ pesan: 'Gagal membaca daftar backup: ' + error.message }, { status: 500 })
  }
  const berkas = (data || []).filter(f => NAMA_BERKAS.test(f.name))
    .map(f => ({ nama: f.name, ukuran: f.metadata?.size ?? null, waktu: f.updated_at || f.created_at || null }))
    .sort((x, y) => y.nama.localeCompare(x.nama))
  let status = null
  try {
    const r = await admin.storage.from(BUCKET).download('_status.json')
    if (!r.error && r.data) status = JSON.parse(await r.data.text())
  } catch (e) { /* belum ada status */ }
  return NextResponse.json({ siap, status, berkas })
}

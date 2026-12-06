// Backup otomatis. Dipanggil Vercel Cron tiap hari (GET + CRON_SECRET) atau admin lewat tombol "Buat backup sekarang" (POST).
// Butuh SUPABASE_SERVICE_ROLE_KEY dan CRON_SECRET di Vercel.
import { NextResponse } from 'next/server'
import { jalankanBackup, catatGagal } from '@/lib/backup-server'
import { klienLayanan, rahasiaCocok, pastikanAdmin } from '@/lib/backup-auth'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function jalan() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ kode: 'tanpa_kunci', pesan: 'Server belum memiliki SUPABASE_SERVICE_ROLE_KEY. Pasang di Vercel lalu Redeploy.' }, { status: 501 })
  const admin = klienLayanan()
  try {
    const status = await jalankanBackup(admin)
    return NextResponse.json(status)
  } catch (e) {
    await catatGagal(admin, e.message)
    return NextResponse.json({ ok: false, pesan: e.message }, { status: 500 })
  }
}

// Jadwal harian: hanya dengan kunci rahasia
export async function GET(request) {
  if (!rahasiaCocok(request.headers.get('authorization'))) return NextResponse.json({ pesan: 'Tidak diizinkan.' }, { status: 401 })
  return jalan()
}

// Tombol manual: admin yang login (atau kunci rahasia)
export async function POST(request) {
  if (!rahasiaCocok(request.headers.get('authorization'))) {
    const a = await pastikanAdmin()
    if (!a.ok) return NextResponse.json({ pesan: a.pesan }, { status: a.status })
  }
  return jalan()
}

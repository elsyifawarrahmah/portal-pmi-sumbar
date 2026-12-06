// Tautan unduh sementara (60 detik) untuk satu berkas backup. Hanya admin.
import { NextResponse } from 'next/server'
import { BUCKET, NAMA_BERKAS } from '@/lib/backup-server'
import { klienLayanan, pastikanAdmin } from '@/lib/backup-auth'

export const dynamic = 'force-dynamic'

export async function GET(request) {
  const a = await pastikanAdmin()
  if (!a.ok) return NextResponse.json({ pesan: a.pesan }, { status: a.status })
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ pesan: 'Server belum memiliki SUPABASE_SERVICE_ROLE_KEY.' }, { status: 501 })
  const nama = new URL(request.url).searchParams.get('nama') || ''
  if (!NAMA_BERKAS.test(nama)) return NextResponse.json({ pesan: 'Nama berkas tidak valid.' }, { status: 400 })
  const { data, error } = await klienLayanan().storage.from(BUCKET).createSignedUrl(nama, 60, { download: nama })
  if (error || !data?.signedUrl) return NextResponse.json({ pesan: 'Berkas tidak ditemukan.' }, { status: 404 })
  return NextResponse.json({ url: data.signedUrl })
}

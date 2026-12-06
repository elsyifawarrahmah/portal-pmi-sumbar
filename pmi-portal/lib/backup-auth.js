// Pemeriksaan hak akses untuk rute backup (hanya dipakai di server).
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { timingSafeEqual } from 'crypto'

// Klien dengan kunci layanan (melewati RLS). Jangan pernah dipakai di browser.
export const klienLayanan = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })

export const jadwalSiap = () => !!(process.env.CRON_SECRET && process.env.CRON_SECRET.length >= 16)

// Vercel Cron mengirim "Authorization: Bearer <CRON_SECRET>". Dibandingkan dengan waktu tetap agar tidak bisa ditebak.
export function rahasiaCocok(header) {
  if (!jadwalSiap()) return false
  const a = Buffer.from(String(header || '')), b = Buffer.from('Bearer ' + process.env.CRON_SECRET)
  return a.length === b.length && timingSafeEqual(a, b)
}

// Pemanggil harus admin yang sedang login
export async function pastikanAdmin() {
  const jar = cookies()
  const supa = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { cookies: { get: n => jar.get(n)?.value, set() {}, remove() {} } })
  const { data: { user } } = await supa.auth.getUser()
  if (!user) return { ok: false, status: 401, pesan: 'Anda belum login.' }
  const { data: prof } = await supa.from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (prof?.role !== 'admin') return { ok: false, status: 403, pesan: 'Hanya admin yang boleh mengakses backup.' }
  return { ok: true }
}

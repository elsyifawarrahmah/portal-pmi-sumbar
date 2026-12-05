// Membuat akun operator PMI kab/kota. Boleh dipanggil admin, operator PMI Provinsi (semua PMI),
// dan operator PMI kab/kota (hanya untuk PMI-nya sendiri). Aturan itu dipegang fungsi SQL pd_akses_pmi.
// Membutuhkan variabel lingkungan SUPABASE_SERVICE_ROLE_KEY di Vercel (kunci rahasia, jangan dibagikan).
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function POST(request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const layanan = process.env.SUPABASE_SERVICE_ROLE_KEY

  // 1. Pastikan pemanggil admin atau operator yang sedang login
  const jar = cookies()
  const supa = createServerClient(url, anon, { cookies: { get: n => jar.get(n)?.value, set() {}, remove() {} } })
  const { data: { user } } = await supa.auth.getUser()
  if (!user) return NextResponse.json({ pesan: 'Anda belum login.' }, { status: 401 })
  const { data: prof } = await supa.from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (prof?.role !== 'admin' && prof?.role !== 'operator') return NextResponse.json({ pesan: 'Hanya admin atau operator PMI yang boleh menambah operator.' }, { status: 403 })
  if (!layanan) return NextResponse.json({ kode: 'tanpa_kunci', pesan: 'Server belum memiliki kunci layanan Supabase (SUPABASE_SERVICE_ROLE_KEY).' }, { status: 501 })

  // 2. Periksa isian
  let b; try { b = await request.json() } catch { return NextResponse.json({ pesan: 'Isian tidak terbaca.' }, { status: 400 }) }
  const email = String(b.email || '').trim().toLowerCase(), nama = String(b.nama || '').trim(), password = String(b.password || ''), org = String(b.organisasi_id || '')
  if (!EMAIL.test(email)) return NextResponse.json({ pesan: 'Email tidak valid.' }, { status: 400 })
  if (nama.length < 2 || nama.length > 100) return NextResponse.json({ pesan: 'Nama harus 2 sampai 100 huruf.' }, { status: 400 })
  if (password.length < 8) return NextResponse.json({ pesan: 'Kata sandi sementara minimal 8 karakter.' }, { status: 400 })
  if (!UUID.test(org)) return NextResponse.json({ pesan: 'Pilih PMI untuk operator ini.' }, { status: 400 })

  // Hak akses diperiksa dengan sesi pemanggil sendiri: admin/operator Provinsi = semua PMI, operator kota = PMI-nya saja
  const { data: boleh, error: eAkses } = await supa.rpc('pd_akses_pmi', { org })
  if (eAkses) return NextResponse.json({ pesan: 'Pemeriksaan hak akses gagal. Pastikan supabase-migrasi-relawan-penguatan.sql sudah dijalankan.' }, { status: 500 })
  if (!boleh) return NextResponse.json({ pesan: 'Anda hanya boleh menambah operator untuk PMI Anda sendiri.' }, { status: 403 })

  // 3. Buat akun lalu tetapkan peran operator dan PMI-nya
  const admin = createClient(url, layanan, { auth: { autoRefreshToken: false, persistSession: false } })
  const { data: o } = await admin.from('pmi_organisasi').select('id, jenis').eq('id', org).maybeSingle()
  if (!o) return NextResponse.json({ pesan: 'PMI tidak ditemukan.' }, { status: 400 })
  // Operator tingkat Provinsi (akses lengkap) hanya boleh diangkat admin
  if (o.jenis === 'provinsi' && prof.role !== 'admin') return NextResponse.json({ pesan: 'Operator PMI Provinsi hanya dapat ditambahkan oleh admin.' }, { status: 403 })
  const { data: baru, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { nama_lengkap: nama } })
  if (error || !baru?.user) {
    const sudah = /already|registered|exists/i.test(error?.message || '')
    return NextResponse.json({ pesan: sudah ? 'Email ini sudah terdaftar. Admin dapat mengubah perannya di halaman Operator (tab Semua akun).' : 'Gagal membuat akun.' }, { status: sudah ? 409 : 500 })
  }
  const { error: e2 } = await admin.from('profiles').upsert({ id: baru.user.id, nama_lengkap: nama, role: 'operator', organisasi_id: org }, { onConflict: 'id' })
  if (e2) return NextResponse.json({ pesan: 'Akun dibuat, tetapi peran operator gagal diatur: ' + e2.message }, { status: 500 })
  return NextResponse.json({ ok: true, email })
}

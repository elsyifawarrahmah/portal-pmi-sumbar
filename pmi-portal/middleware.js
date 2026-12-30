import { createServerClient } from '@supabase/ssr'
import { NextResponse } from 'next/server'

export async function middleware(request) {
  let response = NextResponse.next({ request: { headers: request.headers } })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        get(name) { return request.cookies.get(name)?.value },
        set(name, value, options) {
          request.cookies.set({ name, value, ...options })
          response = NextResponse.next({ request: { headers: request.headers } })
          response.cookies.set({ name, value, ...options })
        },
        remove(name, options) {
          request.cookies.set({ name, value: '', ...options })
          response = NextResponse.next({ request: { headers: request.headers } })
          response.cookies.set({ name, value: '', ...options })
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()
  const isLoginPage = request.nextUrl.pathname === '/login'
  // Halaman pendaftaran relawan (dibuka lewat QR) harus bisa diakses tanpa login
  const isPublic = ['/pasang', '/lupa-password', '/reset-password'].includes(request.nextUrl.pathname) || request.nextUrl.pathname === '/daftar' || request.nextUrl.pathname.startsWith('/daftar/')
  // Jadwal backup dari Vercel Cron tidak membawa sesi login; rutenya sendiri yang memeriksa kunci rahasia (CRON_SECRET) atau admin
  const isCron = request.nextUrl.pathname === '/api/backup/harian'

  // Webhook notifikasi diperiksa dengan kunci rahasia di rutenya sendiri
  const isWebhook = request.nextUrl.pathname === '/api/notif' && request.method === 'POST'

  if (!user && !isLoginPage && !isWebhook && !isPublic && !isCron) {
    return NextResponse.redirect(new URL('/login', request.url))
  }
  if (user && isLoginPage) {
    return NextResponse.redirect(new URL('/dashboard', request.url))
  }
  return response
}

export const config = {
  // File publik (gambar, ikon, manifest) harus bisa dibuka tanpa login,
  // kalau tidak, logo di halaman login rusak karena dialihkan ke /login.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico)$).*)'],
}

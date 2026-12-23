// PUT  : simpan langganan notifikasi milik akun yang login
// POST : dipanggil Database Webhook Supabase saat ada pendaftar baru (header x-kunci = NOTIF_SECRET)
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const layanan = () => createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
const jawab = (status, ok = status === 200) => NextResponse.json({ ok }, { status })

export async function PUT(request) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return jawab(501)
  const jar = cookies()
  const sb = createServerClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { cookies: { get: n => jar.get(n)?.value, set() {}, remove() {} } })
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return jawab(401)
  const s = await request.json().catch(() => null)
  if (!s?.endpoint?.startsWith('https://') || !s.keys) return jawab(400)
  const { error } = await layanan().from('portal_push').upsert({ endpoint: s.endpoint, user_id: user.id, langganan: s })
  return jawab(error ? 500 : 200)
}

export async function POST(request) {
  const { NOTIF_SECRET, VAPID_PRIVATE_KEY, NEXT_PUBLIC_VAPID_PUBLIC_KEY: pub } = process.env
  if (!NOTIF_SECRET || request.headers.get('x-kunci') !== NOTIF_SECRET) return jawab(401)
  if (!VAPID_PRIVATE_KEY || !pub) return jawab(501)
  const badan = await request.json().catch(() => ({}))
  const r = badan.record, pesan = badan.table === 'pmi_pesan'
  if (!r?.organisasi_id || (!pesan && r.status !== 'menunggu')) return jawab(200)

  const db = layanan()
  const [{ data: orgs }, { data: akun }] = await Promise.all([
    db.from('pmi_organisasi').select('id, nama, jenis'),
    db.from('profiles').select('id, role, organisasi_id').in('role', ['admin', 'operator']),
  ])
  const prov = (orgs || []).filter(o => o.jenis === 'provinsi').map(o => o.id)
  // Pesan: dari Provinsi ke daerahnya, dari daerah ke Provinsi; pengirim tidak dikabari
  const keProv = a => a.role === 'admin' || prov.includes(a.organisasi_id)
  const ids = (akun || []).filter(a => !pesan ? keProv(a) || a.organisasi_id === r.organisasi_id : a.id !== r.pengirim && (r.dari_prov ? a.organisasi_id === r.organisasi_id : keProv(a))).map(a => a.id)
  const { data: daftar } = await db.from('portal_push').select('endpoint, langganan').in('user_id', ids)

  webpush.setVapidDetails('mailto:admin@pmisumbar.or.id', pub, VAPID_PRIVATE_KEY)
  const nama = (orgs || []).find(o => o.id === r.organisasi_id)?.nama || 'PMI'
  const isi = JSON.stringify(pesan ? { title: 'Pesan baru', body: `Ada pesan baru di ruang ${nama}.`, url: '/pesan' } : { title: 'Pendaftar relawan baru', body: `Ada pendaftar baru di ${nama} yang menunggu verifikasi.`, url: '/relawan/anggota' })
  await Promise.all((daftar || []).map(l => webpush.sendNotification(l.langganan, isi).catch(async e => {
    if (e.statusCode === 404 || e.statusCode === 410) await db.from('portal_push').delete().eq('endpoint', l.endpoint)
  })))
  return jawab(200)
}

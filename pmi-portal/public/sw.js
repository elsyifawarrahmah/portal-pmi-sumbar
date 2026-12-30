// PENTING: angka versi ini HARUS disamakan dengan APP_VERSION di lib/versi.js setiap kali dinaikkan.
const APP_VERSION = 'v7'
const CACHE = 'portal-pmi-' + APP_VERSION

// Pasang versi baru secepatnya, tidak menunggu semua tab lama ditutup
self.addEventListener('install', () => { self.skipWaiting() })

// Begitu aktif: buang cache versi lama dan langsung ambil alih semua tab yang terbuka
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const nama = await caches.keys()
    await Promise.all(nama.filter(n => n !== CACHE).map(n => caches.delete(n)))
    await self.clients.claim()
  })())
})

// Halaman bisa memaksa versi baru aktif lebih cepat lewat pesan ini
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting() })

// Jaringan diutamakan supaya isi web selalu yang terbaru; cache hanya cadangan kalau sedang offline
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return
  const url = new URL(e.request.url)
  if (url.origin !== self.location.origin) return
  e.respondWith((async () => {
    try {
      const jawaban = await fetch(e.request)
      const c = await caches.open(CACHE)
      c.put(e.request, jawaban.clone()).catch(() => {})
      return jawaban
    } catch (err) {
      const simpanan = await caches.match(e.request)
      return simpanan || Response.error()
    }
  })())
})

self.addEventListener('push', e => {
  let d = { title: 'Portal PMI', body: 'Ada pemberitahuan baru.' }
  try { d = e.data.json() } catch (x) {}
  e.waitUntil(self.registration.showNotification(d.title, { body: d.body, icon: '/icon-192.png', data: { url: d.url || '/dashboard' } }))
})
self.addEventListener('notificationclick', e => {
  e.notification.close()
  e.waitUntil(clients.openWindow(e.notification.data?.url || '/dashboard'))
})

self.addEventListener('push', e => {
  let d = { title: 'Portal PMI', body: 'Ada pemberitahuan baru.' }
  try { d = e.data.json() } catch (x) {}
  e.waitUntil(self.registration.showNotification(d.title, { body: d.body, icon: '/icon-192.png', data: { url: d.url || '/dashboard' } }))
})
self.addEventListener('notificationclick', e => {
  e.notification.close()
  e.waitUntil(clients.openWindow(e.notification.data?.url || '/dashboard'))
})

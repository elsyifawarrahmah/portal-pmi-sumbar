'use client'
// Tanpa ini, HP yang sudah memasang aplikasi bisa tersangkut di tampilan lama karena
// service worker versi lama masih aktif. Komponen ini memeriksa versi baru secara berkala
// dan begitu ketemu, langsung mengaktifkannya lalu memuat ulang halaman satu kali.
import { useEffect } from 'react'

export default function AutoUpdate() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    let sudahMuatUlang = false
    const muatUlangSekali = () => {
      if (sudahMuatUlang) return
      sudahMuatUlang = true
      window.location.reload()
    }
    navigator.serviceWorker.addEventListener('controllerchange', muatUlangSekali)

    let bersihkan = () => {}
    navigator.serviceWorker.register('/sw.js').then(reg => {
      // ada versi baru yang sudah siap tapi menunggu: aktifkan sekarang juga
      if (reg.waiting && navigator.serviceWorker.controller) reg.waiting.postMessage('skipWaiting')
      reg.addEventListener('updatefound', () => {
        const baru = reg.installing
        if (!baru) return
        baru.addEventListener('statechange', () => {
          if (baru.state === 'installed' && navigator.serviceWorker.controller) baru.postMessage('skipWaiting')
        })
      })
      const cek = () => reg.update().catch(() => {})
      const t = setInterval(cek, 5 * 60 * 1000) // tiap 5 menit selama dibuka
      const saatKembali = () => { if (document.visibilityState === 'visible') cek() }
      document.addEventListener('visibilitychange', saatKembali)
      window.addEventListener('focus', cek)
      bersihkan = () => { clearInterval(t); document.removeEventListener('visibilitychange', saatKembali); window.removeEventListener('focus', cek) }
    }).catch(() => {})

    return () => { navigator.serviceWorker.removeEventListener('controllerchange', muatUlangSekali); bersihkan() }
  }, [])
  return null
}

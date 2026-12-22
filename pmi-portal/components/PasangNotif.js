'use client'
// Kartu kecil: pasang aplikasi di HP dan aktifkan notifikasi
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'

const KUNCI = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
const keByte = s => Uint8Array.from(atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))

export default function PasangNotif() {
  const path = usePathname() || ''
  const [ajak, setAjak] = useState(null)
  const [bisaNotif, setBisaNotif] = useState(false)
  const [ios, setIos] = useState(false)
  const [tutup, setTutup] = useState(false)
  const [pesan, setPesan] = useState('')

  useEffect(() => {
    const tangkap = e => { e.preventDefault(); setAjak(e) }
    window.addEventListener('beforeinstallprompt', tangkap)
    navigator.serviceWorker?.register('/sw.js').catch(() => {})
    setIos(/iphone|ipad/i.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches)
    setBisaNotif(!!KUNCI && 'PushManager' in window && 'Notification' in window && Notification.permission === 'default')
    return () => window.removeEventListener('beforeinstallprompt', tangkap)
  }, [])

  // Langganan yang sudah diizinkan disimpan ulang untuk akun yang sedang login
  async function langganan() {
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keByte(KUNCI) })
    const r = await fetch('/api/notif', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sub) })
    if (!r.ok) throw new Error('gagal')
  }
  useEffect(() => {
    if (KUNCI && path !== '/login' && 'Notification' in window && Notification.permission === 'granted') langganan().catch(() => {})
  }, [path])

  async function aktifkan() {
    try {
      if (await Notification.requestPermission() === 'granted') await langganan()
      setBisaNotif(false)
    } catch { setPesan('Notifikasi belum bisa diaktifkan. Coba lagi nanti.') }
  }

  if (tutup || path === '/login' || path === '/pasang' || path.startsWith('/daftar') || !(ajak || bisaNotif || ios)) return null
  return (
    <div style={{ position: 'fixed', right: 12, bottom: 84, zIndex: 60, maxWidth: 280, background: '#fff', color: '#222', borderRadius: 14, padding: 12, boxShadow: '0 6px 24px rgba(0,0,0,.18)', display: 'grid', gap: 8, fontSize: 13 }}>
      {ajak && <button className="btn btn-primary" onClick={async () => { ajak.prompt(); await ajak.userChoice; setAjak(null) }}>Pasang di HP</button>}
      {ios && <span>iPhone: tekan tombol Bagikan, lalu “Tambahkan ke Layar Utama”.</span>}
      {bisaNotif && <button className="btn btn-primary" onClick={aktifkan}>Aktifkan notifikasi</button>}
      {pesan && <span>{pesan}</span>}
      <button className="btn btn-ghost" onClick={() => setTutup(true)}>Nanti saja</button>
    </div>
  )
}

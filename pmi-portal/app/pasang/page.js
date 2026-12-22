'use client'
// Halaman "Pasang di HP". Terbuka tanpa login.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import QRCode from 'qrcode'

const CARA = [
  ['android', 'HP Android (Chrome)', ['Buka portal ini di Chrome.', 'Sentuh titik tiga ⋮ di pojok kanan atas.', 'Pilih “Pasang aplikasi” atau “Tambahkan ke layar utama”, lalu Pasang.']],
  ['samsung', 'Samsung Internet', ['Sentuh ☰ di pojok kanan bawah.', 'Pilih “Tambahkan halaman ke”, lalu “Layar utama”.']],
  ['ios', 'iPhone (Safari)', ['Buka portal ini di Safari.', 'Sentuh tombol Bagikan.', 'Pilih “Tambah ke Layar Utama”, lalu Tambah.']],
]

export default function Pasang() {
  const [tawaran, setTawaran] = useState(null)
  const [hp, setHp] = useState('')
  const [alamat, setAlamat] = useState('')
  const [qr, setQr] = useState('')

  useEffect(() => {
    const ua = navigator.userAgent
    setHp(/iPhone|iPad/.test(ua) ? 'ios' : /SamsungBrowser/.test(ua) ? 'samsung' : /Android/.test(ua) ? 'android' : '')
    const a = window.location.origin + '/login'
    setAlamat(a)
    QRCode.toDataURL(a, { width: 240, margin: 1 }).then(setQr).catch(() => {})
    const h = e => { e.preventDefault(); setTawaran(e) }
    window.addEventListener('beforeinstallprompt', h)
    navigator.serviceWorker?.register('/sw.js').catch(() => {})
    return () => window.removeEventListener('beforeinstallprompt', h)
  }, [])

  const kartu = { background: '#fff', color: '#1B1715', border: '1px solid #ddd', borderRadius: 16, padding: '16px 20px', marginBottom: 14 }
  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: '24px 18px 60px', fontSize: 16, lineHeight: 1.5 }}>
      <Link href="/login">← Kembali</Link>
      <h1>Pasang di layar HP</h1>
      <p>Ikon PMI muncul di layar HP. Sekali sentuh, Portal Data Digital terbuka seperti aplikasi.</p>
      {tawaran && <button className="btn btn-primary" style={{ width: '100%', minHeight: 60, fontSize: 19, marginBottom: 14 }} onClick={async () => { tawaran.prompt(); await tawaran.userChoice; setTawaran(null) }}>Pasang sekarang</button>}
      {CARA.map(([id, judul, langkah]) => (
        <div key={id} style={{ ...kartu, ...(hp === id ? { border: '2px solid #C8102E' } : {}) }}>
          <h2 style={{ fontSize: 19, margin: 0 }}>{judul}</h2>
          <ol>{langkah.map(l => <li key={l}>{l}</li>)}</ol>
        </div>
      ))}
      <div style={{ ...kartu, textAlign: 'center' }}>
        <b>Bagikan ke orang lain</b>
        <div style={{ wordBreak: 'break-all', margin: '8px 0' }}>{alamat}</div>
        {qr && <img src={qr} alt="Kode QR portal" width={200} height={200} />}
        <div><a className="btn btn-primary" style={{ display: 'inline-block', textDecoration: 'none' }} href={`https://wa.me/?text=${encodeURIComponent('Portal Data Digital PMI Sumbar: ' + alamat)}`} target="_blank" rel="noreferrer">Kirim lewat WhatsApp</a></div>
      </div>
    </div>
  )
}

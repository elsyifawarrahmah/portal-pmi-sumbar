import './globals.css'
import PasangNotif from '@/components/PasangNotif'
import AutoUpdate from '@/components/AutoUpdate'
import { APP_VERSION } from '@/lib/versi'

export const viewport = { themeColor: '#8B1024' }

export const metadata = {
  manifest: `/manifest.json?${APP_VERSION}`,
  icons: { apple: `/apple-touch-icon.png?${APP_VERSION}` },
  title: 'Portal Data Digital — PMI Sumatera Barat',
  description: 'Sistem digital logistik, distribusi air bersih, dan donasi PMI Sumatera Barat',
}

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Archivo+Narrow:wght@600;700&family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet" />
      </head>
      <body>{children}<PasangNotif /><AutoUpdate /></body>
    </html>
  )
}

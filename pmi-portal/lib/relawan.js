// Konstanta pendaftaran relawan lewat QR
export const JENIS_RELAWAN = [
  ['pmr_mula', 'PMR Mula', 'SD / MI'],
  ['pmr_madya', 'PMR Madya', 'SMP / MTs'],
  ['pmr_wira', 'PMR Wira', 'SMA / SMK / MA'],
  ['ksr', 'KSR', 'Korps Sukarela (mahasiswa / umum)'],
  ['tsr', 'TSR', 'Tenaga Sukarela'],
  ['dds', 'DDS', 'Donor Darah Sukarela'],
]
export const labelJenis = k => (JENIS_RELAWAN.find(j => j[0] === k) || [k, k])[1]
export const STATUS_RELAWAN = {
  menunggu: { label: 'Menunggu verifikasi', warna: '#B7791F', bg: '#FDEFD5' },
  aktif: { label: 'Aktif', warna: '#2D6A4F', bg: '#E5F1E7' },
  ditolak: { label: 'Ditolak', warna: '#B3261E', bg: '#FAE8E6' },
  nonaktif: { label: 'Nonaktif', warna: '#6B5B5D', bg: '#EFE8E8' },
}
// Tautan pendaftaran selalu membawa kode QR (?k=...). Jenis dan sekolah ikut tersimpan di kode itu,
// sehingga kode bisa dimatikan, diberi masa berlaku, atau dibatasi kuotanya dari menu Pendaftaran QR.
export const urlDaftar = (origin, slug, kode) => `${origin}/daftar/${slug}${kode ? '?k=' + encodeURIComponent(kode) : ''}`
// Status sebuah kode QR berdasarkan isiannya (dipakai di daftar kode QR)
export const statusQr = q => {
  if (!q.aktif) return { label: 'Ditutup', warna: '#6B5B5D', bg: '#EFE8E8' }
  if (q.berlaku_sampai && q.berlaku_sampai < new Date().toISOString().slice(0, 10)) return { label: 'Kedaluwarsa', warna: '#B3261E', bg: '#FAE8E6' }
  if (q.kuota && Number(q.jumlah) >= q.kuota) return { label: 'Kuota penuh', warna: '#B7791F', bg: '#FDEFD5' }
  return { label: 'Aktif', warna: '#2D6A4F', bg: '#E5F1E7' }
}

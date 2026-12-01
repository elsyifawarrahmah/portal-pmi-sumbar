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
export const urlDaftar = (origin, slug, jenis, asal) => {
  const q = new URLSearchParams()
  if (jenis) q.set('jenis', jenis)
  if (asal && asal.trim()) q.set('asal', asal.trim())
  const s = q.toString()
  return `${origin}/daftar/${slug}${s ? '?' + s : ''}`
}

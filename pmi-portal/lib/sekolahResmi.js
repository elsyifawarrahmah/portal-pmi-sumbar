// Daftar pilihan resmi per daerah. Payakumbuh: dari formulir Laporan Pembinaan PMR 2026 (kiriman admin).
import { kunciSekolah } from '@/lib/cocokSekolah'
const RESMI = {
  payakumbuh: ['SMA N 1 Payakumbuh', 'SMA N 2 Payakumbuh', 'MAN 2 Payakumbuh', 'MAN 3 Payakumbuh', 'SMK N 1 Payakumbuh', 'SMK N 2 Payakumbuh', 'SMK N 3 Payakumbuh', 'SMA IBS Raudhatul Jannah', 'SMA IT Darussalam', 'SMA IT Madani', 'SMA N 3 Payakumbuh', 'SMP Madani Islamic School'],
}
// Daerah yang punya daftar resmi memakai daftar itu; sambungan ke titik peta dipakai bila namanya sama
export function daftarPilihan(namaPmi, dariPeta) {
  const kunci = Object.keys(RESMI).find(k => String(namaPmi || '').toLowerCase().includes(k))
  if (!kunci) return dariPeta
  return RESMI[kunci].map(nama => ({ id: dariPeta.find(x => kunciSekolah(x.nama) === kunciSekolah(nama))?.id || 'resmi:' + nama, nama }))
}

// Nama baku untuk judul kelompok bila ketikannya cocok dengan daftar resmi
export const namaBaku = ketikan => Object.values(RESMI).flat().find(n => kunciSekolah(n) === kunciSekolah(ketikan)) || ketikan

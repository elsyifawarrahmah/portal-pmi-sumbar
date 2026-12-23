// Gabungkan pendaftar ke titik sekolah: lewat sambungan (sekolah_id), atau nama asal yang sama persis
// setelah dirapikan, di PMI yang sama, dan hanya bila titik bernama itu cuma satu. Database tidak diubah.
export const kunciSekolah = s => String(s || '').toLowerCase().replace(/\b(pykh|pyk|pykb|payakumbuah)\b/g, 'payakumbuh').replace(/nege?ri/g, 'n').replace(/\bkota\b/g, '').replace(/\b(sma|smk|smp)[\s.]*(?=\d)/g, '$1n').replace(/[^a-z0-9]/g, '')
export function gabungSekolah(sekolah, anggota) {
  const perNama = new Map()
  for (const s of sekolah) {
    const k = s.organisasi_id + '|' + kunciSekolah(s.nama)
    perNama.set(k, perNama.has(k) ? null : s.id)
  }
  const isi = new Map(sekolah.map(s => [s.id, []]))
  for (const a of anggota) {
    const id = a.sekolah_id || perNama.get(a.organisasi_id + '|' + kunciSekolah(a.asal))
    if (id && isi.has(id)) isi.get(id).push(a)
  }
  return sekolah.map(s => {
    const d = isi.get(s.id), n = f => d.filter(f).length
    return { ...s, daftar: d, total: d.length, menunggu: n(a => a.status === 'menunggu'), aktif: n(a => a.status === 'aktif'), ...Object.fromEntries(['pmr', 'ksr', 'tsr', 'dds'].map(j => [j, n(a => String(a.jenis).startsWith(j))])) }
  })
}

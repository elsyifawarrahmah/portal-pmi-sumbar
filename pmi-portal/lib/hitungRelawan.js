// Rekap dari anggota: hanya status 'aktif' yang masuk jumlah relawan; 'menunggu' dihitung terpisah.
export const JENIS_HITUNG = ['ksr', 'tsr', 'dds', 'pmr_mula', 'pmr_madya', 'pmr_wira']
export function hitungRelawan(orgs, anggota) {
  const peta = new Map(orgs.map(o => [o.id, { id: o.id, pmi_organisasi: o, menunggu: 0, ...Object.fromEntries(JENIS_HITUNG.map(k => [k, 0])) }]))
  for (const a of anggota) {
    const r = peta.get(a.organisasi_id)
    if (!r) continue
    if (a.status === 'menunggu') r.menunggu++
    else if (a.status === 'aktif' && JENIS_HITUNG.includes(a.jenis)) r[a.jenis]++
  }
  return [...peta.values()].filter(r => r.pmi_organisasi.jenis !== 'provinsi' || r.menunggu || JENIS_HITUNG.some(k => r[k]))
}

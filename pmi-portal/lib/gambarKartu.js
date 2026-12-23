// Kartu Tanda Relawan, sisi depan dan belakang, mengikuti bentuk kartu yang dipakai sebagai patokan.
import QRCode from 'qrcode'

const MERAH = '#E20A17', W = 946, H = 1420
const muat = src => new Promise((ok, gagal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = gagal; i.src = src })
const KORPS = { ksr: ['KORPS SUKARELA', 'Korps Sukarela (KSR)'], tsr: ['TENAGA SUKARELA', 'Tenaga Sukarela (TSR)'], dds: ['DONOR DARAH SUKARELA', 'Donor Darah Sukarela (DDS)'] }
const korps = j => KORPS[j] || ['PALANG MERAH REMAJA', 'Palang Merah Remaja (PMR)']

function kanvas() {
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H)
  for (const [x, w, warna] of [[0, 378, MERAH], [378, 284, '#EB545E'], [662, 190, '#F4A6A2'], [852, 94, '#FCE7E9']]) { g.fillStyle = warna; g.fillRect(x, 0, w, 63) }
  return [c, g]
}
function logo(g, img, x, y, s) {
  g.drawImage(img, x, y, s, s * img.height / img.width)
  g.fillStyle = '#111'; g.textAlign = 'left'; g.font = `bold ${s * 0.29}px sans-serif`
  ;['Palang', 'Merah', 'Indonesia'].forEach((t, i) => g.fillText(t, x + s * 1.18, y + s * 0.26 + i * s * 0.37))
}
function bungkus(g, teks, x, y, lebar, tinggi) {
  let baris = ''
  for (const k of teks.split(' ')) {
    if (baris && g.measureText(baris + ' ' + k).width > lebar) { g.fillText(baris, x, y); y += tinggi; baris = k } else baris = baris ? baris + ' ' + k : k
  }
  g.fillText(baris, x, y); return y + tinggi
}

export async function gambarKartu(r, foto, ttd) {
  const emblem = await muat('/logo-pmi.png')
  const pmi = ('PMI ' + (r.pmi_organisasi?.nama || '').replace(/^PMI /i, '')).toUpperCase()
  const qr = await muat(await QRCode.toDataURL(`${pmi}\n${r.nama_lengkap}\nNI. ${r.nomor_anggota}`, { width: 300, margin: 0 }))

  const [depan, g] = kanvas()
  logo(g, emblem, 260, 146, 135)
  const grad = g.createLinearGradient(0, 703, 946, 1200); grad.addColorStop(0, '#5E0710'); grad.addColorStop(1, '#B00B17')
  g.fillStyle = grad; g.fillRect(0, 703, W, 480)
  g.fillStyle = MERAH; g.fillRect(257, 386, 432, 510)
  g.fillStyle = '#C8080F'; g.fillRect(269, 398, 408, 486)
  if (foto) { const i = await muat(foto), s = Math.max(408 / i.width, 486 / i.height), w = 408 / s, h = 486 / s; g.drawImage(i, (i.width - w) / 2, (i.height - h) / 2, w, h, 269, 398, 408, 486) }
  g.textAlign = 'center'; g.fillStyle = '#fff'
  g.font = 'bold 52px sans-serif'; g.fillText(r.nama_lengkap, W / 2, 1012, 880)
  g.font = '36px sans-serif'; g.fillText('NI. ' + r.nomor_anggota, W / 2, 1066, 880)
  g.drawImage(qr, 59, 1216, 158, 158)
  g.textAlign = 'left'; g.fillStyle = MERAH
  g.font = 'bold 44px sans-serif'; g.fillText(korps(r.jenis)[0], 246, 1264, 660)
  g.font = '33px sans-serif'; g.fillText(pmi, 246, 1315, 660); g.fillText('Unit ' + (r.asal || 'Markas ' + pmi), 246, 1360, 660)

  const [belakang, b] = kanvas()
  logo(b, emblem, 115, 147, 100)
  b.fillStyle = MERAH; b.fillRect(423, 144, 5, 108)
  b.font = 'bold 47px sans-serif'; b.fillText('KARTU TANDA', 444, 190); b.fillText('RELAWAN PMI', 444, 248)
  b.fillStyle = '#222'; b.font = '29px sans-serif'
  b.fillText('1.', 98, 388)
  let y = bungkus(b, `Pemegang kartu ini adalah Relawan Palang Merah Indonesia (PMI) dengan kedudukan sebagai anggota ${korps(r.jenis)[1]}`, 172, 388, 680, 36)
  b.fillText('2.', 98, y)
  bungkus(b, 'Pemegang kartu ini bekerja sesuai tugas pokok dan fungsinya berdasarkan Prinsip-Prinsip Dasar Gerakan Palang Merah dan Bulan Sabit Merah Internasional serta Undang-Undang No. 1 Tahun 2018 tentang Kepalangmerahan.', 172, y, 680, 36)
  b.fillText('Pengurus', 98, 726); b.font = 'bold 29px sans-serif'; b.fillText('PALANG MERAH INDONESIA', 98, 762); b.fillText(pmi.replace(/^PMI /, ''), 98, 798)
  b.font = '29px sans-serif'; b.fillText(ttd.jabatan || '', 98, 834, 750)
  b.font = 'bold 29px sans-serif'; b.fillText(ttd.nama || '(nama penanda tangan)', 98, 994, 750)
  b.strokeStyle = MERAH; b.lineWidth = 9; b.strokeRect(76, 1076, 794, 272)
  b.fillStyle = '#fff'; b.fillRect(165, 1055, 240, 45)
  b.fillStyle = MERAH; b.font = 'bold 37px sans-serif'; b.fillText('PERHATIAN', 182, 1084)
  b.font = '28px sans-serif'; b.fillText('1.', 108, 1134)
  y = bungkus(b, 'Kepada semua pihak harap memberikan bantuan dan kemudahan kepada pemegang kartu ini dalam melaksanakan tugas-tugas kepalangmerahannya.', 180, 1134, 650, 35)
  b.fillText('2.', 108, y); bungkus(b, 'Apabila menemukan kartu ini agar mengembalikan ke Markas PMI.', 180, y, 650, 35)

  return { depan: depan.toDataURL('image/png'), belakang: belakang.toDataURL('image/png') }
}

// Hari, tanggal, dan jam dalam WIB
export const waktuWib = t => t ? new Date(t).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' WIB' : '-'

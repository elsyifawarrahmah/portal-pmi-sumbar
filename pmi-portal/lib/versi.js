// Dinaikkan tiap kali tampilan/logo/ikon berubah, supaya:
// 1) HP yang sudah memasang aplikasi ikut memperbarui ikon tanpa pasang ulang
//    (Chrome Android memeriksa manifest secara berkala; URL ikon yang berubah
//    membuatnya tahu ada yang baru dan tidak memakai salinan lama dari cache).
// 2) Service worker tahu ini rilis baru sehingga versi lama di HP diganti otomatis.
export const APP_VERSION = 'v6'

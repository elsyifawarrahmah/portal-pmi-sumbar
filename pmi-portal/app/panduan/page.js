import Sidebar from '@/components/Sidebar'

const BAGIAN = [
  ['Memasang di HP', ['Buka menu “Pasang di HP”.', 'Android: buka di Chrome, tekan “Pasang sekarang”, atau ⋮ lalu “Tambahkan ke layar utama”.', 'iPhone: buka di Safari, tekan Bagikan, lalu “Tambah ke Layar Utama”.']],
  ['Masuk pertama kali', ['Isi email dan sandi sementara, lalu tekan “Masuk”.', 'Buka “Profil Saya”, lalu ganti sandi.']],
  ['Fungsi menu', ['Dashboard: ringkasan relawan.', 'Data Relawan: jumlah relawan aktif, dihitung otomatis dari anggota yang disetujui.', 'Anggota & Verifikasi: periksa, tambah, dan setujui relawan.', 'Peta Sekolah: data dan titik sekolah.', 'Pendaftaran QR: buat kode QR pendaftaran.', 'Operator: lihat dan tambah operator daerah sendiri.', 'Daftar Markas: isi Kepala Markas dan staf.']],
  ['Menerima pendaftar lewat QR', ['Buka “Pendaftaran QR” dan buat kode untuk PMI Anda.', 'Bagikan kodenya. Calon relawan mengisi formulir tanpa akun.', 'Buka “Anggota & Verifikasi”, periksa, lalu setujui atau tolak.', 'PMI Provinsi langsung dapat memantau datanya.']],
  ['Menambah dan mengunduh data', ['Tambah relawan: tekan “+ Tambah Manual” di “Anggota & Verifikasi”.', 'Unduh data: pilih saringan bila perlu, lalu tekan “Unduh Excel”.']],
  ['Aturan pendaftaran', ['Asal sekolah atau instansi wajib diisi.', 'Satu orang hanya bisa terdaftar sekali.', 'Data ganda lama muncul di “Per Sekolah”. Cek dulu, baru hapus yang dobel.']],
  ['Mengubah dan menyetujui', ['Buka “Daftar Nama”, pilih orangnya, lalu “Ubah data”.', 'Di “Per Sekolah”, buka kartu sekolah, cek nama-nama, lalu “Setujui”.']],
  ['Daftar Markas', ['Isi Kepala Markas dan staf, lalu “Tambah”.', 'Salah isi: klik namanya, lalu “Ubah”.']],
  ['Laporan Pembinaan PMR', ['Isi tanggal, sekolah, materi, jumlah peserta, dan foto bila ada.', 'Tekan “Kirim laporan”. Provinsi langsung dapat memantaunya.']],
  ['Kartu Anggota', ['Hanya untuk relawan yang sudah disetujui dan diberi nomor anggota oleh Provinsi.', 'Pilih nama, tambahkan pas foto, isi penanda tangan, lalu unduh sisi depan dan belakang.']],
  ['Pesan Provinsi & Daerah', ['Tulis pertanyaan atau laporkan data yang salah, lalu “Kirim”.', 'Angka kuning di menu berarti ada pesan yang belum dibalas.']],
  ['Berita BMKG', ['Berisi gempa dan peringatan cuaca dari BMKG.', 'Tekan “Muat ulang” untuk data terbaru.']],
  ['Keamanan', ['Jangan membagikan sandi. Setiap operator memakai akun sendiri.', 'Data relawan adalah data pribadi. Jangan sebarkan file Excel sembarangan.', 'Tekan “Keluar” jika memakai perangkat orang lain.']],
  ['Jika ada kendala', ['Tidak bisa masuk: periksa email dan huruf besar kecil pada sandi.', 'Pendaftar tidak muncul: muat ulang halaman.', 'Notifikasi HP belum aktif, jadi periksa pendaftar secara rutin.', 'Kendala lain: hubungi admin PMI Provinsi.']],
]

export default function Panduan() {
  return (
    <div className="app"><Sidebar /><div className="main">
      <div className="topbar"><div><h1>Panduan Operator</h1><p className="desc">Cara memakai portal untuk operator PMI kab/kota.</p></div></div>
      {BAGIAN.map(([judul, isi]) => (
        <div key={judul} className="panel" style={{ marginBottom: 14 }}>
          <div className="panel-head"><h3>{judul}</h3></div>
          <div className="panel-body"><ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7 }}>{isi.map(t => <li key={t}>{t}</li>)}</ul></div>
        </div>
      ))}
    </div></div>
  )
}

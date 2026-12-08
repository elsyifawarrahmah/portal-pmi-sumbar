# Portal Data Digital — PMI Sumatera Barat
Panduan ini ditulis untuk yang **tidak perlu paham coding**. Ikuti urut dari atas, ±15 menit.

---

## BAGIAN 1 — Bikin Database (Supabase), ±5 menit

1. Buka **https://supabase.com** → klik **Start your project** → daftar pakai email PMI (misalnya email kantor/IT).
2. Klik **New project**. Isi:
   - Name: `pmi-sumbar-data`
   - Password database: buat password kuat, **simpan di tempat aman**
   - Region: pilih **Southeast Asia (Singapore)** biar cepat
3. Tunggu ±2 menit sampai project selesai dibuat.
4. Di sidebar kiri, klik **SQL Editor** → **New query**.
5. Buka file **`supabase-schema.sql`** (satu paket dengan panduan ini), copy semua isinya, paste ke kotak query, lalu klik **Run**.
   → Ini otomatis membuat semua tabel (logistik, air, donasi) dan sistem keamanan datanya.
6. Di sidebar kiri, klik **Settings** (ikon gerigi) → **API**.
   - Catat/copy **Project URL**
   - Catat/copy **anon public key**
   (Dua hal ini dibutuhkan di Bagian 3)

---

## BAGIAN 2 — Upload kode ke GitHub, ±3 menit

1. Buka **https://github.com** → daftar/login (bisa pakai email yang sama).
2. Klik **New repository** → nama bebas, misal `portal-pmi-sumbar` → **Create repository**.
3. Di halaman repo kosong itu, klik **uploading an existing file**.
4. Drag & drop **semua isi folder proyek ini** (semua file & folder yang saya kirim) ke situ.
5. Klik **Commit changes**.

---

## BAGIAN 3 — Deploy ke Vercel (biar online), ±5 menit

1. Buka **https://vercel.com** → **Sign up** → pilih **Continue with GitHub** (pakai akun GitHub tadi).
2. Klik **Add New** → **Project** → pilih repo `portal-pmi-sumbar` tadi → **Import**.
3. Sebelum klik Deploy, buka bagian **Environment Variables**, tambahkan 2 baris:
   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | (Project URL dari Bagian 1) |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | (anon public key dari Bagian 1) |
4. Klik **Deploy**. Tunggu ±2 menit.
5. Selesai! Kamu akan dapat alamat seperti `portal-pmi-sumbar.vercel.app` — inilah alamat resmi yang bisa dibuka petugas kapan saja, dari HP atau laptop, tanpa perlu Claude.

---

## BAGIAN 4 — Aktifkan akunmu sebagai Admin, ±1 menit

Supaya ada 1 orang yang bisa hapus data (yang lain hanya bisa tambah/edit):

1. Buka situs kamu (`....vercel.app`) → klik **Daftar di sini** → daftar pakai email & nama kamu sendiri.
2. Balik ke **Supabase** → **SQL Editor** → **New query** → paste ini (ganti email dengan email kamu):
   ```sql
   update profiles set role = 'admin' where id = (select id from auth.users where email = 'email_kamu@contoh.com');
   ```
3. Klik **Run**. Sekarang akunmu jadi admin.

**Untuk petugas lain:** cukup suruh mereka buka situsnya dan klik **Daftar di sini** pakai email masing-masing — otomatis jadi Petugas (bisa input, tidak bisa hapus). Kalau nanti mau jadikan admin juga, ulangi langkah 2 dengan email mereka.

---

## Kalau ada yang error / bingung
Balik ke chat Claude ini, screenshot error-nya, dan tanya lagi — saya bantu troubleskan.

---

## BAGIAN 5 — Penguatan pendaftaran relawan (QR, wali, operator) — wajib berurutan

Lakukan **urutan ini**, jangan dibalik (kode baru butuh database baru):

1. **Supabase → SQL Editor → New query** → tempel isi `supabase-migrasi-relawan-penguatan.sql` → **Run**. Aman diulang.
2. Setelah sukses, **merge Pull Request** `relawan-penguatan` di GitHub (Vercel otomatis deploy).
3. Buka **Relawan → Pendaftaran QR** → buat kode QR baru per sekolah/instansi. **Kode QR lama (tautan tanpa `?k=`) tidak lagi berlaku**, jadi cetak ulang poster bila sudah terlanjur dibagikan.
4. Periksa pengaman tabel (opsional tapi disarankan):
   ```sql
   select * from public.pd_cek_pengaman() where not rls_aktif or not pengaman_operator;
   ```
   Hasil kosong = semua tabel aman dari operator. Tabel baru otomatis dipasangi pengaman; kalau pesan "Pengaman otomatis ... TIDAK terpasang" muncul saat menjalankan SQL, jalankan `select public.pd_pasang_pengaman_operator();` setiap menambah tabel.

Yang berubah:
- **Kode QR bisa ditutup, diberi masa berlaku, dan diberi kuota** (Relawan → Pendaftaran QR). QR yang ditutup/kedaluwarsa/penuh tidak bisa dipakai mendaftar.
- **Pendaftar di bawah 18 tahun** (dan semua pendaftar PMR) wajib mengisi tanggal lahir, nama + HP orang tua/wali (HP harus beda dari HP pendaftar), dan mencentang persetujuan orang tua/wali. Status persetujuan terlihat di detail pendaftar dan di Excel.
- **Operator kota/kabupaten dapat menambah operator untuk PMI-nya sendiri; operator Provinsi untuk PMI mana pun.** Mengubah peran akun tetap khusus admin. Tombol ini tetap butuh `SUPABASE_SERVICE_ROLE_KEY` di Vercel.
- **Daftar anggota dimuat per halaman (50 data)**, dengan pencarian dan filter di server, sehingga tetap cepat walau pendaftarnya ribuan. Unduh Excel mengambil semua data yang tersaring.

---

## BAGIAN 6 — Peta Sekolah (monitoring pendaftaran per sekolah)

1. **Supabase → SQL Editor** → tempel isi `supabase-migrasi-relawan-peta.sql` → **Run** (aman diulang; jalankan setelah `supabase-migrasi-relawan-penguatan.sql`).
2. Deploy kode terbaru (merge branch `peta-sekolah`).
3. Buka **Relawan → Peta Sekolah**:
   - Operator PMI kota/kabupaten (atau admin) menekan **+ Tandai Sekolah di Peta**, mencari nama sekolah atau mengklik lokasinya, lalu **Simpan titik**.
   - Bagian **Belum ada di peta** menampilkan nama sekolah yang sudah diisi pendaftar tetapi belum ditandai; tekan **Tandai** untuk melengkapinya. Pendaftar lama dengan nama sekolah yang sama persis otomatis terhubung.
4. Di **Relawan → Pendaftaran QR**, pilih **Sekolah dari Peta Sekolah** sebelum membuat kode. Pendaftar lewat kode itu otomatis tercatat di sekolah tersebut dan muncul di peta.
5. Klik titik sekolah di peta untuk melihat pendaftarnya, membuka daftar lengkap/verifikasi, atau membuat kode QR sekolah itu.

Hak akses: admin dan operator PMI kota/kabupaten menandai/memindahkan/menghapus titik sekolah PMI-nya sendiri. Operator Provinsi melihat semua sekolah tetapi tidak mengubahnya.
Catatan: peta dasar dan pencarian lokasi memakai OpenStreetMap (butuh internet).

---

## BAGIAN 7 — Operator PMI Provinsi = tampilan lengkap

Jalankan `supabase-migrasi-operator-prov.sql` di Supabase SQL Editor (setelah dua migrasi relawan sebelumnya), lalu deploy kode terbaru.

- **Operator PMI kab/kota**: tetap hanya Dashboard + Relawan.
- **Operator PMI Provinsi**: dashboard lengkap, semua menu, dan data (logistik, donasi, dst) seperti petugas; bisa melihat daftar akun. Tetap khusus admin: mengubah peran akun, mengubah data Relawan lama, dan menambah operator tingkat Provinsi. Operator Provinsi tidak menyetujui pendaftar PMI lain (hanya memantau).
- Admin tidak bisa mengubah peran akunnya sendiri dari halaman Operator maupun Data User (dikunci supaya tidak kehilangan akses admin).
- Memulihkan admin yang terlanjur berubah peran (jalankan di SQL Editor, ganti emailnya):
  ```sql
  update public.profiles set role = 'admin', organisasi_id = null
  where id = (select id from auth.users where email = 'EMAIL@contoh.com');
  ```

---

## BAGIAN 8 — Impor sekolah otomatis (Peta Sekolah)

1. **Supabase → SQL Editor** → tempel isi `supabase-migrasi-impor-sekolah.sql` → **Run** (aman diulang; setelah `supabase-migrasi-relawan-peta.sql`).
2. Buka **Relawan → Peta Sekolah**. Bila peta masih kosong, tekan **Impor sekolah otomatis** (admin memilih PMI; operator kota otomatis PMI-nya), lalu **Cari sekolah**.
3. Aplikasi mengambil daftar sekolah beserta koordinatnya di wilayah itu dari OpenStreetMap, mengelompokkannya (SMP/MTs, SMA/SMK/MA, perguruan tinggi, SD/MI, lainnya), lalu pilih jenis yang diimpor (SD/MI tidak dicentang bawaan) dan tekan **Impor N sekolah**.
4. Pendaftar lama dengan nama sekolah yang sama persis otomatis terhubung. Titik yang kurang tepat bisa dipindahkan atau dihapus satu per satu.

Catatan: data berasal dari kontributor OpenStreetMap sehingga bisa belum lengkap atau belum mutakhir; sekolah yang belum ada tetap bisa ditandai manual. Pencarian memakai layanan publik Nominatim/Overpass dan butuh internet; bila sibuk, coba lagi beberapa menit kemudian.

### Bila "Cari sekolah" gagal (server peta sibuk)
Pesan galat menyebut alasan tiap server (mis. "rate_limited" = terlalu banyak permintaan dari jaringan Anda, atau "Query timed out"). Sistem mencoba empat server publik sekaligus; bila semuanya sibuk, coba lagi beberapa menit kemudian atau pakai **Pilih berkas**:
- Siapkan berkas Excel/CSV dengan kolom `nama`, `alamat` (boleh kosong), `lat`, `lng` (tekan **Unduh contoh berkas** untuk formatnya). Koma desimal ("-0,9492") dan pemisah titik koma didukung.
- Daftar sekolah dan koordinatnya bisa disusun dari data Dapodik/Kemendikdasmen atau dicari lewat Google Maps (klik kanan lokasi untuk menyalin koordinat).

---

## BAGIAN 9 — Daftar sekolah di formulir pendaftaran (satu QR untuk semua sekolah)

1. **Supabase → SQL Editor** → tempel isi `supabase-migrasi-pilih-sekolah.sql` → **Run** (aman diulang; jalankan setelah migrasi peta dan impor sekolah). Urutan boleh sebelum atau sesudah deploy: bila SQL belum dijalankan, formulir tetap memakai kolom ketik biasa.
2. Di **Relawan → Pendaftaran QR**, buat kode QR **tanpa memilih sekolah dan tanpa mengisi nama sekolah** (kode umum). Satu poster ini bisa dipakai di semua sekolah PMI itu.
3. Siswa scan QR, lalu di formulir mengetik nama sekolahnya dan memilih dari daftar (mis. ketik "smkn 2"). Datanya otomatis terhubung ke titik sekolah itu dan muncul di **Peta Sekolah**. Bila sekolahnya tidak ada di daftar, ada tombol **Sekolah saya tidak ada di daftar** untuk mengetik sendiri.
4. Untuk kode khusus satu sekolah, pilih sekolahnya saat membuat kode; sekolah itu terkunci di formulir.

---

## BAGIAN 10 — Menghubungkan nama sekolah yang diketik pendaftar ke titik di peta

Bila pendaftar mengetik nama sekolah yang berbeda dengan nama titik di peta (mis. "PNP" vs "Padang State Polytechnic"), ia muncul di kartu **Belum ada di peta** dan belum dihitung pada titik sekolah.
1. Jalankan `supabase-migrasi-hubungkan-asal.sql` di Supabase SQL Editor (aman diulang).
2. Di **Relawan → Peta Sekolah**, klik sekolah yang benar (di peta atau daftar), lalu tekan **Hubungkan** pada baris nama tersebut. Semua pendaftar PMI itu dengan nama ketikan yang sama (huruf besar/kecil dan spasi diabaikan) ikut terhubung, dan nama sekolahnya disamakan dengan nama di peta.
3. Bila sekolahnya belum ada di peta, pakai **Tandai lokasi**.
4. Nama titik hasil impor bisa diubah (mis. ke bahasa Indonesia) lewat **Pindahkan / ubah titik**.
Supaya hal ini jarang terjadi, pakai kode QR umum: siswa memilih sekolah dari daftar di formulir, bukan mengetik.


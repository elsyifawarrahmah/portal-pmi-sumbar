# Backup dan Pemulihan Data — Portal Data PMI Sumbar

## Kenapa perlu
Paket **gratis** Supabase **tidak membuat backup otomatis** (backup harian 7 hari baru ada di paket Pro). Jadi kalau data terhapus atau proyek bermasalah, tanpa cadangan buatan sendiri data bisa hilang. Ada beberapa lapis pengaman di bawah ini; **pasang minimal 1 dan 1b**, dan 2 bila repo sudah privat.

| Lapis | Apa | Kapan | Siapa |
|---|---|---|---|
| 1 | Menu **Backup Data** di aplikasi (Excel + JSON) | Seminggu sekali | Admin, manual |
| 1b | **Backup otomatis di aplikasi** (Vercel Cron), bisa diunduh semua admin | Tiap hari 02:00 WIB | Otomatis |
| 2 | Backup database otomatis terenkripsi (GitHub Actions) | Tiap hari 02:00 WIB | Otomatis |
| 3 | (Opsional) Upgrade Supabase ke Pro | Backup harian bawaan + proyek tidak dijeda | Pengurus |

---

## Lapis 1 — Menu Backup Data (khusus admin)
1. Login sebagai admin, buka **Pengaturan > Backup Data**.
2. Klik **Buat & Unduh Backup Excel** (untuk dibaca) dan **Unduh Salinan Mentah (JSON)** (untuk memulihkan).
3. Simpan di Google Drive PMI Sumbar dengan **akses terbatas**. Jangan kirim lewat grup WhatsApp: berisi data pribadi termasuk anak di bawah 18 tahun.
4. Jadwalkan satu orang melakukannya tiap minggu. Halaman akan memberi peringatan bila backup terakhir di perangkat itu sudah lewat 7 hari.

Isi: semua tabel, termasuk relawan terdaftar lewat QR, kode QR, dan titik sekolah. Semua baris diambil (tidak terpotong 1.000 baris).
Belum termasuk: foto/berkas yang diunggah (hanya tautannya).

---

## Lapis 1b — Backup otomatis di aplikasi (semua admin bisa unduh)
Tiap hari server menyalin semua tabel menjadi `AAAA-MM-DD.xlsx` (untuk dibaca) dan `AAAA-MM-DD.json.gz` (untuk memulihkan), disimpan di penyimpanan Supabase yang **privat** (bucket `backup-harian`, dibuat otomatis). Disimpan 30 hari terakhir, yang lebih lama dihapus otomatis. Daftarnya muncul di **Pengaturan > Backup Data**, bagian **3. Backup otomatis harian**, dan **semua admin web** bisa mengunduhnya. Tidak perlu akun GitHub.

### Pasang (sekali)
1. Vercel > proyek > **Settings > Environment Variables**, tambahkan (centang *Production*):
   - `SUPABASE_SERVICE_ROLE_KEY` = kunci **service_role/secret** dari Supabase (Project Settings > API Keys). Rahasia, jangan dibagikan.
   - `CRON_SECRET` = teks acak **minimal 16 karakter** (buat sendiri, mis. 32 karakter dari pengelola kata sandi). Vercel memakainya untuk membuktikan bahwa jadwal berasal dari Vercel.
2. **Redeploy** (Deployments > titik tiga di deploy terbaru > Redeploy).
3. Login sebagai admin > **Pengaturan > Backup Data** > bagian 3 > **Buat backup sekarang**. Harus muncul "Backup selesai" dan berkas hari ini ada di daftar. Coba unduh dan buka Excel-nya.
4. Jadwal harian ada di `vercel.json` (02:00 WIB). Periksa di Vercel > **Settings > Cron Jobs** bahwa `/api/backup/harian` terdaftar. Di paket Hobby waktu jalan bisa meleset beberapa menit dalam jam yang sama.
5. **Pastikan bucket benar-benar privat.** Di Supabase SQL Editor jalankan:
   ```sql
   select policyname, roles, cmd, qual from pg_policies where schemaname = 'storage' and tablename = 'objects';
   ```
   Setiap kebijakan harus menyebut bucket tertentu (mis. `bucket_id = 'bukti-surat'`). Bila ada yang berlaku untuk semua bucket, perketat dulu karena bisa membuka backup.

### Bila ada masalah
- Halaman menampilkan peringatan merah bila backup terakhir **gagal** (beserta tabel penyebabnya), dan peringatan kuning bila sudah lebih dari 2 hari tidak ada backup baru.
- Backup yang gagal tidak disimpan dan **tidak menghapus** backup lama yang utuh.
- Batasan: backup ini tersimpan di proyek Supabase yang sama. Bila proyeknya sendiri bermasalah, ia ikut hilang, jadi tetap unduh salinan mingguan ke Google Drive (Lapis 1) atau pasang Lapis 2.
- Isi file JSON adalah data mentah. Memulihkannya ke database baru membutuhkan skrip impor (belum disertakan); minta dibuatkan bila diperlukan. Untuk pemulihan penuh lebih mudah memakai Lapis 2 atau backup Supabase Pro.

---

## Lapis 2 — Backup otomatis harian (GitHub Actions)
File: `pmi-portal/backup-database.yml` (salinannya harus ada di `.github/workflows/`, lihat langkah 0). Tiap hari ia mengambil skema + data dengan `supabase db dump`, mengenkripsi (AES-256), lalu menyimpannya sebagai **artifact** GitHub selama 90 hari.

### Syarat WAJIB: repo harus PRIVAT
Hasil backup berisi data pribadi. Di repo **publik**, artifact bisa diunduh siapa pun yang punya akun GitHub. Karena itu workflow **menolak berjalan** di repo publik.
Cara: GitHub > repo > **Settings > General > Danger Zone > Change repository visibility > Make private**. Vercel tetap bisa deploy dari repo privat milik akun pribadi.

### Pasang (sekali, ±10 menit)
0. **Taruh file workflow di tempatnya.** GitHub > repo > buka `pmi-portal/backup-database.yml` > salin seluruh isinya. Lalu **Add file > Create new file**, namai persis `.github/workflows/backup-database.yml` (ketik garis miring supaya folder terbentuk), tempel isinya, dan **Commit changes**. (Ini dilakukan lewat web GitHub karena token akses otomatis tidak boleh mengubah folder workflow.)
1. **Siapkan alamat database (Session pooler).** Supabase > **Connect** > tab **Session pooler** > salin URI `postgresql://postgres.xxxx:[YOUR-PASSWORD]@...pooler.supabase.com:5432/postgres`, lalu ganti `[YOUR-PASSWORD]` dengan kata sandi database proyek (Project Settings > Database > Reset database password bila lupa). Pakai *Session pooler*, bukan *Direct connection*: GitHub hanya IPv4 sedangkan koneksi langsung Supabase IPv6.
2. **Buat frasa sandi enkripsi** acak minimal 20 karakter (mis. dari pengelola kata sandi). **Simpan di tempat aman dan terpisah.** Bila hilang, semua backup tidak bisa dibuka.
3. GitHub > repo > **Settings > Secrets and variables > Actions > New repository secret**, tambahkan dua:
   - `SUPABASE_DB_URL` = URI dari langkah 1
   - `BACKUP_PASSPHRASE` = frasa dari langkah 2
4. Buka tab **Actions** > **Backup database harian (terenkripsi)** > **Run workflow**. Tunggu hijau (±1-3 menit).
5. Buka run tersebut > bagian **Artifacts** > unduh `backup-pmi-sumbar-AAAAMMDD` dan pastikan bisa dibuka (lihat "Memulihkan"). **Uji ini jangan dilewati.**

Bila gagal, GitHub mengirim email ke pemilik repo. Pesan yang mungkin: repo masih publik, secret belum diisi, atau dump terlalu kecil (dianggap gagal supaya tidak menyimpan backup kosong).

Catatan: artifact hanya disimpan 90 hari. Unduh satu per bulan ke Google Drive bila perlu arsip lebih lama.

---

## Memulihkan data
Dipakai bila data hilang/rusak atau pindah ke proyek Supabase baru.

1. Unduh artifact (zip) dari tab Actions, ekstrak sehingga ada `backup-pmi-sumbar-AAAAMMDD.tar.gz.gpg`.
2. Buka (butuh `gpg`; akan meminta frasa sandi):
   ```bash
   gpg -d backup-pmi-sumbar-AAAAMMDD.tar.gz.gpg > backup.tar.gz
   tar xzf backup.tar.gz     # menghasilkan folder hasil/ berisi schema.sql, data.sql, auth.sql
   ```
3. Buat proyek Supabase baru (atau kosongkan yang ada), ambil alamat database-nya, lalu:
   ```bash
   psql --single-transaction --variable ON_ERROR_STOP=1 \
     --file hasil/schema.sql \
     --command 'SET session_replication_role = replica' \
     --file hasil/data.sql \
     --dbname "ALAMAT_DATABASE_BARU"
   ```
4. Akun login ada di `hasil/auth.sql` (upaya terbaik). Bila gagal dimuat atau tidak ada, buat ulang akun lewat halaman login lalu atur perannya (lihat panduan operator).
5. Pasang ulang `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY` di Vercel ke proyek baru, lalu Redeploy.

Pemulihan dari file JSON lapis 1 membutuhkan skrip impor dan tidak otomatis; gunakan lapis 2 sebagai jalur pemulihan utama, dan file Excel/JSON sebagai cadangan yang bisa dibaca.

## Yang tidak ikut backup database
- **Foto dan berkas unggahan** di penyimpanan (storage). Cadangkan manual dari Supabase > Storage bila penting.
- Pengaturan proyek Supabase (kunci, penyedia login, template email). Catat di tempat aman.

## Keamanan backup
- Jangan pernah menaruh backup di repo (khususnya publik) atau mengirimnya lewat WhatsApp.
- Frasa sandi dan kata sandi database disimpan hanya di GitHub Secrets dan pengelola kata sandi, bukan di kode.

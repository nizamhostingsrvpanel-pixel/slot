# CART3R Gacha Demo

Demo web koleksi bergaya gacha dengan **16 tingkat koleksi**. Ini hanya hiburan:
- Tidak ada deposit uang asli atau penarikan uang.
- Poin hanya virtual, tidak dapat dibeli, dijual, ditukar, atau diuangkan.
- Tidak ada hadiah bernilai uang.
- Putaran menggunakan poin demo dan peluang ditampilkan secara terbuka.
- Akun wajib verifikasi email.

## 1. Persiapan VPS
Gunakan Node.js 20+, MySQL 8+, domain dengan HTTPS, dan akun SMTP. Buat database:
```bash
mysql -u root -p < database/schema.sql
```
Salin `.env.example` menjadi `.env`, lalu isi kredensial yang benar. Jangan unggah `.env` ke GitHub.

## 2. Jalankan
```bash
npm install
npm start
```
Buka `http://IP-VPS:3000` untuk uji lokal. Untuk produksi, pasang reverse proxy Nginx/Caddy dan HTTPS, lalu set `BASE_URL` ke domain HTTPS.

## 3. Bot Telegram
1. Buat bot lewat BotFather dan masukkan token ke `TELEGRAM_BOT_TOKEN`.
2. Masukkan ID Telegram pemilik ke `TELEGRAM_OWNER_IDS` (pisahkan beberapa ID dengan koma).
3. Restart aplikasi.
4. Buka bot dan jalankan `/setupadmin`.
5. Pemilik dapat menambah admin lain dengan `/addadmin ID_TELEGRAM`.

Perintah:
- `/id` menampilkan ID Telegram sendiri.
- `/setupadmin` mendaftarkan pemilik sebagai admin awal.
- `/users` melihat 20 akun terbaru.
- `/balance email` melihat poin virtual.
- `/addpoints ID_USER JUMLAH` menambah poin demo.
- `/admins` melihat admin.
- `/addadmin ID_TELEGRAM` menambah admin (khusus pemilik).
- `/removeadmin ID_TELEGRAM` menghapus admin tambahan (khusus pemilik).

ID pengguna untuk `/addpoints` adalah ID numerik akun dari tabel `users`, bukan ID Telegram. Untuk melihat ID akun, gunakan database: `SELECT id,username,email FROM users;`.

## 4. GitHub
Buat repositori kosong di GitHub, lalu dari folder proyek:
```bash
git init
git add .
git commit -m "Rilis awal CART3R Gacha Demo"
git branch -M main
git remote add origin https://github.com/USERNAME/NAMA-REPO.git
git push -u origin main
```
Pastikan `.env` tidak ikut terunggah. Setelah itu, clone repositori di VPS dan jalankan langkah instalasi.

## 5. Catatan produksi
Sesi pada contoh ini disimpan di memori proses; gunakan penyimpanan sesi persisten (mis. Redis) sebelum menjalankan beberapa worker. Tambahkan backup database, pemantauan log, pembatasan jaringan database, SMTP khusus, dan pengelolaan rahasia. Jalankan di balik HTTPS. Peluang disimpan di `src/server.js`; totalnya 100%.

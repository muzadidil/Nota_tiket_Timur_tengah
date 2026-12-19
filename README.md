# Nota Tiket Pesawat — tiket.zasha.online

Aplikasi web untuk agen tiket: menggabungkan penerbangan dari beberapa maskapai (dibeli lewat agen lain) menjadi **satu E-Ticket PDF A4** (format itinerary maskapai), atau langsung dicetak.
Tampilannya hitam-putih dengan huruf mesin ketik (Courier), tanpa kop usaha.

- **Semua data penerbangan dipilih dari daftar (dropdown)**: maskapai → nomor penerbangan → rute, jam, terminal, dan tipe pesawat terisi otomatis dari **data master**. Bagasi dan kelas juga dipilih dari daftar.
- **Nota tersimpan di database** dengan **nomor urut per hari** (`ALF-261129-01`, `ALF-261129-02`, …), bisa dicari dan diubah lagi lewat **Riwayat**.
- **Data master** (maskapai, bandara + terminal, nomor penerbangan) bisa ditambah/diubah lewat halaman **Master**.
- Fokus rute: berangkat dari **Surabaya (Juanda, SUB)** lewat Kuala Lumpur, Singapura, Hong Kong, Guangzhou/Shenzhen, Brunei, Doha, Dubai, Abu Dhabi, Sharjah, Muscat, Bahrain, Kuwait, Istanbul, Kairo, Amman, ke kota besar dan kecil di Arab Saudi serta negara Teluk lain.

## Isi folder

| File / folder | Fungsi |
|---|---|
| `index.html` | Form nota + pratinjau E-Ticket |
| `riwayat.html` | Daftar nota tersimpan: cari, buka untuk diubah, hapus |
| `master.html` | Kelola data master: penerbangan, maskapai, bandara |
| `master-seed.js` | Data master awal hasil riset; dipakai **sekali** untuk mengisi database saat masih kosong |
| `config.js` | Pengaturan tetap: awalan nomor nota, kelas, pilihan bagasi umum, sapaan |
| `layout-sederhana.js` | Posisi isian, label, dan garis E-Ticket (milimeter) |
| `assets/firebase.js` | Koneksi Firebase (login Google + Firestore) |
| `assets/gate.js` | Layar login dan pemuatan data master (dipakai ketiga halaman) |
| `assets/app.js`, `engine.js` | Logika form dan pembuat E-Ticket (SVG/PDF) |
| `assets/riwayat.js`, `master.js` | Logika halaman Riwayat dan Master |
| `fonts/` | Font Poppins untuk tampilan aplikasi (lisensi OFL, lihat `fonts/OFL.txt`) |
| `vendor/pdf-lib.min.js` | Pustaka pembuat PDF (lisensi MIT) |
| `CNAME` | Nama domain untuk GitHub Pages: `tiket.zasha.online` |

## Cara pakai

1. Buka **https://tiket.zasha.online** dan tekan **Masuk dengan Google** (hanya akun admin yang diizinkan).
2. Isi **Nota** (tanggal), **Pemesan** (nama, PNR utama), **Penerbangan** (maks. 4), dan **Penumpang** (maks. 8).
   - Penerbangan: pilih **Maskapai**, lalu **No. penerbangan**.
   - Satu nota = satu perjalanan, jadi penerbangan 2 dan seterusnya adalah **lanjutan (transit)**: **Dari** otomatis bandara tiba penerbangan sebelumnya, dan daftar maskapai serta nomor penerbangan hanya berisi penerbangan yang berangkat dari bandara itu. Contoh SUB → KUL → DOH → ELQ: setelah SUB–KUL dipilih, penerbangan 2 hanya menampilkan penerbangan dari KUL; setelah KUL–DOH, penerbangan 3 hanya dari DOH.
   - **Tambah penerbangan** bisa setelah nomor penerbangan terakhir dipilih; tanggalnya otomatis tanggal tiba penerbangan sebelumnya. Bila tujuan sebuah penerbangan diganti, penerbangan sesudahnya yang tidak lagi bersambung **ditandai** dan wajib dipilih ulang sebelum nota bisa disimpan. Pilihannya tidak dihapus, jadi kembali ke pilihan semula juga bisa. Yang bisa dihapus hanya penerbangan pertama atau terakhir, karena menghapus yang di tengah memutus rute.
   - Nomor penerbangan yang dicari belum ada? Tambahkan di **Master** (terbuka di tab baru), kembali ke tab form, lalu tekan **muat ulang daftar**; isian nota tidak hilang.
   - Nota lama yang rutenya memang tidak bersambung (mis. tiba di Jeddah, pulang dari Madinah) tetap bisa dibuka, diubah, dan diunduh apa adanya; formnya menampilkan catatan.
   - Isi **Tanggal terbang**, **Kelas**, **Bagasi**. Terminal sudah terisi bila diketahui; bisa diganti dari daftar.
   - **Kode booking maskapai** diisi bila tiap maskapai punya PNR sendiri (kosong = sama dengan PNR utama).
   - Penumpang: isi **No. tiket per maskapai** sesuai resi asli (13 digit; kode 3 angka maskapai otomatis). Yang kosong tidak dicetak.
3. Tekan **Simpan**, **Unduh PDF**, **Cetak**, atau **Bagikan**. Ketiga tombol terakhir otomatis menyimpan dulu, jadi setiap nota yang keluar pasti punya nomor dan tercatat.
4. Untuk mengubah nota lama: **Riwayat** → **Buka** → ubah → **Simpan** (nomor tetap).

Saat mencetak, pilih kertas **A4**, margin **Tidak ada/None**, skala **100%**, dan matikan **Header dan footer** bila pilihan itu muncul.

## Data master

Halaman **Master** punya tiga tab:

- **Penerbangan**: nomor, rute, jam lokal berangkat/tiba, tiba +hari (dihitung otomatis dari zona waktu), terminal, tipe pesawat. Penerbangan yang belum ada **ditambahkan di sini dulu**, lalu langsung bisa dipilih di form.
- **Maskapai**: kode IATA, nama, **kode tiket 3 angka** (awal nomor tiket, mis. Qatar Airways 157), kelompok, dan pilihan bagasi khusus (kosong = daftar umum dari `config.js`).
- **Bandara**: kode, kota, negara, nama bandara, daftar terminal, zona waktu.

Mengubah/menghapus data master **tidak mengubah nota lama**: setiap nota menyimpan salinan data penerbangannya sendiri.

Sumber data awal (`master-seed.js`, 29 Nov 2026):

- Jadwal dan tipe pesawat: halaman jadwal publik **Airpaz** per maskapai per rute (penerbangan codeshare tidak dimasukkan).
- Kode tiket 3 angka: **Wikidata** properti P5703 (*airline accounting code*). flyadeal tidak tercatat, jadi dikosongkan.
- Terminal: artikel **Wikipedia** masing-masing bandara (mis. Riyadh: Saudia T2 internasional/T4 domestik, flynas & flyadeal T1/T3, maskapai asing T5; Dubai: Emirates T3, flydubai T2; Kuala Lumpur: grup AirAsia T2; Kairo: EgyptAir T3; Abu Dhabi: Terminal A).

Jadwal maskapai berubah per musim. Bila jam atau tipe pesawat di resi asli berbeda, ubah penerbangan itu di **Master**.

## Database (Firebase)

- Project Firebase `nota-tiket-timur-tengah`, paket gratis Spark. Firestore lokasi `asia-southeast2` (Jakarta).
- Login: Google. Akses baca/tulis dibatasi **Rules** Firestore ke email admin (diatur di Firebase Console → Firestore → Rules).
- Koleksi: `master/maskapai`, `master/bandara`, `master/penerbangan` (masing-masing satu dokumen `{ daftar: [...] }`) dan `nota/{nomor}`.
- `apiKey` di `assets/firebase.js` memang boleh terlihat publik; yang melindungi data adalah Rules.
- Untuk menambah admin: tambahkan email ke daftar di Rules (`request.auth.token.email in [...]`) lalu **Publish**.

## Mengatur posisi isian

1. Di laptop, tekan **Atur posisi**, lalu geser kotak-kotak isian di pratinjau. Isian yang tidak dipakai bisa disembunyikan lewat centang di daftar isian.
2. Tekan **Unduh layout-sederhana.js**, lalu upload file itu ke GitHub menggantikan file yang lama.

E-Ticket tidak memakai gambar master: semua label dan garisnya ada di `layout-sederhana.js`, dan hurufnya memakai Courier bawaan setiap pembaca PDF (tanpa file font).

## Pasang di GitHub Pages

1. Buat repositori baru di GitHub (misalnya `nota-tiket`), jenis **Public**.
2. **Add file → Upload files**, seret **seluruh isi** folder ini (termasuk folder `assets`, `fonts`, dan `vendor`), lalu **Commit changes**.
3. Buka **Settings → Pages**. Di *Build and deployment*, pilih **Deploy from a branch**, branch **main**, folder **/ (root)**, lalu **Save**.
4. Di kolom **Custom domain**, isi `tiket.zasha.online` → **Save**. Lakukan langkah ini **sebelum** mengatur DNS di Hostinger, sesuai saran GitHub untuk mencegah subdomain diambil alih pihak lain.

## Hubungkan subdomain di Hostinger

1. Masuk **hPanel → Domain → zasha.online → DNS / Nameserver** (DNS Zone Editor).
2. Tambah record baru:

   | Type | Name | Target (Diarahkan ke) | TTL |
   |---|---|---|---|
   | CNAME | `tiket` | `NAMA-AKUN-GITHUB.github.io` | default (14400) |

   Ganti `NAMA-AKUN-GITHUB` dengan nama akun GitHub Anda. Jangan tambahkan nama repositori.
   Bila sudah ada record lain bernama `tiket` (misalnya A record dari menu Subdomain hosting), hapus dulu.
3. Tunggu propagasi DNS (bisa sampai 24 jam, biasanya lebih cepat).
4. Kembali ke **Settings → Pages** di GitHub, tunggu centang hijau pada pemeriksaan DNS, lalu aktifkan **Enforce HTTPS** (bisa butuh waktu hingga 24 jam sampai pilihan ini tersedia).
5. Disarankan: verifikasi domain `zasha.online` di **Settings akun GitHub → Pages → Add a domain** (menambahkan satu TXT record di Hostinger).

## Mencoba di komputer sendiri

Membuka `index.html` langsung dari folder tidak akan berjalan (browser memblokir pemuatan font).
Jalankan server lokal di folder ini, misalnya:

```
python -m http.server 8000
```

lalu buka `http://localhost:8000`. Bisa juga memakai ekstensi *Live Server* di VS Code. Login Google di `localhost` diizinkan Firebase secara bawaan.

## Catatan

- Halaman situs bersifat publik, tetapi data nota dan master hanya bisa dibaca/diubah setelah login dengan akun admin. Halaman diberi tanda agar tidak diindeks mesin pencari.
- Alamat, telepon, dan rekening di `config.js` masih contoh. Ganti dengan data usaha yang sebenarnya sebelum dipakai.
- Teks pada nota memakai huruf Latin (bahasa Indonesia aman). Karakter di luar itu, misalnya aksara non-Latin, akan diganti tanda tanya.

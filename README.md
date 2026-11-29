# Nota Tiket Pesawat — tiket.zasha.online

Aplikasi web untuk membuat **tiket pesawat format E-Ticket** (itinerary maskapai) dalam bentuk **PDF A4**, atau langsung dicetak ke printer.
Tampilannya hitam-putih dengan huruf mesin ketik (Courier), tanpa kop usaha, hemat tinta untuk dicetak di kertas biasa.
Blok penerbangan dan baris tiket yang tidak terpakai otomatis dirapatkan.
Tanpa database dan tanpa server: semua berjalan di browser, cocok untuk GitHub Pages.

## Isi folder

| File / folder | Fungsi |
|---|---|
| `index.html` | Halaman aplikasi |
| `config.js` | **Data master**: daftar maskapai, bandara, kelas, bagasi, metode bayar, pengaturan nota |
| `layout-sederhana.js` | Posisi isian, label, dan garis E-Ticket (milimeter) |
| `assets/` | Tampilan dan logika aplikasi |
| `fonts/` | Font Poppins untuk tampilan aplikasi (lisensi OFL, lihat `fonts/OFL.txt`) |
| `vendor/pdf-lib.min.js` | Pustaka pembuat PDF (lisensi MIT) |
| `CNAME` | Nama domain untuk GitHub Pages: `tiket.zasha.online` |

## Cara pakai

1. Buka **https://tiket.zasha.online**.
2. Isi **Nota**, **Pemesan**, **Penerbangan** (maks. 4 baris), dan **Penumpang** (maks. 8 orang).
   Nomor nota dibuat otomatis (`ALF-TTBBHH-JJMM`) dan bisa diubah.
   Pratinjau di kanan berubah langsung (di HP, tekan **Pratinjau**).
3. Tekan **Unduh PDF**, atau **Cetak** untuk langsung ke printer. Di HP yang mendukung, tombol **Bagikan** bisa langsung mengirim PDF ke WhatsApp.

Saat mencetak, pilih kertas **A4**, margin **Tidak ada/None**, skala **100%**, dan matikan **Header dan footer** bila pilihan itu muncul.

Isian form tidak disimpan di mana pun; menutup atau memuat ulang halaman akan mengosongkan form.

## Mengubah data master dan dropdown

Semua ada di `config.js`. Di GitHub: buka file → ikon pensil (**Edit**) → ubah teks di antara tanda kutip → **Commit changes**.
Situs akan diperbarui dalam 1–2 menit (tekan Ctrl+F5 bila masih tampil versi lama).

- **Maskapai / bandara**: tambahkan baris baru dengan format yang sama. Bandara ditulis di tiket seperti `KOTA, NEGARA (NAMA BANDARA), TERMINAL 2`, jadi isi `kota`, `negara` (kode 2 huruf, misalnya SA), dan `nama`. Terminal diisi per penerbangan di form. Di form juga tersedia pilihan **Lainnya (ketik sendiri)**.
- **Nama usaha** (`profil.nama`) tampil di judul aplikasi. Bagian `profil` lainnya, `rekening`, dan `syarat` tidak dicetak di E-Ticket.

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

lalu buka `http://localhost:8000`. Bisa juga memakai ekstensi *Live Server* di VS Code.

## Catatan

- Situs GitHub Pages bersifat publik: siapa pun yang mengetahui alamatnya bisa membuka aplikasi ini. Halaman sudah diberi tanda agar tidak diindeks mesin pencari, tetapi jangan sebarkan alamatnya ke luar tim.
- Alamat, telepon, dan rekening di `config.js` masih contoh. Ganti dengan data usaha yang sebenarnya sebelum dipakai.
- Teks pada nota memakai huruf Latin (bahasa Indonesia aman). Karakter di luar itu, misalnya aksara non-Latin, akan diganti tanda tanya.

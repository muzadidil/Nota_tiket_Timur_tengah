/* ==========================================================================
   KONFIGURASI NOTA TIKET PESAWAT
   --------------------------------------------------------------------------
   Pengaturan tetap aplikasi. Data maskapai, bandara, dan penerbangan ada di
   database dan diubah lewat halaman Master; posisi isian E-Ticket ada di
   layout-sederhana.js.
   ========================================================================== */

window.NOTA_CONFIG = {

  /* ---- Identitas usaha (tampil di kop nota) ------------------------------ */
  profil: {
    nama: "ALFARISY",
    tagline: "Tiket pesawat domestik & internasional",
    alamat: "Jl. Alamat Usaha No. 00, Kota",
    telepon: "0812-0000-0000",          // tampil sebagai "Telp/WA ..."
    email: "",                          // kosongkan bila tidak dipakai
    website: "tiket.zasha.online",
    logo: "",                           // contoh: "assets/logo.png" (PNG/JPG). Kosong = monogram otomatis
    kota: "",                           // untuk baris tanda tangan, contoh: "Jakarta"
    penandatangan: "",                  // nama di bawah tanda tangan (boleh kosong untuk ditulis tangan)
    jabatan: "Admin Reservasi"
  },

  /* ---- Pengaturan nota --------------------------------------------------- */
  nota: {
    prefix: "ALF",                      // nomor otomatis urut per hari: ALF-YYMMDD-01, -02, ...
    kantorReservasi: "SURABAYA RES N TKTG", // tetap, tercetak di bawah header maskapai
    maksPenerbangan: 4,                 // sesuai jumlah baris di desain master
    maksPenumpang: 8,
    namaFile: "Nota Tiket"              // awal nama file PDF yang diunduh
  },

  /* ---- Rekening pembayaran (tampil di bagian "Pembayaran ke") ------------ */
  rekening: [
    { bank: "BCA",     nomor: "000-000-0000",      atasNama: "Nama Pemilik Rekening" },
    { bank: "Mandiri", nomor: "000-00-0000000-0",  atasNama: "Nama Pemilik Rekening" }
  ],

  /* ---- Syarat & ketentuan ------------------------------------------------ */
  syarat: [
    "Harga sudah termasuk pajak bandara dan biaya yang ditetapkan maskapai.",
    "Perubahan jadwal, nama, atau pembatalan mengikuti aturan maskapai dan dapat dikenai biaya.",
    "Pastikan nama penumpang sama dengan KTP/paspor.",
    "Disarankan tiba di bandara 2 jam sebelum keberangkatan domestik dan 3 jam untuk internasional.",
    "Simpan nota ini sebagai bukti transaksi."
  ],

  /* ---- Maskapai, bandara, dan nomor penerbangan ------------------------- */
  /* Tidak lagi di file ini: tersimpan di database (Firestore) dan diubah lewat */
  /* halaman Master (master.html). Isi awalnya dari master-seed.js.             */

  /* ---- Dropdown lainnya -------------------------------------------------- */
  kelas: ["Ekonomi", "Premium Ekonomi", "Bisnis", "First"],
  // pilihan bagasi umum; tiap maskapai bisa punya daftar sendiri di halaman Master
  bagasi: ["Tanpa bagasi", "Kabin 7 kg", "15 kg", "20 kg", "23 kg", "25 kg", "30 kg", "35 kg", "40 kg", "1 x 23 kg", "2 x 23 kg", "1 PC", "2 PC"],
  sapaan: ["Tn.", "Ny.", "Nn.", "An.", "Bayi"],
  tipePenumpang: ["Dewasa", "Anak", "Bayi"],

  /* ---- Desain nota -------------------------------------------------------- */
  /* Hanya satu desain: E-Ticket hitam-putih (pilihan desain tidak tampil).     */
  /* master.file   : PDF atau PNG/JPG ukuran A4; null = kertas putih polos      */
  /* master.preview: gambar PNG/JPG untuk pratinjau di layar (wajib bila PDF)   */
  /* font          : file .ttf, atau standar: "Courier" (huruf mesin ketik)     */
  kertasMm: [210, 297],
  desainAwal: "sederhana",
  desain: [
    {
      id: "sederhana",
      nama: "E-Ticket",
      keterangan: "Format tiket maskapai, tanpa kop",
      master: null,
      font: { standar: "Courier", standarTebal: "Courier-Bold" },
      layout: "NOTA_LAYOUT_SEDERHANA",
      fileLayout: "layout-sederhana.js"
    }
  ]
};

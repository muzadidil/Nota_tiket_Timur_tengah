/* ==========================================================================
   Nota Tiket — data master TAMBAHAN (ditulis di kode)
   --------------------------------------------------------------------------
   Saat login, setiap baris di sini dimasukkan SEKALI ke database Firebase.
   Yang sudah pernah dimasukkan dicatat (tambahanDipakai), jadi baris yang
   kemudian dihapus/diubah di halaman Master tidak akan muncul lagi.
   Cara menambah: tulis baris baru di bawah, lalu naikkan ?v= di gate.js.
   ========================================================================== */
window.NOTA_MASTER_TAMBAHAN = {
  bandara: [
    { kode: "ELQ", kota: "Gassim", negara: "SA", nama: "Prince Naif Bin Abdulaziz Intl", tz: 3, terminal: [], grup: "Arab Saudi" }
  ],
  penerbangan: [
    { id: "QR1194|DOH|ELQ|0905", maskapai: "QR", nomor: "QR 1194", dari: "DOH", ke: "ELQ", berangkat: "09:05", tiba: "10:50", plusHari: 0,
      pesawat: "", terminalDari: "", terminalKe: "", sumber: "FlyTeam (jadwal 29 Des 2026)", dicek: "2026-12-19" }
  ]
};

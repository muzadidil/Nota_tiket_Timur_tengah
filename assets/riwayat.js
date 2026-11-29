/* ==========================================================================
   Nota Tiket — halaman Riwayat: daftar nota tersimpan, cari, buka, hapus.
   ========================================================================== */
(function () {
  "use strict";

  var $ = function (s) { return document.querySelector(s); };
  var esc = window.NotaGate.esc;
  var DB, rows = [], bandara = {};

  var toastTimer;
  function toast(msg, bad) {
    var t = $("#toast");
    t.textContent = msg;
    t.classList.toggle("bad", !!bad);
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, bad ? 5200 : 3200);
  }
  function tglPendek(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    if (!m) return "";
    var b = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"][Number(m[2]) - 1];
    return Number(m[3]) + " " + b + " " + m[1];
  }
  function waktu(ts) {
    if (!ts || !ts.toDate) return "";
    var d = ts.toDate();
    return d.toLocaleDateString("id-ID", { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  }
  function teksCari(r) {
    var rk = r.ringkas || {};
    return [r.id, r.pnr, r.pemesan && r.pemesan.nama, rk.rute, (rk.maskapai || []).join(" "), (rk.penumpang || []).join(" "),
      (r.penerbangan || []).map(function (f) { return f.nomor + " " + (f.pnr || ""); }).join(" ")].join(" ").toUpperCase();
  }
  function rute(r) {
    var kode = String((r.ringkas && r.ringkas.rute) || "").split("-").filter(Boolean);
    if (!kode.length) return '<span class="sub">Rute belum diisi</span>';
    return esc(kode.join(" → ")) + '<span class="sub">' + esc(kode.length > 1 ? (bandara[kode[0]] || kode[0]) + " – " + (bandara[kode[kode.length - 1]] || kode[kode.length - 1]) : "") + "</span>";
  }

  function render() {
    var q = $("#cari").value.trim().toUpperCase();
    var list = rows.filter(function (r) { return !q || teksCari(r).indexOf(q) >= 0; });
    $("#count").textContent = list.length + " nota" + (q ? " cocok dengan “" + $("#cari").value.trim() + "”" : "");
    if (!list.length) {
      $("#list").innerHTML = '<div class="empty">' + (rows.length ? "Tidak ada nota yang cocok." : "Belum ada nota tersimpan. Nota tersimpan otomatis saat Anda menekan Simpan, Unduh PDF, Cetak, atau Bagikan.") + "</div>";
      return;
    }
    $("#list").innerHTML = '<table class="tbl"><thead><tr><th>Nomor</th><th>Penumpang</th><th>Rute</th><th class="hide-sm">Maskapai</th><th class="hide-sm">Berangkat</th><th class="hide-sm">Diubah</th><th></th></tr></thead><tbody>' +
      list.map(function (r) {
        var rk = r.ringkas || {}, pax = rk.penumpang || [];
        return "<tr><td class=\"mono strong\">" + esc(r.id) + '<span class="sub">' + esc(tglPendek(r.tanggal)) + "</span>" +
          (r.salinanDari ? '<span class="sub">salinan ' + esc(r.salinanDari) + "</span>" : "") + "</td>" +
          "<td>" + esc(pax[0] || (r.pemesan && r.pemesan.nama) || "-") + (pax.length > 1 ? '<span class="sub">+' + (pax.length - 1) + " penumpang</span>" : "") +
          (r.pnr ? '<span class="sub">PNR ' + esc(r.pnr) + "</span>" : "") + "</td>" +
          "<td class=\"mono\">" + rute(r) + "</td>" +
          '<td class="hide-sm">' + (rk.maskapai || []).map(function (k) { return '<span class="chip">' + esc(k) + "</span>"; }).join("") + "</td>" +
          '<td class="hide-sm mono">' + esc(tglPendek(rk.berangkat)) + "</td>" +
          '<td class="hide-sm mono">' + esc(waktu(r.diubah)) + '<span class="sub">' + esc(r.diubahOleh ? String(r.diubahOleh).split("@")[0] : "") + "</span></td>" +
          '<td class="act"><a class="btn btn-line" href="index.html?nota=' + encodeURIComponent(r.id) + '">Buka</a> ' +
          '<a class="btn btn-line" href="index.html?salin=' + encodeURIComponent(r.id) + '" title="Buat nota baru dengan penerbangan yang sama">Salin</a> ' +
          '<button type="button" class="btn btn-ghost btn-danger" data-hapus="' + esc(r.id) + '">Hapus</button></td></tr>';
      }).join("") + "</tbody></table>";
  }

  function load(opt) {
    $("#count").textContent = "Memuat…";
    return DB.listNota(opt).then(function (r) {
      rows = r.sort(function (a, b) {
        return String(b.id).localeCompare(String(a.id));
      });
      $("#info").textContent = opt && opt.tanggal ? "Semua nota bertanggal " + tglPendek(opt.tanggal) + "." : "Menampilkan " + rows.length + " nota yang terakhir diubah (maks. 100). Pilih tanggal untuk melihat nota hari tertentu.";
      render();
    }).catch(function (e) {
      console.error(e);
      $("#count").textContent = "";
      $("#list").innerHTML = '<div class="empty">Daftar nota gagal dimuat. ' + esc(DB.pesanGalat(e)) + "</div>";
    });
  }

  window.NotaGate.start(function (ctx) {
    DB = ctx.db;
    (ctx.master.bandara || []).forEach(function (b) { bandara[b.kode] = b.kota; });
    $("#cari").addEventListener("input", render);
    $("#tgl").addEventListener("change", function () { load(this.value ? { tanggal: this.value } : {}); });
    $("#btnSemua").addEventListener("click", function () { $("#tgl").value = ""; load({}); });
    $("#btnKeluar").addEventListener("click", function () { DB.logout().then(function () { location.reload(); }); });
    $("#list").addEventListener("click", function (e) {
      var b = e.target.closest("[data-hapus]");
      if (!b) return;
      var id = b.getAttribute("data-hapus");
      if (!window.confirm("Hapus nota " + id + "? Nota yang dihapus tidak bisa dikembalikan.")) return;
      b.disabled = true;
      DB.deleteNota(id).then(function () {
        rows = rows.filter(function (r) { return r.id !== id; });
        render();
        toast("Nota " + id + " dihapus.");
      }, function (err) { b.disabled = false; toast("Gagal menghapus. " + DB.pesanGalat(err), true); });
    });
    load({});
  });
})();

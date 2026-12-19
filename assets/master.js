/* ==========================================================================
   Nota Tiket — halaman Master: kelola penerbangan, maskapai, bandara.
   Setiap bagian disimpan utuh sebagai satu dokumen Firestore (master/<bagian>).
   ========================================================================== */
(function () {
  "use strict";

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = window.NotaGate.esc;
  var CFG = window.NOTA_CONFIG || {};
  var DB, M = { maskapai: [], bandara: [], penerbangan: [] }, tab = "penerbangan", editIdx = -1;
  var MAKS_TAMPIL = 300;

  var toastTimer;
  function toast(msg, bad) {
    var t = $("#toast");
    t.textContent = msg;
    t.classList.toggle("bad", !!bad);
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, bad ? 5200 : 3200);
  }
  function str(v) { return v == null ? "" : String(v).trim(); }
  function byKode(list) { var o = {}; list.forEach(function (x) { o[x.kode] = x; }); return o; }
  /** nama lain bandara agar mudah dicari (mis. ELQ tercatat "Gassim") */
  var ALIAS_BANDARA = { ELQ: "Al Qassim / Qasim / Buraidah" };
  function labelBandara(b) {
    return b.kode + " – " + b.kota + (ALIAS_BANDARA[b.kode] ? " / " + ALIAS_BANDARA[b.kode] : "") +
      (b.negara ? ", " + b.negara : "") + (b.nama ? " (" + b.nama + ")" : "");
  }
  /** teks ketikan -> kode bandara: kode 3 huruf di depan, atau satu-satunya bandara yang cocok */
  function cariKodeBandara(teks) {
    var t = str(teks).toUpperCase(), B = byKode(M.bandara);
    if (!t) return "";
    var m = /^([A-Z]{3})(?![A-Z])/.exec(t);
    if (m && B[m[1]]) return m[1];
    var cocok = M.bandara.filter(function (b) { return labelBandara(b).toUpperCase().indexOf(t) >= 0; });
    return cocok.length === 1 ? cocok[0].kode : "";
  }
  function terminalLabel(t) { return /^(\d+[a-z]?|[a-z])$/i.test(t) ? "T" + t : t; }

  /* ------------------------------------------------------------ zona waktu */
  function zona(kode) { var b = byKode(M.bandara)[kode]; return b && b.tz !== "" && b.tz != null ? Number(b.tz) : null; }
  /** +hari tiba otomatis dari jam lokal & zona waktu (anggap lama terbang 30 menit – 20 jam) */
  function tebakPlusHari(dari, ke, jb, jt) {
    var a = zona(dari), b = zona(ke);
    if (a == null || b == null || !/^\d\d:\d\d$/.test(jb) || !/^\d\d:\d\d$/.test(jt)) return null;
    var mB = Number(jb.slice(0, 2)) * 60 + Number(jb.slice(3)) - a * 60;
    var mT = Number(jt.slice(0, 2)) * 60 + Number(jt.slice(3)) - b * 60;
    for (var d = 0; d <= 2; d++) {
      var lama = mT + d * 1440 - mB;
      if (lama >= 30 && lama <= 1200) return d;
    }
    return null;
  }

  /* ------------------------------------------------------------- definisi */
  var DEF = {
    penerbangan: {
      judul: "penerbangan",
      cocok: function (f, q) { return (f.nomor + " " + f.dari + " " + f.ke + " " + (f.pesawat || "")).toUpperCase().indexOf(q) >= 0; },
      urut: function (a, b) { return a.maskapai.localeCompare(b.maskapai) || (a.dari + a.ke).localeCompare(b.dari + b.ke) || String(a.berangkat).localeCompare(String(b.berangkat)); },
      kepala: "<th>Nomor</th><th>Rute</th><th>Jam</th><th class=\"hide-sm\">Terminal</th><th class=\"hide-sm\">Pesawat</th><th></th>",
      baris: function (f) {
        var B = byKode(M.bandara);
        return '<td class="mono strong">' + esc(f.nomor) + (f.operasi ? '<span class="sub">dioperasikan ' + esc(f.operasi) + "</span>" : "") + "</td>" +
          '<td class="mono">' + esc(f.dari) + " → " + esc(f.ke) + '<span class="sub">' + esc((B[f.dari] || {}).kota || "") + " – " + esc((B[f.ke] || {}).kota || "") + "</span></td>" +
          '<td class="mono">' + esc(f.berangkat || "--:--") + " → " + esc(f.tiba || "--:--") + (Number(f.plusHari) ? " (+" + Number(f.plusHari) + ")" : "") + "</td>" +
          '<td class="hide-sm mono">' + (f.terminalDari || f.terminalKe ? esc((f.terminalDari ? terminalLabel(f.terminalDari) : "–") + " / " + (f.terminalKe ? terminalLabel(f.terminalKe) : "–")) : "") + "</td>" +
          '<td class="hide-sm">' + esc(f.pesawat || "") + "</td>";
      },
      baru: function () {
        var k = $("#filterMaskapai").value;
        return { maskapai: k || "", nomor: k ? k + " " : "", dari: "", ke: "", berangkat: "", tiba: "", plusHari: 0, pesawat: "", terminalDari: "", terminalKe: "", sumber: "manual" };
      },
      form: function (f) {
        var B = byKode(M.bandara);
        var optM = M.maskapai.slice().sort(function (a, b) { return a.nama.localeCompare(b.nama); })
          .map(function (m) { return '<option value="' + esc(m.kode) + '">' + esc(m.nama + " (" + m.kode + ")") + "</option>"; }).join("");
        var optB = M.bandara.slice().sort(function (a, b) { return a.kode.localeCompare(b.kode); })
          .map(function (b) { return '<option value="' + esc(labelBandara(b)) + '">'; }).join("");
        function cariB(nama, judul) {
          return fld(judul, '<input name="' + nama + 'Cari" list="daftarBandara" autocomplete="off" required placeholder="Ketik kode/kota, mis. ELQ atau Qassim">' +
            '<input type="hidden" name="' + nama + '">');
        }
        function optT(kode) {
          var t = (B[kode] && B[kode].terminal) || [];
          return '<option value="">Tanpa terminal</option>' + t.map(function (x) { return '<option value="' + esc(x) + '">' + esc(/^(\d+[a-z]?|[a-z])$/i.test(x) ? "Terminal " + x : x) + "</option>"; }).join("");
        }
        return '<div class="grid g-2">' +
          fld("Maskapai", '<select name="maskapai" required><option value="">Pilih</option>' + optM + "</select>") +
          fld("Nomor penerbangan", '<input name="nomor" class="caps" required placeholder="QR 845" value="' + esc(f.nomor) + '">') +
          cariB("dari", "Dari") +
          cariB("ke", "Ke") +
          fld("Terminal asal", '<select name="terminalDari">' + optT(f.dari) + "</select>") +
          fld("Terminal tujuan", '<select name="terminalKe">' + optT(f.ke) + "</select>") +
          fld("Berangkat (jam lokal)", '<input name="berangkat" type="time" value="' + esc(f.berangkat) + '">') +
          fld("Tiba (jam lokal)", '<input name="tiba" type="time" value="' + esc(f.tiba) + '">') +
          fld("Tiba", '<select name="plusHari"><option value="0">Hari yang sama</option><option value="1">+1 hari</option><option value="2">+2 hari</option></select>') +
          fld("Tipe pesawat <em>opsional</em>", '<input name="pesawat" class="caps" placeholder="AIRBUS A350-900" value="' + esc(f.pesawat || "") + '">') +
          "</div>" + '<datalist id="daftarBandara">' + optB + "</datalist>" + '<p class="hint" id="hintHari"></p>';
      },
      isiAwal: function (form, f) {
        form.maskapai.value = f.maskapai || ""; form.dari.value = f.dari || ""; form.ke.value = f.ke || "";
        form.terminalDari.value = f.terminalDari || ""; form.terminalKe.value = f.terminalKe || ""; form.plusHari.value = String(Number(f.plusHari) || 0);
        function ulangTerminal(nama, kode) {
          var t = (byKode(M.bandara)[kode] || {}).terminal || [], sel = form[nama], v = sel.value;
          sel.innerHTML = '<option value="">Tanpa terminal</option>' + t.map(function (x) { return '<option value="' + esc(x) + '">' + esc(/^(\d+[a-z]?|[a-z])$/i.test(x) ? "Terminal " + x : x) + "</option>"; }).join("");
          sel.value = t.indexOf(v) >= 0 ? v : "";
        }
        function hint() {
          var d = tebakPlusHari(form.dari.value, form.ke.value, form.berangkat.value, form.tiba.value);
          $("#hintHari").textContent = d == null ? "" : "Menurut zona waktu kedua bandara, pesawat tiba " + (d ? "+" + d + " hari." : "di hari yang sama.");
        }
        // kolom cari bandara: teks yang diketik -> kode di input tersembunyi
        function pasangCari(nama, namaTerminal) {
          var cari = form[nama + "Cari"], b = byKode(M.bandara)[f[nama]];
          cari.value = b ? labelBandara(b) : (f[nama] || "");
          function baca() {
            var k = cariKodeBandara(cari.value);
            cari.setCustomValidity(k || !str(cari.value) ? "" : "Bandara tidak ditemukan. Pilih dari daftar.");
            if (k === form[nama].value) return;
            form[nama].value = k;
            ulangTerminal(namaTerminal, k);
            hint();
          }
          cari.oninput = baca;
          cari.onchange = function () {
            baca();
            var bb = byKode(M.bandara)[form[nama].value];
            if (bb) cari.value = labelBandara(bb);
          };
        }
        pasangCari("dari", "terminalDari");
        pasangCari("ke", "terminalKe");
        form.maskapai.onchange = function () {
          var k = form.maskapai.value, n = str(form.nomor.value).toUpperCase();
          if (k && (!n || /^[A-Z0-9]{2} ?$/.test(n))) form.nomor.value = k + " ";
        };
        form.berangkat.oninput = form.tiba.oninput = function () {
          var d = tebakPlusHari(form.dari.value, form.ke.value, form.berangkat.value, form.tiba.value);
          if (d != null) form.plusHari.value = String(d);
          hint();
        };
        hint();
      },
      baca: function (form, lama) {
        var nomor = str(form.nomor.value).toUpperCase().replace(/^([A-Z0-9]{2})\s*(\d+[A-Z]?)$/, "$1 $2");
        var f = Object.assign({}, lama, {
          maskapai: form.maskapai.value, nomor: nomor, dari: form.dari.value, ke: form.ke.value,
          terminalDari: form.terminalDari.value, terminalKe: form.terminalKe.value,
          berangkat: form.berangkat.value, tiba: form.tiba.value, plusHari: Number(form.plusHari.value) || 0,
          pesawat: str(form.pesawat.value).toUpperCase()
        });
        if (!f.maskapai) return "Pilih maskapai.";
        if (!/^[A-Z0-9]{2} \d{1,4}[A-Z]?$/.test(nomor)) return "Nomor penerbangan harus seperti QR 845.";
        if (nomor.slice(0, 2) !== f.maskapai) return "Nomor penerbangan harus diawali kode maskapai " + f.maskapai + ".";
        if (!f.dari || !f.ke) return "Pilih bandara asal dan tujuan.";
        if (f.dari === f.ke) return "Bandara asal dan tujuan tidak boleh sama.";
        // satu nomor bisa punya beberapa jadwal (beda hari): jam berangkat ikut jadi kunci
        f.id = nomor.replace(" ", "") + "|" + f.dari + "|" + f.ke + "|" + String(f.berangkat || "").replace(":", "");
        f.diubahManual = new Date().toISOString().slice(0, 10);
        return f;
      },
      kunci: function (f) { return f.id; }
    },

    maskapai: {
      judul: "maskapai",
      cocok: function (m, q) { return (m.kode + " " + m.nama + " " + (m.grup || "")).toUpperCase().indexOf(q) >= 0; },
      urut: function (a, b) { return String(a.grup || "").localeCompare(String(b.grup || "")) || a.nama.localeCompare(b.nama); },
      kepala: "<th>Kode</th><th>Nama</th><th>Kode tiket</th><th class=\"hide-sm\">Kelompok</th><th class=\"hide-sm\">Pilihan bagasi</th><th>Penerbangan</th><th></th>",
      baris: function (m) {
        var n = M.penerbangan.filter(function (f) { return f.maskapai === m.kode; }).length;
        return '<td class="mono strong">' + esc(m.kode) + "</td><td>" + esc(m.nama) + "</td>" +
          '<td class="mono">' + esc(m.prefix || "-") + "</td>" + '<td class="hide-sm">' + esc(m.grup || "") + "</td>" +
          '<td class="hide-sm">' + esc((m.bagasi && m.bagasi.length ? m.bagasi : ["(daftar umum)"]).join(", ")) + "</td>" +
          '<td class="mono">' + n + "</td>";
      },
      baru: function () { return { kode: "", nama: "", prefix: "", grup: "", bagasi: [] }; },
      form: function (m) {
        return '<div class="grid g-2">' +
          fld("Kode IATA (2 huruf)", '<input name="kode" class="caps" maxlength="2" required value="' + esc(m.kode) + '">') +
          fld("Kode tiket (3 angka) <em>opsional</em>", '<input name="prefix" inputmode="numeric" maxlength="3" placeholder="157" value="' + esc(m.prefix || "") + '">') +
          "</div>" +
          fld("Nama maskapai", '<input name="nama" required value="' + esc(m.nama) + '">') +
          fld("Kelompok di daftar pilihan", '<input name="grup" list="grupList" value="' + esc(m.grup || "") + '"><datalist id="grupList">' +
            unik(M.maskapai.map(function (x) { return x.grup; })).map(function (g) { return '<option value="' + esc(g) + '">'; }).join("") + "</datalist>") +
          fld("Pilihan bagasi (satu per baris) <em>kosong = daftar umum</em>", '<textarea name="bagasi" placeholder="' + esc((CFG.bagasi || []).join("\n")) + '">' + esc((m.bagasi || []).join("\n")) + "</textarea>");
      },
      baca: function (form, lama) {
        var m = Object.assign({}, lama, {
          kode: str(form.kode.value).toUpperCase(), nama: str(form.nama.value), prefix: str(form.prefix.value),
          grup: str(form.grup.value), bagasi: form.bagasi.value.split("\n").map(str).filter(Boolean)
        });
        if (!/^[A-Z0-9]{2}$/.test(m.kode)) return "Kode maskapai harus 2 huruf/angka, mis. QR.";
        if (!m.nama) return "Nama maskapai wajib diisi.";
        if (m.prefix && !/^\d{3}$/.test(m.prefix)) return "Kode tiket harus 3 angka, mis. 157.";
        if (lama && lama.kode && lama.kode !== m.kode && M.penerbangan.some(function (f) { return f.maskapai === lama.kode; }))
          return "Kode tidak bisa diganti karena sudah dipakai penerbangan. Tambah maskapai baru saja.";
        return m;
      },
      kunci: function (m) { return m.kode; },
      bolehHapus: function (m) {
        var n = M.penerbangan.filter(function (f) { return f.maskapai === m.kode; }).length;
        return n ? "Masih ada " + n + " penerbangan " + m.kode + ". Hapus penerbangannya dulu." : "";
      }
    },

    bandara: {
      judul: "bandara",
      cocok: function (b, q) { return (b.kode + " " + b.kota + " " + (b.nama || "") + " " + (b.negara || "")).toUpperCase().indexOf(q) >= 0; },
      urut: function (a, b) { return String(a.grup || "").localeCompare(String(b.grup || "")) || a.kode.localeCompare(b.kode); },
      kepala: "<th>Kode</th><th>Kota</th><th class=\"hide-sm\">Nama bandara</th><th>Terminal</th><th class=\"hide-sm\">Zona</th><th></th>",
      baris: function (b) {
        return '<td class="mono strong">' + esc(b.kode) + "</td><td>" + esc(b.kota) + ", " + esc(b.negara || "") + '<span class="sub">' + esc(b.grup || "") + "</span></td>" +
          '<td class="hide-sm">' + esc(b.nama || "") + "</td>" +
          '<td class="mono">' + esc((b.terminal || []).map(terminalLabel).join(", ") || "satu terminal") + "</td>" +
          '<td class="hide-sm mono">' + (b.tz != null && b.tz !== "" ? "UTC" + (b.tz >= 0 ? "+" : "") + b.tz : "-") + "</td>";
      },
      baru: function () { return { kode: "", kota: "", negara: "", nama: "", terminal: [], tz: "", grup: "" }; },
      form: function (b) {
        return '<div class="grid g-2">' +
          fld("Kode IATA (3 huruf)", '<input name="kode" class="caps" maxlength="3" required value="' + esc(b.kode) + '">') +
          fld("Kode negara (2 huruf)", '<input name="negara" class="caps" maxlength="2" required placeholder="SA" value="' + esc(b.negara || "") + '">') +
          fld("Kota", '<input name="kota" required value="' + esc(b.kota) + '">') +
          fld("Nama bandara", '<input name="nama" placeholder="King Abdulaziz Intl" value="' + esc(b.nama || "") + '">') +
          fld("Terminal <em>pisahkan koma; kosong = satu terminal</em>", '<input name="terminal" placeholder="1, 2, North" value="' + esc((b.terminal || []).join(", ")) + '">') +
          fld("Zona waktu (jam dari UTC)", '<input name="tz" inputmode="decimal" placeholder="3" value="' + esc(b.tz == null ? "" : b.tz) + '">') +
          "</div>" +
          fld("Kelompok di daftar", '<input name="grup" list="grupB" value="' + esc(b.grup || "") + '"><datalist id="grupB">' +
            unik(M.bandara.map(function (x) { return x.grup; })).map(function (g) { return '<option value="' + esc(g) + '">'; }).join("") + "</datalist>");
      },
      baca: function (form, lama) {
        var b = Object.assign({}, lama, {
          kode: str(form.kode.value).toUpperCase(), negara: str(form.negara.value).toUpperCase(), kota: str(form.kota.value),
          nama: str(form.nama.value), grup: str(form.grup.value),
          terminal: form.terminal.value.split(",").map(str).filter(Boolean),
          tz: str(form.tz.value) === "" ? "" : Number(str(form.tz.value).replace(",", "."))
        });
        if (!/^[A-Z]{3}$/.test(b.kode)) return "Kode bandara harus 3 huruf, mis. JED.";
        if (!/^[A-Z]{2}$/.test(b.negara)) return "Kode negara harus 2 huruf, mis. SA.";
        if (!b.kota) return "Kota wajib diisi.";
        if (b.tz !== "" && (!isFinite(b.tz) || b.tz < -12 || b.tz > 14)) return "Zona waktu harus angka antara -12 dan 14.";
        if (lama && lama.kode && lama.kode !== b.kode && M.penerbangan.some(function (f) { return f.dari === lama.kode || f.ke === lama.kode; }))
          return "Kode tidak bisa diganti karena sudah dipakai penerbangan.";
        return b;
      },
      kunci: function (b) { return b.kode; },
      bolehHapus: function (b) {
        var n = M.penerbangan.filter(function (f) { return f.dari === b.kode || f.ke === b.kode; }).length;
        return n ? "Masih ada " + n + " penerbangan lewat " + b.kode + ". Hapus penerbangannya dulu." : "";
      }
    }
  };

  function fld(label, control) { return '<div class="field"><label>' + label + "</label>" + control + "</div>"; }
  function unik(a) { return a.filter(function (x, i) { return x && a.indexOf(x) === i; }).sort(); }

  /* ---------------------------------------------------------------- daftar */
  function terlihat() {
    var d = DEF[tab], q = str($("#cari").value).toUpperCase(), km = $("#filterMaskapai").value;
    return M[tab].map(function (x, i) { return { x: x, i: i }; }).filter(function (o) {
      if (tab === "penerbangan" && km && o.x.maskapai !== km) return false;
      return !q || d.cocok(o.x, q);
    }).sort(function (a, b) { return d.urut(a.x, b.x); });
  }
  function render() {
    var d = DEF[tab], list = terlihat();
    $("#filterMaskapaiWrap").hidden = tab !== "penerbangan";
    $("#count").textContent = list.length + " " + d.judul + (list.length > MAKS_TAMPIL ? " (menampilkan " + MAKS_TAMPIL + " pertama; persempit pencarian)" : "");
    if (!list.length) { $("#list").innerHTML = '<div class="empty">Tidak ada ' + d.judul + " yang cocok.</div>"; return; }
    $("#list").innerHTML = '<table class="tbl"><thead><tr>' + d.kepala + "</tr></thead><tbody>" +
      list.slice(0, MAKS_TAMPIL).map(function (o) {
        return "<tr>" + d.baris(o.x) + '<td class="act"><button type="button" class="btn btn-line" data-ubah="' + o.i + '">Ubah</button></td></tr>';
      }).join("") + "</tbody></table>";
  }
  function isiFilterMaskapai() {
    var sel = $("#filterMaskapai"), v = sel.value;
    sel.innerHTML = '<option value="">Semua maskapai</option>' + M.maskapai.slice().sort(function (a, b) { return a.nama.localeCompare(b.nama); }).map(function (m) {
      var n = M.penerbangan.filter(function (f) { return f.maskapai === m.kode; }).length;
      return '<option value="' + esc(m.kode) + '">' + esc(m.nama + " (" + m.kode + ") – " + n) + "</option>";
    }).join("");
    sel.value = v;
  }
  function setTab(t) {
    tab = DEF[t] ? t : "penerbangan";
    $$(".tabs [data-tab]").forEach(function (b) { b.setAttribute("aria-selected", String(b.getAttribute("data-tab") === tab)); });
    $("#btnTambah").textContent = "Tambah " + DEF[tab].judul;
    if (location.hash.slice(1) !== tab) history.replaceState(null, "", "#" + tab);
    render();
  }

  /* ---------------------------------------------------------------- dialog */
  function buka(i) {
    var d = DEF[tab], x = i >= 0 ? M[tab][i] : d.baru();
    editIdx = i;
    $("#dlgJudul").textContent = (i >= 0 ? "Ubah " : "Tambah ") + d.judul;
    $("#dlgIsi").innerHTML = d.form(x);
    $("#dlgHapus").hidden = i < 0;
    var form = $("#dlgForm");
    if (d.isiAwal) d.isiAwal(form, x);
    $("#dlg").showModal();
    var first = form.querySelector("input:not([disabled]), select");
    if (first) first.focus();
  }
  function simpanBagian(bagian, daftarBaru, pesan) {
    $("#dlgSimpan").disabled = true;
    return DB.saveMaster(bagian, daftarBaru).then(function () {
      M[bagian] = daftarBaru;
      if (bagian !== "bandara") isiFilterMaskapai();
      render();
      $("#dlg").close();
      toast(pesan);
    }, function (e) {
      toast("Gagal menyimpan. " + DB.pesanGalat(e), true);
    }).then(function () { $("#dlgSimpan").disabled = false; });
  }
  function onSimpan(e) {
    e.preventDefault();
    var d = DEF[tab], lama = editIdx >= 0 ? M[tab][editIdx] : null;
    var x = d.baca($("#dlgForm"), lama);
    if (typeof x === "string") { toast(x, true); return; }
    var k = d.kunci(x);
    var dobel = M[tab].some(function (y, i) { return i !== editIdx && d.kunci(y) === k; });
    if (dobel) { toast("Data dengan kode " + k.split("|").join(" ") + " sudah ada.", true); return; }
    var baru = M[tab].slice();
    if (editIdx >= 0) baru[editIdx] = x; else baru.push(x);
    simpanBagian(tab, baru, (editIdx >= 0 ? "Perubahan disimpan: " : "Ditambahkan: ") + k.split("|").join(" "));
  }
  function onHapus() {
    var d = DEF[tab], x = M[tab][editIdx];
    if (!x) return;
    var alasan = d.bolehHapus ? d.bolehHapus(x) : "";
    if (alasan) { toast(alasan, true); return; }
    var k = d.kunci(x).split("|").join(" ");
    if (!window.confirm("Hapus " + d.judul + " " + k + " dari data master? Nota lama yang memakainya tetap utuh.")) return;
    var baru = M[tab].slice();
    baru.splice(editIdx, 1);
    simpanBagian(tab, baru, "Dihapus: " + k);
  }

  window.NotaGate.start(function (ctx) {
    DB = ctx.db;
    M = { maskapai: ctx.master.maskapai || [], bandara: ctx.master.bandara || [], penerbangan: ctx.master.penerbangan || [] };
    $("#sumber").textContent = "Data awal hasil riset: jadwal dari Airpaz, kode tiket dari Wikidata, terminal dari Wikipedia. " +
      "Jadwal maskapai bisa berubah per musim; cocokkan dengan resi asli dan ubah di sini bila berbeda.";
    isiFilterMaskapai();
    $$(".tabs [data-tab]").forEach(function (b) { b.addEventListener("click", function () { setTab(b.getAttribute("data-tab")); }); });
    $("#cari").addEventListener("input", render);
    $("#filterMaskapai").addEventListener("change", render);
    $("#btnTambah").addEventListener("click", function () { buka(-1); });
    $("#list").addEventListener("click", function (e) {
      var b = e.target.closest("[data-ubah]");
      if (b) buka(Number(b.getAttribute("data-ubah")));
    });
    $("#dlgForm").addEventListener("submit", onSimpan);
    $("#dlgBatal").addEventListener("click", function () { $("#dlg").close(); });
    $("#dlgHapus").addEventListener("click", onHapus);
    $("#btnKeluar").addEventListener("click", function () { DB.logout().then(function () { location.reload(); }); });
    window.addEventListener("hashchange", function () { setTab(location.hash.slice(1)); });
    setTab(location.hash.slice(1) || "penerbangan");
  });
})();

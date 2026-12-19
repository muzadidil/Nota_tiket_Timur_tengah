/* ==========================================================================
   Nota Tiket — logika aplikasi
   Form isian, pratinjau langsung, simpan ke database, unduh/bagikan PDF, mode "Atur posisi".
   Data master (maskapai, bandara, penerbangan) dan nota tersimpan di Firestore (assets/firebase.js);
   posisi isian dari layout-sederhana.js.
   ========================================================================== */
(function () {
  "use strict";

  var E = window.NotaEngine;
  var PDFLib = window.PDFLib;
  var CFG = window.NOTA_CONFIG;
  var KUNCI_DESAIN = "notaTiket.desain";

  var ICON_PLANE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22.6 12C22.6 11.2 21.8 10.9 20.6 10.9L15.2 10.9L9.6 3.4L7.4 3.4L10.4 10.9L5.4 10.9L3.4 7.6L1.9 7.6L2.9 11.3L1.4 12L2.9 12.7L1.9 16.4L3.4 16.4L5.4 13.1L10.4 13.1L7.4 20.6L9.6 20.6L15.2 13.1L20.6 13.1C21.8 13.1 22.6 12.8 22.6 12Z"/></svg>';
  var ICON_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';
  var TIPE_DARI_SAPAAN = { "Tn.": "Dewasa", "Ny.": "Dewasa", "Nn.": "Dewasa", "An.": "Anak", "Bayi": "Bayi" };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var IDX, MAX_F, MAX_P, DB;
  var state;
  // DS: semua desain nota (berwarna, sederhana, ...). D() = desain yang sedang dipakai.
  var DS = {}, DLIST = [], desainId = "";
  var editing = false, selId = null, drag = null, printing = false, titleBefore = "";
  var zoomIdx = 0, ZOOMS = [1, 1.25, 1.5, 2, 2.5];
  var assets = { logo: null };
  var queued = false, dirty = false;
  var OPT = {};
  function D() { return DS[desainId]; }

  /* ---------------------------------------------------------------- utilitas */
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function isoDate(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function todayISO() { return isoDate(new Date()); }
  function addDays(iso, n) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    if (!m) return iso;
    return isoDate(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n));
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function round1(v) { return Math.round(Number(v) * 10) / 10; }
  function getPath(o, p) { return p.split(".").reduce(function (a, k) { return a == null ? undefined : a[k]; }, o); }
  function setPath(o, p, v) {
    var ks = p.split("."), last = ks.pop();
    ks.reduce(function (a, k) { if (a[k] == null) a[k] = {}; return a[k]; }, o)[last] = v;
  }
  function fetchBytes(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error("Tidak bisa memuat " + url + " (" + r.status + ")");
      return r.arrayBuffer();
    }).then(function (b) { return new Uint8Array(b); });
  }
  function imageSize(url) {
    return new Promise(function (res, rej) {
      var img = new Image();
      img.onload = function () { res({ w: img.naturalWidth, h: img.naturalHeight }); };
      img.onerror = function () { rej(new Error("Gambar tidak bisa dibaca")); };
      img.src = url;
    });
  }

  var toastTimer;
  function toast(msg, bad) {
    var t = $("#toast");
    t.textContent = msg;
    t.classList.toggle("bad", !!bad);
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, bad ? 5200 : 3200);
  }

  /* ------------------------------------------------------------ state awal */
  function newFlight() {
    return {
      idPenerbangan: "", maskapai: "", nomor: "", dari: "", ke: "", terminalDari: "", terminalKe: "",
      tanggal: "", berangkat: "", tiba: "", plusHari: 0, kelas: CFG.kelas[0] || "", bagasi: "", pesawat: "", pnr: ""
    };
  }
  function newPax() { return { sapaan: CFG.sapaan[0] || "", nama: "", tipe: CFG.tipePenumpang[0] || "", tiket: {} }; }
  function freshState() {
    return {
      nomor: "", tanggal: todayISO(),
      maskapaiAtas: "", kantorAtas: "",
      pemesan: { nama: "" }, pnr: "",
      penerbangan: [newFlight()], penumpang: [newPax()]
    };
  }
  /** isian dari database -> bentuk state form (data lama ikut disesuaikan) */
  function stateFromDoc(d) {
    var s = freshState();
    ["nomor", "tanggal", "maskapaiAtas", "kantorAtas", "pnr", "salinanDari"].forEach(function (k) { if (d[k] != null) s[k] = d[k]; });
    s.pemesan = { nama: (d.pemesan && d.pemesan.nama) || "" };
    if (d.penerbangan && d.penerbangan.length) s.penerbangan = d.penerbangan.map(function (f) { return Object.assign(newFlight(), f); });
    // nota lama yang memang tidak bersambung (mis. tiba di JED, pulang dari MED): ditandai agar tidak dipaksa bersambung.
    // Tanda ini dihitung ulang setiap nota dibuka dan tidak ikut disimpan.
    s.penerbangan.forEach(function (f, i) {
      var p = s.penerbangan[i - 1];
      delete f.lepas;
      if (p && p.ke && f.dari && f.dari !== p.ke) f.lepas = true;
    });
    if (d.penumpang && d.penumpang.length) {
      s.penumpang = d.penumpang.map(function (p) {
        var x = Object.assign(newPax(), p);
        if (typeof x.tiket === "string") {
          // data lama: satu nomor tiket = tiket maskapai penerbangan pertama
          var k = s.penerbangan[0] && s.penerbangan[0].maskapai, t = {};
          if (k && x.tiket) t[k] = x.tiket;
          x.tiket = t;
        }
        x.tiket = x.tiket || {};
        return x;
      });
    }
    return s;
  }
  /** Copy of an existing nota for group bookings: same flights, new number, passenger names & tickets emptied. */
  function salinState(d, asal) {
    var s = stateFromDoc(d);
    s.nomor = "";
    s.tanggal = todayISO();
    s.salinanDari = d.nomor || asal;
    // each copy is usually a different buyer: filled from passenger 1 on save
    s.pemesan = { nama: "" };
    s.penumpang = s.penumpang.map(function (p) {
      return Object.assign(newPax(), { sapaan: p.sapaan, tipe: p.tipe });
    });
    return s;
  }
  /** data yang disimpan ke database */
  function stateToDoc() {
    var s = clone(state);
    s.penumpang = s.penumpang.filter(function (p, i) { return i === 0 || String(p.nama).trim(); });
    s.penerbangan = s.penerbangan.filter(function (f, i) { return i === 0 || f.idPenerbangan || f.maskapai; });
    s.penerbangan.forEach(function (f) { delete f.lepas; });
    var vm = E.buildViewModel(state, CFG, IDX);
    // ringkasan untuk halaman Riwayat (pencarian & daftar)
    var f = vm.penerbangan;
    s.ringkas = {
      rute: f.map(function (x) { return x.asal; }).concat(f.length ? [f[f.length - 1].tujuan] : []).join("-"),
      maskapai: rutePerMaskapai(),
      penumpang: vm.penumpang.map(function (p) { return p.namaTiket; }),
      berangkat: (state.penerbangan[0] && state.penerbangan[0].tanggal) || ""
    };
    return s;
  }
  function hasData() {
    return !!(state.pemesan.nama || state.pnr ||
      state.penerbangan.some(function (f) { return f.maskapai || f.idPenerbangan || f.tanggal; }) ||
      state.penumpang.some(function (p) { return p.nama; }));
  }

  /* ------------------------------------------------------------- data master */
  var MASTER = { maskapai: [], bandara: [], penerbangan: [] };
  // DARI[bandara][maskapai] = jumlah penerbangan maskapai itu yang berangkat dari bandara tersebut
  var FLIGHT = {}, FLIGHTS_BY = {}, DARI = {};
  function setMaster(m) {
    MASTER = { maskapai: m.maskapai || [], bandara: m.bandara || [], penerbangan: m.penerbangan || [] };
    CFG.maskapai = MASTER.maskapai;
    CFG.bandara = MASTER.bandara;
    IDX = E.indexConfig(CFG);
    FLIGHT = {}; FLIGHTS_BY = {}; DARI = {};
    MASTER.penerbangan.forEach(function (f) {
      FLIGHT[f.id] = f;
      (FLIGHTS_BY[f.maskapai] = FLIGHTS_BY[f.maskapai] || []).push(f);
      var d = DARI[f.dari] = DARI[f.dari] || {};
      d[f.maskapai] = (d[f.maskapai] || 0) + 1;
    });
    Object.keys(FLIGHTS_BY).forEach(function (k) {
      FLIGHTS_BY[k].sort(function (a, b) {
        return (a.dari + a.ke).localeCompare(b.dari + b.ke) || String(a.berangkat).localeCompare(String(b.berangkat));
      });
    });
    buildOptionCache();
  }
  function bandaraNama(kode) {
    var b = IDX.bandara[kode];
    return b ? b.kode + " " + b.kota : kode;
  }
  /** maskapai `kode` punya penerbangan yang berangkat dari bandara `asal` (data master) */
  function terbangDari(kode, asal) { return !!(DARI[asal] && DARI[asal][kode]); }
  function namaMaskapai(kode) { var m = IDX.maskapai[kode]; return (m && m.nama ? m.nama + " (" + kode + ")" : kode); }
  function bagasiMaskapai(kode) {
    var m = IDX.maskapai[kode];
    return m && m.bagasi && m.bagasi.length ? m.bagasi : CFG.bagasi;
  }
  /** kode maskapai di rute, urut kemunculan (untuk nomor tiket per maskapai) */
  function rutePerMaskapai() {
    var out = [];
    state.penerbangan.forEach(function (f) { if (f.maskapai && out.indexOf(f.maskapai) < 0) out.push(f.maskapai); });
    return out;
  }

  /* ------------------------------------------------------------- dropdown */
  function buildOptionCache() {
    OPT.maskapai = maskapaiOptions("");
    OPT.dari = {};
  }
  /** pilihan maskapai per kelompok; asal diisi = hanya maskapai yang punya penerbangan dari bandara itu */
  function maskapaiOptions(asal) {
    var grup = {}, urut = [];
    MASTER.maskapai.slice().sort(function (a, b) { return String(a.nama).localeCompare(String(b.nama)); }).forEach(function (m) {
      if (asal && !terbangDari(m.kode, asal)) return;
      var g = m.grup || "Lainnya";
      if (!grup[g]) { grup[g] = []; urut.push(g); }
      grup[g].push(m);
    });
    return urut.map(function (g) {
      return '<optgroup label="' + esc(g) + '">' + grup[g].map(function (m) {
        var n = (FLIGHTS_BY[m.kode] || []).length;
        return '<option value="' + esc(m.kode) + '">' + esc(m.nama) + " (" + esc(m.kode) + ")" + (asal || n ? "" : " – belum ada penerbangan") + "</option>";
      }).join("") + "</optgroup>";
    }).join("");
  }
  function maskapaiDari(asal) {
    if (!asal) return OPT.maskapai;
    if (OPT.dari[asal] == null) OPT.dari[asal] = maskapaiOptions(asal);
    return OPT.dari[asal];
  }
  /** nilai yang tersimpan di nota tetapi tidak ada di daftar pilihan tetap ditampilkan, agar dropdown sesuai isi nota */
  function denganTersimpan(html, value, label) {
    if (!value || html.indexOf('value="' + esc(value) + '"') >= 0) return html;
    return html + '<optgroup label="Tersimpan di nota ini"><option value="' + esc(value) + '">' + esc(label) + "</option></optgroup>";
  }
  function simpleOptions(list, placeholder) {
    return (placeholder ? '<option value="">' + esc(placeholder) + "</option>" : "") +
      list.map(function (v) { return '<option value="' + esc(v) + '">' + esc(v) + "</option>"; }).join("");
  }
  function selectHtml(id, field, inner, value, extra) {
    // value dipasang setelah render (lihat applyValues) agar aman untuk teks apa pun
    return '<select id="' + id + '" data-f="' + field + '" data-v="' + esc(value || "") + '"' + (extra ? " " + extra : "") + ">" + inner + "</select>";
  }
  function inputHtml(id, field, value, extra) {
    return '<input id="' + id + '" data-f="' + field + '" value="' + esc(value == null ? "" : value) + '"' + (extra ? " " + extra : "") + ">";
  }
  function fieldHtml(label, id, control, extraClass) {
    return '<div class="field' + (extraClass ? " " + extraClass : "") + '"><label for="' + id + '">' + label + "</label>" + control + "</div>";
  }
  function applyValues(root) {
    $$("select[data-v]", root).forEach(function (s) {
      var v = s.getAttribute("data-v");
      s.value = v;
      if (s.value !== v) s.value = "";
      s.removeAttribute("data-v");
    });
  }

  /* --------------------------------------------------------- penerbangan */
  function jamLabel(f) {
    return (f.berangkat || "--:--") + " → " + (f.tiba || "--:--") + (Number(f.plusHari) > 0 ? " (+" + Number(f.plusHari) + ")" : "");
  }
  function flightLabel(f) {
    return f.nomor + "  " + f.dari + "→" + f.ke + "  " + jamLabel(f) + (f.operasi ? "  · dioperasikan " + f.operasi : "");
  }
  function flightOption(f) {
    return '<option value="' + esc(f.id) + '">' + esc(flightLabel(f)) + "</option>";
  }
  /**
   * Pilihan nomor penerbangan maskapai `kode`, dikelompokkan per rute.
   * asal diisi (penerbangan lanjutan) = hanya penerbangan yang berangkat dari bandara itu.
   */
  function flightOptions(kode, asal) {
    var list = (FLIGHTS_BY[kode] || []).filter(function (f) { return !asal || f.dari === asal; });
    if (!list.length) {
      return '<option value="">' + esc((asal ? "Tidak ada penerbangan " + kode + " dari " + asal : "Belum ada penerbangan " + kode) + " di Master") + "</option>";
    }
    var rute = {}, urut = [];
    list.forEach(function (f) {
      var k = f.dari + " → " + f.ke;
      if (!rute[k]) { rute[k] = []; urut.push(k); }
      rute[k].push(f);
    });
    return '<option value="">Pilih nomor penerbangan</option>' +
      urut.map(function (k) { return '<optgroup label="' + esc(k) + '">' + rute[k].map(flightOption).join("") + "</optgroup>"; }).join("");
  }
  var BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  function tglPendek(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    return m ? Number(m[3]) + " " + BULAN[Number(m[2]) - 1] : "";
  }
  /** "tiba 21 Des 10:15": waktu lokal penerbangan sebelumnya tiba di bandara transit */
  function tibaTeks(f) {
    if (!f.tiba) return "";
    var tgl = f.tanggal ? tglPendek(addDays(f.tanggal, Number(f.plusHari) || 0)) : "";
    return "tiba " + (tgl ? tgl + " " : "") + f.tiba;
  }
  function terminalLabel(t) { return /^(\d+[a-z]?|[a-z])$/i.test(t) ? "Terminal " + t : t; }
  function terminalField(id, field, label, kodeBandara, value) {
    var b = IDX.bandara[kodeBandara], list = (b && b.terminal) || [];
    label += " <em>opsional</em>";
    if (!kodeBandara) return fieldHtml(label, id, '<input id="' + id + '" disabled placeholder="Otomatis dari no. penerbangan">');
    if (!list.length) return fieldHtml(label, id, '<input id="' + id + '" disabled value="Satu terminal">');
    return fieldHtml(label, id, selectHtml(id, field, '<option value="">Tanpa terminal</option>' + list.map(function (t) {
      return '<option value="' + esc(t) + '">' + esc(terminalLabel(t)) + "</option>";
    }).join(""), value));
  }
  /**
   * Kedudukan penerbangan i di rute. Satu nota = satu perjalanan: penerbangan 2 dst. adalah lanjutan,
   * wajib berangkat dari bandara tujuan penerbangan sebelumnya (asal).
   */
  function infoRantai(i) {
    var f = state.penerbangan[i], prev = i > 0 ? state.penerbangan[i - 1] : null;
    var lepas = !!f.lepas;   // nota lama yang memang tidak bersambung (mis. open-jaw): pilihannya tidak dibatasi
    var asal = prev && !lepas ? prev.ke || "" : "";
    return {
      f: f, prev: prev, lepas: lepas, asal: asal,
      tunggu: !!prev && !lepas && !prev.ke,           // penerbangan sebelumnya belum dipilih
      putus: !!asal && !!f.dari && f.dari !== asal    // sudah dipilih tapi tidak bersambung lagi: wajib dipilih ulang
    };
  }
  var KE_MASTER = '<a href="master.html" target="_blank" rel="noopener">halaman Master</a> (tab baru), lalu kembali ke tab ini dan tekan ' +
    '<button type="button" class="link-btn" data-act="muat-master">muat ulang daftar</button>';
  function note(teks, warn) { return '<p class="list-note' + (warn ? " warn" : "") + '">' + teks + "</p>"; }
  /** catatan di bawah judul penerbangan i; diperbarui juga saat tanggal penerbangan sebelumnya diubah */
  function catatanHtml(i) {
    var r = infoRantai(i), f = r.f, prev = r.prev, asal = r.asal;
    if (r.tunggu) return note("Pilih dulu nomor penerbangan " + i + ". Penerbangan ini berangkat dari bandara tujuan penerbangan " + i + ".");
    if (r.lepas) {
      return prev && prev.ke && f.dari && f.dari !== prev.ke
        ? note("Nota lama: penerbangan ini berangkat dari " + esc(f.dari) + ", tidak bersambung dengan penerbangan " + i + " (tiba di " + esc(prev.ke) +
          "). Nota tetap bisa disimpan dan diunduh apa adanya.", true)
        : "";
    }
    if (r.putus) {
      return note("Tidak bersambung: penerbangan " + i + " tiba di " + esc(asal) + ", tetapi penerbangan ini berangkat dari " + esc(f.dari) +
        ". Pilih ulang nomor penerbangan dari " + esc(asal) + ".", true);
    }
    if (!asal) return "";
    if (!maskapaiDari(asal)) return note("Belum ada penerbangan dari " + esc(bandaraNama(asal)) + " di Master. Tambahkan di " + KE_MASTER + ".", true);
    if (f.maskapai && !terbangDari(f.maskapai, asal)) {
      return note("Belum ada penerbangan " + esc(f.maskapai) + " dari " + esc(asal) + " di Master. Pilih maskapai lain, atau tambahkan di " + KE_MASTER + ".", true);
    }
    var t = tibaTeks(prev);
    return note("Lanjutan dari " + esc(bandaraNama(asal)) + (t ? " (penerbangan " + i + " " + esc(t) + ")" : "") +
      ". Hanya penerbangan dari " + esc(asal) + " yang ditampilkan.");
  }
  function perbaruiCatatan(i) {
    var box = $("#f" + i + "cat");
    if (box && state.penerbangan[i]) box.innerHTML = catatanHtml(i);
  }
  function flightHtml(f, i) {
    var p = "f" + i, n = i + 1, r = infoRantai(i), asal = r.asal;
    var B = IDX.bandara, sum = f.dari && f.ke ? esc(f.dari) + ICON_PLANE + esc(f.ke) : "";
    var desc = 'aria-describedby="' + p + 'cat"';
    function ro(id, val, ph) { return '<input id="' + id + '" value="' + esc(val || "") + '" readonly tabindex="-1" placeholder="' + esc(ph || "") + '">'; }
    function bandaraTeks(k) { var b = B[k]; return k ? k + (b ? " – " + b.kota + (b.negara ? ", " + b.negara : "") + (b.nama ? " (" + b.nama + ")" : "") : "") : ""; }
    function mati(id, teks) { return '<select id="' + id + '" disabled ' + desc + "><option>" + esc(teks) + "</option></select>"; }
    var tiba = f.tiba ? f.tiba + (Number(f.plusHari) > 0 ? " (+" + Number(f.plusHari) + ")" : "") : "";
    var pilihM, pilihN, cari = "";
    if (r.tunggu) {
      pilihM = mati(p + "m", f.maskapai ? namaMaskapai(f.maskapai) : "Pilih penerbangan " + i + " dulu");
      pilihN = mati(p + "n", f.nomor || "Pilih penerbangan " + i + " dulu");
    } else {
      var daftarM = maskapaiDari(asal);
      var labelM = namaMaskapai(f.maskapai) + (asal && f.maskapai && !terbangDari(f.maskapai, asal) ? " – tidak terbang dari " + asal : "");
      pilihM = selectHtml(p + "m", "maskapai",
        '<option value="">' + (daftarM || !asal ? "Pilih maskapai" : "Tidak ada maskapai dari " + esc(asal)) + "</option>" +
        denganTersimpan(daftarM, f.maskapai, labelM), f.maskapai, desc);
      pilihN = f.maskapai
        ? selectHtml(p + "n", "idPenerbangan", denganTersimpan(flightOptions(f.maskapai, asal), f.idPenerbangan, flightLabel(f)), f.idPenerbangan, desc)
        : mati(p + "n", "Pilih maskapai dulu");
      // nomor belum dipilih padahal maskapainya punya penerbangan di daftar: tunjukkan jalan ke Master
      if (f.maskapai && !f.idPenerbangan && (asal ? terbangDari(f.maskapai, asal) : (FLIGHTS_BY[f.maskapai] || []).length)) {
        cari = note("Nomor yang dicari tidak ada? Tambahkan di " + KE_MASTER + ".");
      }
    }
    // ujung rute boleh dihapus (yang pertama atau terakhir); yang di tengah tidak, karena memutus rute
    var hapus = state.penerbangan.length > 1 && (i === 0 || i === state.penerbangan.length - 1);
    return '<div class="item" data-i="' + i + '">' +
      '<div class="item-head"><span class="item-title">Penerbangan ' + n + '</span><span class="item-sum" data-sum>' + sum + "</span>" +
      (hapus ? '<button type="button" class="icon-btn" data-act="hapus" aria-label="Hapus penerbangan ' + n + '" title="Hapus">' + ICON_X + "</button>" : "") +
      "</div>" +
      '<div id="' + p + 'cat">' + catatanHtml(i) + "</div>" +
      '<div class="grid g-2">' +
        fieldHtml("Maskapai", p + "m", pilihM) +
        fieldHtml("No. penerbangan", p + "n", pilihN) +
      "</div>" + cari +
      (f.idPenerbangan && !FLIGHT[f.idPenerbangan] ? '<p class="list-note">' + esc(f.nomor) + " sudah tidak ada di Master; data di nota ini tetap dipakai.</p>" : "") +
      '<div class="grid g-2">' +
        fieldHtml("Dari", p + "d", ro(p + "d", bandaraTeks(f.dari || (f.nomor ? "" : asal)), r.tunggu ? "Otomatis dari penerbangan " + i : "Otomatis dari no. penerbangan")) +
        fieldHtml("Ke", p + "k", ro(p + "k", bandaraTeks(f.ke), "Otomatis dari no. penerbangan")) +
      "</div>" +
      '<div class="grid g-2">' +
        terminalField(p + "td", "terminalDari", "Terminal asal", f.dari, f.terminalDari) +
        terminalField(p + "tk", "terminalKe", "Terminal tujuan", f.ke, f.terminalKe) +
      "</div>" +
      '<div class="grid g-3">' +
        fieldHtml("Tanggal terbang", p + "t", inputHtml(p + "t", "tanggal", f.tanggal, 'type="date"')) +
        fieldHtml("Berangkat", p + "b", ro(p + "b", f.berangkat, "--:--")) +
        fieldHtml("Tiba", p + "a", ro(p + "a", tiba, "--:--")) +
      "</div>" +
      '<div class="grid g-2">' +
        fieldHtml("Kelas", p + "c", selectHtml(p + "c", "kelas", simpleOptions(CFG.kelas, "Pilih kelas"), f.kelas)) +
        fieldHtml("Bagasi", p + "g", selectHtml(p + "g", "bagasi", simpleOptions(bagasiMaskapai(f.maskapai), "Pilih bagasi"), f.bagasi)) +
      "</div>" +
      fieldHtml("Tipe pesawat / Equipment", p + "ps", ro(p + "ps", f.pesawat, f.nomor ? "Belum ada datanya di Master" : "Otomatis dari no. penerbangan")) +
      fieldHtml("Kode booking maskapai <em>opsional</em>", p + "pnr", inputHtml(p + "pnr", "pnr", f.pnr,
        'class="caps" maxlength="12" spellcheck="false" placeholder="Kosong = sama dengan PNR utama"')) +
    "</div>";
  }
  function renderFlights() {
    var host = $("#listTerbang");
    host.innerHTML = state.penerbangan.map(flightHtml).join("");
    applyValues(host);
    updateListButtons();
  }
  function pakaiPenerbangan(f, m) {
    f.idPenerbangan = m ? m.id : "";
    f.nomor = m ? m.nomor : "";
    f.dari = m ? m.dari : ""; f.ke = m ? m.ke : "";
    f.berangkat = m ? m.berangkat || "" : ""; f.tiba = m ? m.tiba || "" : "";
    f.plusHari = m ? Number(m.plusHari) || 0 : 0;
    f.pesawat = m ? m.pesawat || "" : "";
    f.terminalDari = m ? m.terminalDari || "" : ""; f.terminalKe = m ? m.terminalKe || "" : "";
  }
  /**
   * Penerbangan i baru dipilih; periksa penerbangan sesudahnya (wajib berangkat dari bandara tujuan penerbangan i).
   * Pilihan yang tidak bersambung lagi TIDAK dihapus: barisnya ditandai dan wajib dipilih ulang sebelum nota disimpan,
   * jadi kembali ke pilihan semula tidak menghilangkan apa pun. Nota lama yang memang tidak bersambung dibiarkan.
   */
  function cekSambungan(i) {
    var asal = state.penerbangan[i].ke, g = state.penerbangan[i + 1], hasil = { pilihUlang: 0, maskapai: false };
    if (!g || !asal) return hasil;
    if (g.lepas) { if (g.dari === asal) delete g.lepas; return hasil; }
    if (g.idPenerbangan || g.dari) { if (g.dari !== asal) hasil.pilihUlang = i + 2; return hasil; }
    // baru maskapainya (mis. bawaan rute pulang) dan maskapai itu tidak terbang dari bandara ini: kosongkan
    if (g.maskapai && !terbangDari(g.maskapai, asal)) {
      g.maskapai = "";
      if (bagasiMaskapai("").indexOf(g.bagasi) < 0) g.bagasi = "";
      hasil.maskapai = true;
    }
    return hasil;
  }
  function onFlight(el) {
    var item = el.closest(".item"), key = el.getAttribute("data-f");
    if (!item || !key) return;
    var i = Number(item.getAttribute("data-i")), f = state.penerbangan[i];
    var val = el.value;
    if (key === "pnr") val = val.toUpperCase();
    f[key] = val;
    clearInvalid(el);
    if (key === "maskapai") {
      pakaiPenerbangan(f, null);
      if (bagasiMaskapai(val).indexOf(f.bagasi) < 0) f.bagasi = "";
      renderFlights(); renderPax();
      var nx = $('#listTerbang .item[data-i="' + i + '"] [data-f="idPenerbangan"]');
      if (nx) nx.focus();
    } else if (key === "idPenerbangan") {
      pakaiPenerbangan(f, FLIGHT[val] || null);
      var sb = state.penerbangan[i - 1];
      if (f.lepas && sb && f.dari && f.dari === sb.ke) delete f.lepas;  // nota lama yang kini bersambung: aturan biasa berlaku lagi
      var cek = cekSambungan(i);
      renderFlights();
      if (cek.maskapai) renderPax();
      if (cek.pilihUlang) toast("Penerbangan " + cek.pilihUlang + " perlu dipilih ulang: penerbangan " + (i + 1) + " sekarang tiba di " + f.ke + ".");
      var t = $('#listTerbang .item[data-i="' + i + '"] [data-f="tanggal"]');
      if (t) t.focus();
    } else if (key === "tanggal" && state.penerbangan[i + 1]) {
      perbaruiCatatan(i + 1);  // catatan penerbangan berikutnya memuat tanggal tiba penerbangan ini
    }
    changed();
  }
  /**
   * Tambah penerbangan lanjutan: berangkat dari bandara tujuan penerbangan terakhir, jadi yang terakhir harus sudah dipilih.
   * pulang = maskapai penerbangan berangkat dalam urutan terbalik; nomornya dipilih dari daftar penerbangan bandara transit.
   */
  function addFlight(pulang) {
    var sisa = MAX_F - state.penerbangan.length;
    if (sisa <= 0) return;
    var awal = state.penerbangan.length, prev = state.penerbangan[awal - 1];
    if (prev && !prev.ke) {
      // tunjuk penerbangan pertama yang belum dipilih (baris sesudahnya terkunci menunggunya)
      var j = 0;
      while (state.penerbangan[j].ke) j++;
      var fj = state.penerbangan[j];
      toast("Pilih dulu nomor penerbangan " + (j + 1) + ", karena penerbangan berikutnya berangkat dari bandara tujuan penerbangan " + (j + 1) + ".", true);
      var kurang = $('#listTerbang .item[data-i="' + j + '"] [data-f="' + (fj.maskapai ? "idPenerbangan" : "maskapai") + '"]');
      if (kurang) { kurang.scrollIntoView({ block: "center" }); kurang.focus({ preventScroll: true }); }
      return;
    }
    if (pulang === true) {
      var isi = state.penerbangan.filter(function (f) { return f.maskapai; });
      isi.slice().reverse().slice(0, sisa).forEach(function (f, k) {
        var nf = newFlight();
        nf.kelas = f.kelas;
        // maskapai pulang pertama hanya bila terbang dari bandara tujuan terakhir; sisanya diperiksa saat gilirannya (cekSambungan)
        if (k > 0 || terbangDari(f.maskapai, prev.ke)) { nf.maskapai = f.maskapai; nf.bagasi = f.bagasi; }
        state.penerbangan.push(nf);
      });
    }
    if (state.penerbangan.length === awal) {
      var nf2 = newFlight();
      // tanggal awal = tanggal tiba penerbangan sebelumnya (bisa +1 hari)
      if (prev) { nf2.kelas = prev.kelas; nf2.tanggal = prev.tanggal ? addDays(prev.tanggal, Number(prev.plusHari) || 0) : ""; }
      state.penerbangan.push(nf2);
    }
    renderFlights();
    var item = $('#listTerbang .item[data-i="' + awal + '"]');
    if (item) {
      item.scrollIntoView({ block: "nearest" });
      var target = $(pulang === true ? '[data-f="idPenerbangan"]' : '[data-f="maskapai"]', item) || $('[data-f="maskapai"]', item);
      target.focus({ preventScroll: true });
    }
    if (pulang === true && state.penerbangan.length - awal > 0) toast("Rute pulang ditambahkan. Pilih nomor penerbangan dan tanggalnya.");
    changed();
  }
  /** Muat ulang data master (mis. setelah menambah penerbangan di halaman Master pada tab lain). Isian nota tetap. */
  function muatUlangMaster(btn) {
    var item = btn.closest(".item"), i = item ? item.getAttribute("data-i") : null;
    btn.disabled = true;
    DB.loadMaster(null).then(function (m) {
      if (!m.maskapai || !m.bandara || !m.penerbangan) throw new Error("Data master tidak lengkap.");
      setMaster(m);
      renderFlights();
      renderPax();
      var fokus = i != null && $('#listTerbang .item[data-i="' + i + '"] select[data-f]');
      if (fokus) fokus.focus();
      var atas = $("#fMaskapaiAtas");
      atas.innerHTML = '<option value="">Otomatis dari Penerbangan 1</option>' + OPT.maskapai;
      atas.value = state.maskapaiAtas || "";
      schedule();
      toast("Daftar penerbangan dimuat ulang dari Master.");
    }).catch(function (e) {
      btn.disabled = false;
      toast("Daftar penerbangan gagal dimuat. " + DB.pesanGalat(e), true);
    });
  }

  /* ----------------------------------------------------------- penumpang */
  function paxHtml(p, i) {
    var id = "p" + i, n = i + 1, kode = rutePerMaskapai();
    function tiketField(k) {
      var m = IDX.maskapai[k] || {};
      return fieldHtml("No. tiket " + esc(k) + " <em>opsional</em>", id + "k" + k,
        '<input id="' + id + "k" + esc(k) + '" data-f="tiket" data-k="' + esc(k) + '" value="' + esc((p.tiket || {})[k] || "") +
        '" spellcheck="false" inputmode="numeric" placeholder="Contoh: ' + (m.prefix ? esc(m.prefix) + " " : "") + '5899282788">');
    }
    var baris = kode.length
      ? kode.map(function (k, j) { return '<div class="grid g-pax2">' + (j === 0 ? fieldHtml("Tipe", id + "t", selectHtml(id + "t", "tipe", simpleOptions(CFG.tipePenumpang), p.tipe)) : "<div></div>") + tiketField(k) + "</div>"; }).join("")
      : '<div class="grid g-pax2">' + fieldHtml("Tipe", id + "t", selectHtml(id + "t", "tipe", simpleOptions(CFG.tipePenumpang), p.tipe)) +
        fieldHtml("No. tiket <em>opsional</em>", id + "k", '<input id="' + id + 'k" disabled placeholder="Pilih maskapai dulu">') + "</div>";
    return '<div class="item" data-i="' + i + '">' +
      '<div class="item-head"><span class="item-title">Penumpang ' + n + "</span>" +
      (state.penumpang.length > 1 ? '<button type="button" class="icon-btn" data-act="hapus" aria-label="Hapus penumpang ' + n + '" title="Hapus">' + ICON_X + "</button>" : "") +
      "</div>" +
      '<div class="grid g-pax">' +
        fieldHtml("Sapaan", id + "s", selectHtml(id + "s", "sapaan", simpleOptions(CFG.sapaan, "–"), p.sapaan)) +
        fieldHtml("Nama penumpang", id + "n", inputHtml(id + "n", "nama", p.nama, 'placeholder="Contoh: MANIN/ROKAYAH BT ROHMAN MRS" autocapitalize="words"')) +
      "</div>" + baris +
    "</div>";
  }
  function renderPax() {
    var host = $("#listPax");
    host.innerHTML = state.penumpang.map(paxHtml).join("");
    applyValues(host);
    updateListButtons();
  }
  function onPax(el) {
    var item = el.closest(".item"), key = el.getAttribute("data-f");
    if (!item || !key) return;
    var p = state.penumpang[Number(item.getAttribute("data-i"))];
    if (key === "tiket") {
      var k = el.getAttribute("data-k"), v = el.value.replace(/[^0-9 -]/g, "");
      p.tiket = p.tiket && typeof p.tiket === "object" ? p.tiket : {};
      p.tiket[k] = v;
      if (el.value !== v) el.value = v;
    } else p[key] = el.value;
    if (key === "sapaan") {
      var t = TIPE_DARI_SAPAAN[el.value];
      if (t && CFG.tipePenumpang.indexOf(t) >= 0) { p.tipe = t; $('[data-f="tipe"]', item).value = t; }
    }
    clearInvalid(el);
    changed();
  }
  function addPax() {
    if (state.penumpang.length >= MAX_P) return;
    state.penumpang.push(newPax());
    renderPax();
    var item = $('#listPax .item[data-i="' + (state.penumpang.length - 1) + '"]');
    if (item) { item.scrollIntoView({ block: "nearest" }); $('[data-f="nama"]', item).focus({ preventScroll: true }); }
    changed();
  }

  function updateListButtons() {
    var fullF = state.penerbangan.length >= MAX_F, fullP = state.penumpang.length >= MAX_P;
    $("#btnTambahTerbang").disabled = fullF;
    $("#btnRutePulang").disabled = fullF;
    $("#btnTambahPax").disabled = fullP;
    $("#btnTambahTerbang").title = fullF ? "Maksimal " + MAX_F + " penerbangan per nota" : "";
    $("#btnTambahPax").title = fullP ? "Maksimal " + MAX_P + " penumpang per nota" : "";
  }

  /* ------------------------------------------------------- isian tetap */
  function fillStatic() {
    $("#fMaskapaiAtas").innerHTML = '<option value="">Otomatis dari Penerbangan 1</option>' + OPT.maskapai;
    $$("[data-bind]").forEach(function (inp) {
      var v = getPath(state, inp.getAttribute("data-bind"));
      inp.value = v == null ? "" : v;
    });
    $("#fNomor").value = state.nomor || "";
    $("#fKantorAtas").value = CFG.nota.kantorReservasi || "";
  }
  function onBind(inp) {
    var path = inp.getAttribute("data-bind"), v = inp.value;
    if (/^(pnr|maskapaiAtas|kantorAtas)$/.test(path)) v = v.toUpperCase();
    setPath(state, path, v);
    clearInvalid(inp);
    changed();
  }

  function clearInvalid(el) { if (el && el.getAttribute("aria-invalid")) el.removeAttribute("aria-invalid"); }
  function changed() { dirty = true; schedule(); }

  /* ----------------------------------------------------------- validasi */
  function validate() {
    var errs = [];
    function bad(el, msg) { if (el) el.setAttribute("aria-invalid", "true"); errs.push({ el: el, msg: msg }); }
    function q(kind, i, f) { return $("#" + kind + ' .item[data-i="' + i + '"] [data-f="' + f + '"]'); }

    // rute bersambung: semua penerbangan sampai yang terakhir terisi wajib lengkap (yang kosong di tengah memutus rute)
    var akhir = 0;
    state.penerbangan.forEach(function (f, i) { if (f.maskapai || f.idPenerbangan || f.tanggal) akhir = i; });
    state.penerbangan.forEach(function (f, i) {
      if (i > akhir) return;
      var n = " penerbangan " + (i + 1);
      var sb = state.penerbangan[i - 1];
      if (!f.maskapai) bad(q("listTerbang", i, "maskapai"), "maskapai" + n);
      else if (!f.nomor) bad(q("listTerbang", i, "idPenerbangan"), "nomor" + n);
      // wajib bersambung, kecuali nota lama yang memang tidak bersambung (lepas)
      else if (sb && sb.ke && f.dari && f.dari !== sb.ke && !f.lepas) bad(q("listTerbang", i, "idPenerbangan"), n.trim() + " harus berangkat dari " + sb.ke);
      if (!f.tanggal) bad(q("listTerbang", i, "tanggal"), "tanggal" + n);
      var prev = state.penerbangan[i - 1];
      if (prev && prev.tanggal && f.tanggal && f.tanggal < prev.tanggal) bad(q("listTerbang", i, "tanggal"), "tanggal" + n + " lebih awal dari penerbangan sebelumnya");
      // sambungan di bandara yang sama: jam lokal keduanya sama zonanya, jadi bisa dibandingkan langsung
      else if (prev && prev.ke && prev.ke === f.dari && prev.tanggal && f.tanggal && prev.tiba && f.berangkat) {
        var tibaSebelum = addDays(prev.tanggal, Number(prev.plusHari) || 0) + " " + prev.tiba;
        if (f.tanggal + " " + f.berangkat <= tibaSebelum) bad(q("listTerbang", i, "tanggal"), n.trim() + " berangkat sebelum penerbangan " + i + " tiba di " + f.dari);
      }
    });
    state.penumpang.forEach(function (p, i) {
      if (!String(p.nama).trim() && i > 0) return;
      if (!String(p.nama).trim()) bad(q("listPax", i, "nama"), "nama penumpang " + (i + 1));
    });
    return errs;
  }
  function showErrors(errs) {
    var names = errs.map(function (e) { return e.msg; });
    var text = names.slice(0, 3).join(", ") + (names.length > 3 ? ", dan " + (names.length - 3) + " lainnya" : "");
    toast("Periksa dulu: " + text + ".", true);
    document.body.classList.remove("preview-open");
    var first = errs[0] && errs[0].el;
    if (first) {
      first.scrollIntoView({ block: "center" });
      setTimeout(function () { first.focus({ preventScroll: true }); }, 60);
    }
  }

  /* ------------------------------------------------------------ pratinjau */
  function imagesInfo() {
    return assets.logo ? { logo: { url: assets.logo.url, width: assets.logo.width, height: assets.logo.height } } : null;
  }
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; render(); });
  }
  function render() {
    var d = D();
    var vm = E.buildViewModel(state, CFG, IDX);
    var images = imagesInfo();
    var edit = editing && !printing;
    var res = E.computeOps(vm, d.layout, d.measure, { editor: edit, images: images });
    $("#sheetOverlay").innerHTML = E.renderSvg(res.ops, { images: images });
    $("#sheetBoxes").innerHTML = edit ? boxesSvg(res.boxes) : "";
    updateSummary(vm);
  }
  function boxesSvg(boxes) {
    var out = "", selected = null;
    boxes.forEach(function (b) {
      var cls = "ebox" + (b.id === selId ? " on" : "") + (b.hidden ? " off" : "");
      out += '<rect class="' + cls + '" data-id="' + esc(b.id) + '" x="' + round1(b.x - 0.7) + '" y="' + round1(b.y - 0.6) +
        '" width="' + round1(b.w + 1.4) + '" height="' + round1(b.h + 1.2) + '" rx="0.6"/>';
      if (b.id === selId) selected = b;
    });
    if (selected) {
      var label = selected.label, size = 2.5, w = D().measure.width(label, size / E.MM_PER_PT, true) + 2;
      var lx = Math.max(0.5, Math.min(209.5 - w, selected.x - 0.7)), ly = selected.y - 4.4 < 0.5 ? selected.y + selected.h + 1 : selected.y - 4.4;
      out += '<rect class="elabel-bg" x="' + round1(lx) + '" y="' + round1(ly) + '" width="' + round1(w) + '" height="3.4" rx="0.6"/>' +
        '<text class="elabel" x="' + round1(lx + 1) + '" y="' + round1(ly + 2.45) + '">' + esc(label) + "</text>";
    }
    return out;
  }
  function updateSummary(vm) {
    $("#stubPax").textContent = vm.penumpang.length + " penumpang";
    var f = vm.penerbangan.filter(function (x) { return x.asal && x.tujuan; });
    var route = $("#stubRoute");
    if (!f.length) { route.className = "stub-route empty"; route.textContent = "Rute belum diisi"; return; }
    // ringkas rute: asal -> tujuan akhir, pulang-pergi bila kembali ke asal, plus kota transit
    var first = f[0], last = f[f.length - 1], pp = f.length > 1 && last.tujuan === first.asal;
    var nPergi = pp ? Math.ceil(f.length / 2) : f.length;
    var tujuan = f[nPergi - 1].tujuan;
    var transit = f.slice(0, nPergi - 1).map(function (x) { return x.tujuan; })
      .filter(function (k, i, a) { return k && k !== first.asal && k !== tujuan && a.indexOf(k) === i; });
    var info = [pp ? "pulang-pergi" : "", transit.length ? "via " + transit.join(", ") : ""].filter(Boolean).join(" ");
    route.className = "stub-route";
    route.innerHTML = "<span>" + esc(first.asal) + "</span>" + ICON_PLANE + "<span>" + esc(tujuan) + "</span>" +
      (info ? "<small>" + esc(info) + "</small>" : "");
  }

  function fitPaper() {
    var sc = $("#stageScroll"), cs = getComputedStyle(sc);
    var aw = sc.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var ah = sc.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    if (aw <= 0) return;
    var small = window.matchMedia("(max-width: 899px)").matches;
    var fit = small ? aw : Math.min(aw, ah * 210 / 297);
    var w = Math.max(220, fit * ZOOMS[zoomIdx]);
    $("#paper").style.setProperty("--paper-w", w + "px");
    $("#zoomVal").textContent = Math.round((w / (210 / 25.4 * 96)) * 100) + "%";
    $("#zoomOut").disabled = zoomIdx === 0;
    $("#zoomIn").disabled = zoomIdx === ZOOMS.length - 1;
  }

  function setBackground() {
    var d = D(), url = d.test ? d.test.url : d.previewUrl;
    var bg = $("#sheetBg");
    if (url) bg.setAttribute("href", url); else bg.removeAttribute("href");
    $("#sheet").classList.toggle("mono", d.mono);
    var note = $("#stageNote");
    note.textContent = d.test ? "Master uji coba (sementara)" : "Pratinjau desain " + d.nama.toLowerCase();
    note.classList.toggle("test", !!d.test);
    $("#btnMasterAsli").hidden = !d.test;
  }

  /* ---------------------------------------------------------- pilihan desain */
  function buildDesigns() {
    var list = CFG.desain && CFG.desain.length ? CFG.desain : [{
      id: "sederhana", nama: "E-Ticket", keterangan: "", master: null, font: { standar: "Courier", standarTebal: "Courier-Bold" },
      layout: "NOTA_LAYOUT_SEDERHANA", fileLayout: "layout-sederhana.js"
    }];
    list.forEach(function (c) {
      var src = window[c.layout];
      if (!src || !src.elemen) { console.warn("Posisi isian " + c.layout + " tidak ditemukan; desain " + c.id + " dilewati."); return; }
      var m = c.master || null, f = c.font || {};
      DS[c.id] = {
        id: c.id, cfg: c, nama: c.nama || c.id, keterangan: c.keterangan || "",
        asli: src, layout: clone(src), varName: c.layout, fileName: c.fileLayout || c.id + ".js",
        mono: !!f.standar, fonts: null, measure: null,
        masterFile: m && m.file ? m.file : "",
        previewUrl: m ? m.preview || (/\.(png|jpe?g)$/i.test(m.file || "") ? m.file : "") : "",
        masterPromise: null, test: null
      };
      DLIST.push(DS[c.id]);
    });
  }
  async function ensureFonts(d) {
    if (d.fonts) return;
    var f = d.cfg.font || {};
    if (f.standar) {
      d.fonts = { regular: new E.StandardFont(f.standar), bold: new E.StandardFont(f.standarTebal || f.standar) };
    } else {
      var b = await Promise.all([fetchBytes(f.regular), fetchBytes(f.bold || f.regular)]);
      d.fonts = { regular: new E.NotaFont(b[0]), bold: new E.NotaFont(b[1]) };
    }
    d.measure = E.makeMeasure(d.fonts);
  }
  function masterBytes(d) {
    if (d.test) return Promise.resolve(d.test.bytes);
    if (!d.masterFile) return Promise.resolve(null);
    if (!d.masterPromise) {
      d.masterPromise = fetchBytes(d.masterFile).catch(function (e) {
        d.masterPromise = null;
        throw new Error("Desain master tidak bisa dimuat (" + d.masterFile + "). " + e.message);
      });
    }
    return d.masterPromise;
  }
  function renderTabs() {
    var host = $("#desainTabs");
    host.hidden = DLIST.length < 2;
    host.innerHTML = DLIST.map(function (d) {
      var on = d.id === desainId;
      return '<button type="button" role="tab" aria-selected="' + on + '" data-desain="' + esc(d.id) + '">' +
        '<i class="thumb ' + (d.mono ? "thumb-mono" : "thumb-warna") + '" aria-hidden="true"></i>' +
        '<span class="tab-text"><strong>' + esc(d.nama) + "</strong><span>" + esc(d.keterangan) + "</span></span></button>";
    }).join("");
  }
  async function setDesain(id) {
    var d = DS[id];
    if (!d) return;
    try { await ensureFonts(d); }
    catch (e) { toast("Font desain " + d.nama + " tidak bisa dimuat. " + e.message, true); return; }
    desainId = id;
    try { localStorage.setItem(KUNCI_DESAIN, id); } catch (e) { /* penyimpanan browser tidak tersedia */ }
    selId = null;
    renderTabs();
    setBackground();
    renderEditorList();
    renderEditorSel();
    updateEditorTexts();
    schedule();
    masterBytes(d).catch(function () { /* ditampilkan saat unduh */ });
  }

  /* --------------------------------------------------------------- simpan */
  var saving = null;
  function updateTitle() {
    document.title = (state.nomor ? state.nomor + " – " : "") + "Nota Tiket Pesawat" + (CFG.profil.nama ? " – " + CFG.profil.nama : "");
  }
  /** Simpan ke database. Nota baru mendapat nomor urut harian. Mengembalikan true bila berhasil. */
  function simpan(diam) {
    // empty orderer = passenger 1 (individual buyers, e.g. copied notas)
    var p0 = state.penumpang[0] && String(state.penumpang[0].nama || "").trim();
    if (!String(state.pemesan.nama || "").trim() && p0) { state.pemesan.nama = p0; $("#fPemesan").value = p0; }
    var errs = validate();
    if (errs.length) { showErrors(errs); return Promise.resolve(false); }
    if (saving) return saving;
    var baru = !state.nomor;
    if (!baru && !dirty) return Promise.resolve(true);
    saving = DB.saveNota(stateToDoc(), state.nomor || null, CFG.nota.prefix).then(function (nomor) {
      state.nomor = nomor;
      $("#fNomor").value = nomor;
      history.replaceState(null, "", "?nota=" + encodeURIComponent(nomor));
      dirty = false;
      updateTitle();
      if (!diam || baru) toast((baru ? "Nota tersimpan dengan nomor " : "Perubahan tersimpan: ") + nomor);
      return true;
    }, function (e) {
      console.error(e);
      toast("Gagal menyimpan. " + DB.pesanGalat(e), true);
      return false;
    }).then(function (ok) { saving = null; return ok; });
    return saving;
  }
  async function onSimpan(btn) {
    setBusy(btn, true, "Menyimpan…");
    try { await simpan(false); } finally { setBusy(btn, false); }
  }

  /* ---------------------------------------------------------------- cetak */
  async function onPrint() {
    if (!editing && !(await simpan(true))) return;
    var vm = E.buildViewModel(state, CFG, IDX);
    printing = true;
    render();
    titleBefore = document.title;
    document.title = fileName(vm).replace(/\.pdf$/, "");
    window.print();
  }
  function afterPrint() {
    if (!printing) return;
    printing = false;
    if (titleBefore) document.title = titleBefore;
    schedule();
  }

  /* ---------------------------------------------------------------- PDF */
  function fileName(vm) {
    var base = (CFG.nota.namaFile || "Nota") + " " + (vm.nota.nomor || "") + (vm.pemesan.nama ? " - " + vm.pemesan.nama : "");
    return base.replace(/[\\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim() + ".pdf";
  }
  async function makePdf() {
    var d = D();
    await ensureFonts(d);
    var vm = E.buildViewModel(state, CFG, IDX);
    var res = E.computeOps(vm, d.layout, d.measure, { images: imagesInfo() });
    var master = await masterBytes(d);
    var bytes = await E.renderPdf(res.ops, {
      PDFLib: PDFLib,
      master: master ? { bytes: master } : null,
      pageMm: CFG.kertasMm || [210, 297],
      fonts: d.fonts,
      images: assets.logo ? { logo: { bytes: assets.logo.bytes } } : null,
      meta: {
        title: "Nota pembelian tiket " + (vm.nota.nomor || "") + (vm.pemesan.nama ? " - " + vm.pemesan.nama : ""),
        author: CFG.profil.nama, subject: "Nota pembelian tiket pesawat", creator: CFG.profil.website || "Nota Tiket"
      }
    });
    return { bytes: bytes, name: fileName(vm) };
  }
  function saveBlob(bytes, name, type) {
    var blob = new Blob([bytes], { type: type || "application/pdf" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name; a.rel = "noopener";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  }
  function setBusy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.textContent = label; btn.classList.add("busy"); btn.setAttribute("aria-busy", "true"); }
    else { btn.textContent = btn.dataset.label || btn.textContent; btn.classList.remove("busy"); btn.removeAttribute("aria-busy"); }
  }
  async function onDownload(btn) {
    setBusy(btn, true, "Menyimpan…");
    try {
      if (!editing && !(await simpan(true))) return;
      btn.textContent = "Membuat PDF…";
      var out = await makePdf();
      saveBlob(out.bytes, out.name);
      dirty = false;
      toast(editing ? "PDF uji posisi diunduh." : "PDF diunduh: " + out.name);
    } catch (e) {
      console.error(e);
      toast("PDF gagal dibuat. " + (e && e.message ? e.message : ""), true);
    } finally {
      setBusy(btn, false);
    }
  }
  function canShareFiles() {
    try {
      return !!(navigator.canShare && navigator.share &&
        navigator.canShare({ files: [new File(["x"], "x.pdf", { type: "application/pdf" })] }));
    } catch (e) { return false; }
  }
  async function onShare(btn) {
    setBusy(btn, true, "Menyiapkan…");
    try {
      if (!(await simpan(true))) return;
      var out = await makePdf();
      var file = new File([out.bytes], out.name, { type: "application/pdf" });
      await navigator.share({ files: [file], title: out.name.replace(/\.pdf$/, "") });
      dirty = false;
    } catch (e) {
      if (!e || e.name !== "AbortError") { console.error(e); toast("Gagal membagikan PDF. Coba tombol Unduh PDF.", true); }
    } finally {
      setBusy(btn, false);
    }
  }

  /* ----------------------------------------------------- mode atur posisi */
  function findEl(id) { return D().layout.elemen.filter(function (e) { return e.id === id; })[0]; }
  function setEditing(on) {
    editing = on;
    document.body.classList.toggle("editing", on);
    $("#notaForm").hidden = on;
    $("#editor").hidden = !on;
    $("#btnAtur").setAttribute("aria-pressed", on ? "true" : "false");
    if (!on) selId = null;
    renderEditorList();
    renderEditorSel();
    schedule();
  }
  function selectEl(id) {
    selId = id;
    renderEditorList();
    renderEditorSel();
    var li = $('#editorList li[data-id="' + id + '"]');
    if (li) li.scrollIntoView({ block: "nearest" });
    schedule();
  }
  function updateEditorTexts() {
    var d = D();
    $("#editorDesain").textContent = d.nama;
    $$(".editor-file").forEach(function (n) { n.textContent = d.fileName; });
    $("#btnUnduhLayout").textContent = "Unduh " + d.fileName;
  }
  function renderEditorList() {
    if (!editing) return;
    $("#editorList").innerHTML = D().layout.elemen.map(function (el) {
      return '<li data-id="' + esc(el.id) + '" class="' + (el.id === selId ? "on" : "") + (el.sembunyi ? " off" : "") + '">' +
        '<input type="checkbox"' + (el.sembunyi ? "" : " checked") + ' aria-label="Tampilkan ' + esc(el.label || el.id) + '">' +
        '<button type="button">' + esc(el.label || el.id) + "</button></li>";
    }).join("");
  }
  function numField(label, key, val) {
    return '<div class="field"><label for="es-' + key + '">' + label + '</label><input id="es-' + key + '" type="number" step="0.1" inputmode="decimal" data-k="' + key + '" value="' + round1(val) + '"></div>';
  }
  function renderEditorSel() {
    var host = $("#editorSel"), el = findEl(selId);
    if (!editing) return;
    if (!el) { host.innerHTML = '<p class="muted">Klik kotak di pratinjau atau pilih dari daftar isian.</p>'; return; }
    var withSize = /^(teks|paragraf|daftar|stempel)$/.test(el.tipe), withWH = el.tipe === "logo";
    host.innerHTML = "<strong>" + esc(el.label || el.id) + '</strong><div class="grid">' +
      numField("X (mm)", "x", el.x) + numField("Y (mm)", "y", el.y) +
      (withSize ? numField("Huruf (pt)", "ukuran", el.ukuran || 8) : "") +
      (withWH ? numField("Lebar (mm)", "w", el.w) + numField("Tinggi (mm)", "h", el.h) : "") + "</div>";
  }
  function syncSelInputs(el) {
    ["x", "y"].forEach(function (k) {
      var inp = $("#es-" + k);
      if (inp && document.activeElement !== inp) inp.value = round1(el[k]);
    });
  }
  function svgPoint(evt) {
    var svg = $("#sheet"), pt = svg.createSVGPoint();
    pt.x = evt.clientX; pt.y = evt.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }
  function layoutSource() {
    var d = D(), lay = d.layout;
    var rows = lay.elemen.map(function (el) {
      if (!el.kolom) return "    " + JSON.stringify(el);
      var head = Object.assign({}, el);
      delete head.kolom;
      return "    " + JSON.stringify(head).slice(0, -1) + ',\n      "kolom": [\n' +
        el.kolom.map(function (c) { return "        " + JSON.stringify(c); }).join(",\n") + "\n      ] }";
    });
    var extra = Object.keys(lay).filter(function (k) { return k !== "elemen"; })
      .map(function (k) { return "  " + k + ": " + JSON.stringify(lay[k]) + ",\n"; }).join("");
    return "/* Posisi isian desain " + d.nama + ". Dibuat lewat mode \"Atur posisi\" pada " + new Date().toLocaleString("id-ID") + ".\n" +
      "   Satuan milimeter dari pojok kiri-atas A4 (210 x 297); y teks = garis dasar huruf; ukuran huruf dalam pt. */\n\n" +
      "window." + d.varName + " = {\n" + extra + "  elemen: [\n" + rows.join(",\n") + "\n  ]\n};\n";
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (res, rej) {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      ta.remove();
      if (ok) res(); else rej(new Error("Salin tidak didukung"));
    });
  }

  /* --------------------------------------------------------------- event */
  function resetForm(next) {
    state = next;
    renderFlights();
    renderPax();
    fillStatic();
    $$("[aria-invalid]").forEach(clearInvalid);
    dirty = false;
    updateTitle();
    schedule();
  }

  function bindEvents() {
    var form = $("#notaForm");
    function onField(e) {
      var t = e.target;
      if (t.hasAttribute("data-bind")) return onBind(t);
      if (t.closest("#listTerbang")) return onFlight(t);
      if (t.closest("#listPax")) return onPax(t);
    }
    form.addEventListener("input", onField);
    form.addEventListener("change", function (e) { if (e.target.tagName === "SELECT") onField(e); });
    form.addEventListener("submit", function (e) { e.preventDefault(); });

    $("#listTerbang").addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]");
      if (!b) return;
      var act = b.getAttribute("data-act");
      if (act === "muat-master") { muatUlangMaster(b); return; }
      var i = Number(b.closest(".item").getAttribute("data-i"));
      if (act === "hapus") { state.penerbangan.splice(i, 1); renderFlights(); renderPax(); changed(); }
    });
    $("#listPax").addEventListener("click", function (e) {
      var b = e.target.closest('[data-act="hapus"]');
      if (!b) return;
      state.penumpang.splice(Number(b.closest(".item").getAttribute("data-i")), 1);
      renderPax();
      changed();
    });
    $("#btnTambahTerbang").addEventListener("click", function () { addFlight(false); });
    $("#btnRutePulang").addEventListener("click", function () { addFlight(true); });
    $("#btnTambahPax").addEventListener("click", addPax);

    $("#btnNotaBaru").addEventListener("click", function () {
      if (dirty && hasData() && !window.confirm("Perubahan nota ini belum disimpan. Tetap buat nota baru?")) return;
      history.replaceState(null, "", location.pathname);
      resetForm(freshState());
    });
    $("#btnSimpan").addEventListener("click", function () { onSimpan(this); });
    $("#btnSimpanSm").addEventListener("click", function () { onSimpan(this); });

    $("#btnUnduh").addEventListener("click", function () { onDownload(this); });
    $("#btnUnduhSm").addEventListener("click", function () { onDownload(this); });
    $("#btnBagikan").addEventListener("click", function () { onShare(this); });
    $("#btnBagikanSm").addEventListener("click", function () { onShare(this); });

    // pratinjau di layar kecil
    $("#btnPratinjau").addEventListener("click", function () { document.body.classList.add("preview-open"); fitPaper(); });
    $("#btnTutup").addEventListener("click", function () { document.body.classList.remove("preview-open"); });
    $("#zoomIn").addEventListener("click", function () { zoomIdx = Math.min(ZOOMS.length - 1, zoomIdx + 1); fitPaper(); });
    $("#zoomOut").addEventListener("click", function () { zoomIdx = Math.max(0, zoomIdx - 1); fitPaper(); });
    var resizeQueued = false;
    window.addEventListener("resize", function () {
      if (resizeQueued) return;
      resizeQueued = true;
      requestAnimationFrame(function () { resizeQueued = false; fitPaper(); });
    });

    // atur posisi
    $("#btnAtur").addEventListener("click", function () { setEditing(!editing); });
    $("#btnSelesaiAtur").addEventListener("click", function () { setEditing(false); });
    $("#editorList").addEventListener("click", function (e) {
      var li = e.target.closest("li");
      if (li && e.target.tagName === "BUTTON") selectEl(li.getAttribute("data-id"));
    });
    $("#editorList").addEventListener("change", function (e) {
      var li = e.target.closest("li"), el = li && findEl(li.getAttribute("data-id"));
      if (!el) return;
      if (e.target.checked) delete el.sembunyi; else el.sembunyi = true;
      li.classList.toggle("off", !!el.sembunyi);
      schedule();
    });
    $("#editorSel").addEventListener("input", function (e) {
      var k = e.target.getAttribute("data-k"), el = findEl(selId), v = parseFloat(e.target.value);
      if (!k || !el || !isFinite(v)) return;
      el[k] = round1(v);
      schedule();
    });
    var sheet = $("#sheet");
    sheet.addEventListener("pointerdown", function (e) {
      if (!editing) return;
      var box = e.target.closest ? e.target.closest(".ebox") : null;
      if (!box) return;
      var el = findEl(box.getAttribute("data-id"));
      if (!el) return;
      if (selId !== el.id) selectEl(el.id);
      var p = svgPoint(e);
      drag = { id: el.id, sx: p.x, sy: p.y, ox: el.x, oy: el.y, pid: e.pointerId };
      sheet.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    sheet.addEventListener("pointermove", function (e) {
      if (!drag || e.pointerId !== drag.pid) return;
      var p = svgPoint(e), el = findEl(drag.id);
      el.x = round1(drag.ox + p.x - drag.sx);
      el.y = round1(drag.oy + p.y - drag.sy);
      syncSelInputs(el);
      schedule();
    });
    function endDrag(e) { if (drag && e.pointerId === drag.pid) drag = null; }
    sheet.addEventListener("pointerup", endDrag);
    sheet.addEventListener("pointercancel", endDrag);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && document.body.classList.contains("preview-open")) { document.body.classList.remove("preview-open"); return; }
      if (!editing || !selId) return;
      var tag = document.activeElement ? document.activeElement.tagName : "";
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      var step = e.shiftKey ? 2 : 0.5, dx = 0, dy = 0;
      if (e.key === "ArrowLeft") dx = -step; else if (e.key === "ArrowRight") dx = step;
      else if (e.key === "ArrowUp") dy = -step; else if (e.key === "ArrowDown") dy = step;
      else return;
      e.preventDefault();
      var el = findEl(selId);
      el.x = round1(el.x + dx); el.y = round1(el.y + dy);
      syncSelInputs(el);
      schedule();
    });
    $("#btnUnduhLayout").addEventListener("click", function () {
      var f = D().fileName;
      saveBlob(new TextEncoder().encode(layoutSource()), f, "text/javascript");
      toast(f + " diunduh. Ganti file " + f + " di repositori dengan file ini.");
    });
    $("#btnSalinLayout").addEventListener("click", function () {
      var f = D().fileName;
      copyText(layoutSource()).then(function () { toast("Kode disalin. Tempel menggantikan seluruh isi " + f + "."); },
        function () { toast("Tidak bisa menyalin otomatis. Pakai tombol Unduh " + f + ".", true); });
    });
    $("#btnResetLayout").addEventListener("click", function () {
      var d = D();
      if (!window.confirm("Kembalikan semua posisi ke isi " + d.fileName + " yang sedang terpasang?")) return;
      d.layout = clone(d.asli);
      selId = null;
      renderEditorList(); renderEditorSel(); schedule();
    });
    $("#fileMaster").addEventListener("change", async function (e) {
      var file = e.target.files && e.target.files[0], d = D();
      e.target.value = "";
      if (!file) return;
      var bytes = new Uint8Array(await file.arrayBuffer()), type = E.sniff(bytes);
      if (type !== "png" && type !== "jpg") { toast("Pilih gambar PNG atau JPG.", true); return; }
      if (d.test) URL.revokeObjectURL(d.test.url);
      var url = URL.createObjectURL(file);
      d.test = { url: url, bytes: bytes };
      setBackground();
      try {
        var s = await imageSize(url);
        if (Math.abs(s.h / s.w - 297 / 210) > 0.03) toast("Ukuran gambar bukan A4 tegak (210 x 297). Hasilnya bisa tampak melar.", true);
        else if (s.w < 1200) toast("Resolusi gambar rendah (" + s.w + " px). Untuk cetak, ekspor minimal 1654 x 2339 px.", true);
      } catch (err) { /* abaikan */ }
    });
    $("#btnMasterAsli").addEventListener("click", function () {
      var d = D();
      if (d.test) URL.revokeObjectURL(d.test.url);
      d.test = null;
      setBackground();
    });

    // pilihan desain & cetak
    $("#desainTabs").addEventListener("click", function (e) {
      var b = e.target.closest("[data-desain]");
      if (b && b.getAttribute("data-desain") !== desainId) setDesain(b.getAttribute("data-desain"));
    });
    $("#btnCetak").addEventListener("click", onPrint);
    $("#btnCetakSm").addEventListener("click", onPrint);
    window.addEventListener("afterprint", afterPrint);

    window.addEventListener("beforeunload", function (e) {
      if (dirty && hasData()) { e.preventDefault(); e.returnValue = ""; }
    });
  }

  /* ---------------------------------------------------------------- mulai */
  function fatal(title, message) { var e = new Error(message); e.title = title; return e; }
  function showFatal(err) {
    console.error(err);
    var boot = $("#boot");
    boot.classList.remove("done");
    boot.innerHTML = '<div class="fatal"><h1>' + esc(err.title || "Aplikasi belum bisa dibuka") + "</h1><p>" + esc(err.message || String(err)) + "</p></div>";
  }

  async function boot() {
    if (!CFG || !E || !PDFLib) {
      throw fatal("File aplikasi tidak lengkap", "Pastikan config.js, layout-sederhana.js, assets/engine.js, dan vendor/pdf-lib.min.js ikut terunggah ke repositori.");
    }
    if (location.protocol === "file:") {
      throw fatal("Buka lewat alamat web", "Aplikasi ini perlu dibuka lewat alamat situsnya (misalnya https://" + (CFG.profil.website || "tiket.zasha.online") +
        ") atau server lokal. Membuka index.html langsung dari folder tidak bisa memuat font dan desain master.");
    }
    IDX = E.indexConfig(CFG);
    buildDesigns();
    if (!DLIST.length) throw fatal("Posisi isian tidak ditemukan", "File layout-sederhana.js belum terunggah atau rusak.");
    // batas baris form = baris tersedikit di antara semua desain
    function tableMax(src, fallback) {
      return DLIST.reduce(function (mx, d) {
        var t = d.layout.elemen.filter(function (e) { return e.tipe === "tabel" && e.sumber === src; })[0];
        return t && t.maksBaris ? Math.min(mx, t.maksBaris) : mx;
      }, fallback);
    }
    MAX_F = Math.max(1, tableMax("penerbangan", CFG.nota.maksPenerbangan || 4));
    MAX_P = Math.max(1, CFG.nota.maksPenumpang || 8);

    var desainSimpan = "";
    try { desainSimpan = localStorage.getItem(KUNCI_DESAIN) || ""; } catch (e) { /* abaikan */ }
    desainId = DS[desainSimpan] ? desainSimpan : DS[CFG.desainAwal] ? CFG.desainAwal : DLIST[0].id;
    await ensureFonts(D()).catch(function (e) {
      throw fatal("Font tidak bisa dimuat", e.message + ". Periksa folder fonts/ dan pengaturan font di config.js.");
    });
    masterBytes(D()).catch(function () { /* ditampilkan saat unduh */ });

    if (CFG.profil.logo) {
      try {
        var lb = await fetchBytes(CFG.profil.logo), lt = E.sniff(lb);
        if (lt === "png" || lt === "jpg") {
          var url = URL.createObjectURL(new Blob([lb], { type: lt === "png" ? "image/png" : "image/jpeg" }));
          var d = await imageSize(url);
          assets.logo = { bytes: lb, url: url, width: d.w, height: d.h };
        }
      } catch (e) { console.warn("Logo tidak bisa dimuat:", e); }
    }
    if (document.fonts && document.fonts.load) {
      try { await Promise.all([document.fonts.load('400 12px "Poppins Nota"'), document.fonts.load('700 12px "Poppins Nota"')]); } catch (e) { /* lanjut */ }
    }

    $("#brandName").textContent = CFG.profil.nama || "Nota tiket";

    // tunggu login Google + data master, lalu buka nota dari ?nota=... bila ada
    var ctx = await new Promise(function (res) { window.NotaGate.start(res); });
    DB = ctx.db;
    setMaster(ctx.master);
    state = freshState();
    var qs = new URLSearchParams(location.search), minta = qs.get("nota"), salin = qs.get("salin");
    var salinOk = false;
    if (minta) {
      try {
        var d0 = await DB.getNota(minta);
        if (d0) state = stateFromDoc(d0);
        else toast("Nota " + minta + " tidak ditemukan. Membuat nota baru.", true);
      } catch (e) { toast("Nota " + minta + " gagal dibuka. " + DB.pesanGalat(e), true); }
    } else if (salin) {
      // ?salin= is consumed once so a reload does not copy again
      history.replaceState(null, "", location.pathname);
      try {
        var d1 = await DB.getNota(salin);
        if (d1) { state = salinState(d1, salin); salinOk = true; }
        else toast("Nota " + salin + " tidak ditemukan.", true);
      } catch (e) { toast("Nota " + salin + " gagal disalin. " + DB.pesanGalat(e), true); }
    }
    updateTitle();
    renderFlights();
    renderPax();
    fillStatic();
    renderTabs();
    setBackground();
    updateEditorTexts();
    bindEvents();
    var shareOk = canShareFiles();
    $("#btnBagikan").hidden = !shareOk;
    $("#btnBagikanSm").hidden = !shareOk;
    $("#boot").classList.add("done");
    fitPaper();
    render();
    if (salinOk) {
      dirty = true;
      toast("Salinan dari " + state.salinanDari + ". Isi nama penumpang, lalu Simpan untuk nomor baru.");
      var nama = $('#listPax .item[data-i="0"] [data-f="nama"]');
      if (nama) { nama.scrollIntoView({ block: "center" }); nama.focus({ preventScroll: true }); }
    }
  }

  boot().catch(showFatal);
})();

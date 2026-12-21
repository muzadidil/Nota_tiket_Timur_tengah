/* ==========================================================================
   Nota Tiket — pintu masuk bersama (login Google + muat data master)
   Dipakai index.html, riwayat.html, master.html.
   NotaGate.start(function (ctx) { ... })  ctx = { db, user, master }
   ========================================================================== */
(function () {
  "use strict";

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = src; s.onload = res; s.onerror = function () { rej(new Error("Tidak bisa memuat " + src)); };
      document.head.appendChild(s);
    });
  }

  var box;
  function overlay(html) {
    if (!box) {
      box = document.createElement("div");
      box.className = "gate";
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-modal", "true");
      document.body.appendChild(box);
    }
    box.hidden = false;
    box.innerHTML = '<div class="gate-card"><div class="gate-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M22.6 12C22.6 11.2 21.8 10.9 20.6 10.9L15.2 10.9L9.6 3.4L7.4 3.4L10.4 10.9L5.4 10.9L3.4 7.6L1.9 7.6L2.9 11.3L1.4 12L2.9 12.7L1.9 16.4L3.4 16.4L5.4 13.1L10.4 13.1L7.4 20.6L9.6 20.6L15.2 13.1L20.6 13.1C21.8 13.1 22.6 12.8 22.6 12Z"/></svg></div>' + html + "</div>";
    var boot = document.getElementById("boot");
    if (boot) boot.classList.add("done");
  }
  function hide() { if (box) box.hidden = true; }

  /** masukkan data master-tambahan.js yang belum pernah dimasukkan (sekali saja per baris) */
  function terapkanTambahan(db, master) {
    return loadScript("master-tambahan.js?v=20261219a").then(function () {
      var T = window.NOTA_MASTER_TAMBAHAN || {}, dipakaiSemua = master.tambahanDipakai || {};
      var jalan = Promise.resolve();
      ["maskapai", "bandara", "penerbangan"].forEach(function (k) {
        var kunci = function (x) { return k === "penerbangan" ? x.id : x.kode; };
        var dipakai = dipakaiSemua[k] || [];
        var baru = (T[k] || []).filter(function (x) { return dipakai.indexOf(kunci(x)) < 0; });
        if (!baru.length) return;
        var ada = (master[k] || []).map(kunci);
        var daftar = (master[k] || []).concat(baru.filter(function (x) { return ada.indexOf(kunci(x)) < 0; }));
        jalan = jalan.then(function () {
          return db.saveMaster(k, daftar, dipakai.concat(baru.map(kunci))).then(function () { master[k] = daftar; });
        });
      });
      return jalan;
    }).catch(function (e) {
      console.warn("Data master tambahan belum dimasukkan:", e); // aplikasi tetap jalan; dicoba lagi saat dibuka berikutnya
    }).then(function () { return master; });
  }

  var started = false;

  function start(onReady) {
    if (started) return;
    started = true;
    overlay("<h1>Nota tiket</h1><p>Menghubungkan&hellip;</p>");
    var lambat = setTimeout(function () {
      overlay("<h1>Belum tersambung</h1><p>Layanan login/database belum termuat. Periksa koneksi internet, lalu muat ulang halaman.</p>" +
        '<div class="gate-btns"><button type="button" class="btn btn-primary" onclick="location.reload()">Muat ulang</button></div>');
    }, 20000);
    (window.notaDBReady || Promise.reject(new Error("firebase.js tidak termuat"))).then(function (db) {
      clearTimeout(lambat);
      var jalan = false;
      db.onAuth(function (user) {
        if (!user) { showLogin(db, ""); return; }
        if (jalan) return;
        jalan = true;
        overlay("<h1>Nota tiket</h1><p>Memuat data master&hellip;</p>");
        db.loadMaster(null).then(function (m) {
          var kurang = ["maskapai", "bandara", "penerbangan"].filter(function (k) { return !m[k]; });
          if (!kurang.length) return m;
          // pertama kali: isi database dari data riset bawaan
          return loadScript("master-seed.js?v=20261129").then(function () { return db.loadMaster(window.NOTA_MASTER_SEED); });
        }).then(function (master) {
          return terapkanTambahan(db, master);
        }).then(function (master) {
          hide();
          onReady({ db: db, user: user, master: master });
        }).catch(function (e) {
          jalan = false;
          console.error(e);
          overlay("<h1>Belum bisa membuka data</h1><p>" + esc(db.pesanGalat(e)) + '</p><p class="gate-who">Masuk sebagai ' + esc(user.email) + '</p>' +
            '<div class="gate-btns"><button type="button" class="btn btn-primary" data-gate="ulang">Coba lagi</button>' +
            '<button type="button" class="btn btn-ghost" data-gate="keluar">Ganti akun</button></div>');
          box.querySelector('[data-gate="ulang"]').onclick = function () { location.reload(); };
          box.querySelector('[data-gate="keluar"]').onclick = function () { db.logout(); };
        });
      });
    }).catch(function (e) {
      overlay("<h1>Aplikasi belum bisa dibuka</h1><p>" + esc(e.message || e) + "</p><p>Periksa koneksi internet lalu muat ulang halaman.</p>");
    });
  }

  function showLogin(db, msg) {
    overlay("<h1>Masuk</h1><p>Data nota tersimpan di akun Google admin. Masuk untuk melanjutkan.</p>" +
      (msg ? '<p class="gate-err">' + esc(msg) + "</p>" : "") +
      '<div class="gate-btns"><button type="button" class="btn btn-primary" data-gate="masuk">Masuk dengan Google</button></div>');
    box.querySelector('[data-gate="masuk"]').onclick = function () {
      this.disabled = true;
      db.login().catch(function (e) { showLogin(db, db.pesanGalat(e)); });
    };
  }

  window.NotaGate = { start: start, esc: esc };
})();

/* ==========================================================================
   Nota Tiket — penyimpanan di Firebase (login Google + Firestore)
   --------------------------------------------------------------------------
   Koleksi:
     master/maskapai, master/bandara, master/penerbangan  -> { daftar: [...] }
     nota/{nomor}                                          -> isian nota
   Akses dibatasi Rules Firestore (hanya email admin yang diizinkan).
   apiKey web Firebase memang boleh publik; yang melindungi data adalah Rules.
   ========================================================================== */
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, getDoc, setDoc, deleteDoc, collection, query, where, orderBy, limit, getDocs, runTransaction, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyB88-TlCjfQJ7BspxpvkRUm6rR1cyptSDw",
  authDomain: "nota-tiket-timur-tengah.firebaseapp.com",
  projectId: "nota-tiket-timur-tengah",
  storageBucket: "nota-tiket-timur-tengah.firebasestorage.app",
  messagingSenderId: "761500559726",
  appId: "1:761500559726:web:7b37ada3418fe914a5397f"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});

const BAGIAN_MASTER = ["maskapai", "bandara", "penerbangan"];

function pesanGalat(e) {
  const code = (e && e.code) || "";
  if (code === "permission-denied") return "Akun ini tidak punya izin membuka data nota. Masuk dengan akun admin.";
  if (code === "unavailable") return "Tidak ada koneksi internet. Coba lagi setelah tersambung.";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return "Login dibatalkan.";
  if (code === "auth/network-request-failed") return "Login gagal karena koneksi internet.";
  if (code === "auth/unauthorized-domain") return "Domain ini belum diizinkan di Firebase (Authorized domains).";
  return (e && e.message) || String(e);
}

function pad2(n) { return (n < 10 ? "0" : "") + n; }
/** "2026-11-29" -> "261129" */
function hariKode(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if (!m) throw new Error("Tanggal nota belum diisi.");
  return m[1].slice(2) + m[2] + m[3];
}
function bersihkan(o) {
  // Firestore menolak nilai undefined
  return JSON.parse(JSON.stringify(o));
}

const api = {
  pesanGalat,

  /** cb(user|null) dipanggil setiap status login berubah */
  onAuth(cb) { return onAuthStateChanged(auth, cb); },
  user() { return auth.currentUser; },

  async login() {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    try {
      await signInWithPopup(auth, provider);
    } catch (e) {
      if (e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment")) {
        await signInWithRedirect(auth, provider);
        return;
      }
      throw e;
    }
  },
  logout() { return signOut(auth); },

  /**
   * Muat data master. Bila belum ada di database (pertama kali), isi dari data
   * riset bawaan (master-seed.js) lalu simpan.
   */
  async loadMaster(seed) {
    const out = {};
    const kosong = [];
    out.tambahanDipakai = {};
    for (const k of BAGIAN_MASTER) {
      const snap = await getDoc(doc(db, "master", k));
      if (snap.exists()) {
        out[k] = snap.data().daftar || [];
        out.tambahanDipakai[k] = snap.data().tambahanDipakai || [];
      } else kosong.push(k);
    }
    if (kosong.length && seed) {
      for (const k of kosong) {
        out[k] = seed[k] || [];
        await setDoc(doc(db, "master", k), {
          daftar: bersihkan(out[k]), versiRiset: seed.versi || "", diubah: serverTimestamp()
        });
      }
    }
    return out;
  },

  /** tambahanDipakai (opsional): kunci data dari master-tambahan.js yang sudah pernah dimasukkan */
  async saveMaster(bagian, daftar, tambahanDipakai) {
    if (BAGIAN_MASTER.indexOf(bagian) < 0) throw new Error("Bagian master tidak dikenal: " + bagian);
    const isi = { daftar: bersihkan(daftar), diubah: serverTimestamp() };
    if (tambahanDipakai) isi.tambahanDipakai = tambahanDipakai;
    await setDoc(doc(db, "master", bagian), isi, { merge: true });
  },

  /**
   * Simpan nota. Tanpa nomor = nota baru: nomor dibuat urut per hari,
   * PREFIX-YYMMDD-NN (mis. ALF-261129-01). Mengembalikan nomor nota.
   */
  async saveNota(data, nomor, prefix) {
    const user = auth.currentUser;
    const isi = bersihkan(data);
    if (nomor) {
      isi.nomor = nomor;
      await setDoc(doc(db, "nota", nomor), Object.assign(isi, {
        diubah: serverTimestamp(), diubahOleh: user ? user.email : ""
      }), { merge: true });
      return nomor;
    }
    const hari = hariKode(isi.tanggal);
    const awal = (prefix || "ALF") + "-" + hari + "-";
    const ada = await getDocs(query(collection(db, "nota"), where("hari", "==", hari)));
    let maks = 0;
    ada.forEach((d) => {
      const n = parseInt(String(d.id).slice(awal.length), 10);
      if (String(d.id).indexOf(awal) === 0 && n > maks) maks = n;
    });
    for (let coba = 1; coba <= 5; coba++) {
      const id = awal + pad2(maks + coba);
      const ref = doc(db, "nota", id);
      try {
        await runTransaction(db, async (tx) => {
          const s = await tx.get(ref);
          if (s.exists()) throw Object.assign(new Error("dipakai"), { code: "nomor-dipakai" });
          tx.set(ref, Object.assign({}, isi, {
            nomor: id, hari: hari, dibuat: serverTimestamp(), diubah: serverTimestamp(),
            dibuatOleh: user ? user.email : "", diubahOleh: user ? user.email : ""
          }));
        });
        return id;
      } catch (e) {
        if (e && e.code === "nomor-dipakai") continue;
        throw e;
      }
    }
    throw new Error("Nomor nota tidak bisa dibuat. Coba simpan lagi.");
  },

  async getNota(nomor) {
    const snap = await getDoc(doc(db, "nota", nomor));
    return snap.exists() ? snap.data() : null;
  },

  /** Nota terbaru (urut waktu ubah), atau semua nota pada satu tanggal nota. */
  async listNota(opt) {
    opt = opt || {};
    const q = opt.tanggal
      ? query(collection(db, "nota"), where("tanggal", "==", opt.tanggal))
      : query(collection(db, "nota"), orderBy("diubah", "desc"), limit(opt.limit || 100));
    const snap = await getDocs(q);
    const rows = [];
    snap.forEach((d) => rows.push(Object.assign({ id: d.id }, d.data())));
    return rows;
  },

  deleteNota(nomor) { return deleteDoc(doc(db, "nota", nomor)); }
};

window.NotaDB = api;
if (window.__notaDBResolve) window.__notaDBResolve(api);

/*
 * PWA v33b — JEMBATAN: pengganti google.script.run untuk halaman yang dibuka dari GitHub Pages.
 *
 * Halaman aplikasi tetap memanggil google.script.run.withSuccessHandler(..).withFailureHandler(..).namaFungsi(args)
 * seperti di Apps Script. Jembatan ini meneruskan panggilan itu ke pintu API v33a (doPost {fn, args}) dan
 * memanggil handler dengan aturan yang sama:
 *   - berhasil  → withSuccessHandler(hasil, userObject)
 *   - galat server / jaringan → withFailureHandler(Error, userObject); tanpa handler → dicatat di console
 *   - handler dipanggil terpisah (setTimeout), sehingga galat di dalam handler tidak memicu failure handler
 *
 * Jembatan TIDAK menyimpan token atau data, TIDAK mencoba ulang sendiri, dan TIDAK menahan permintaan untuk
 * dikirim belakangan. Penyimpanan hanya berhasil bila server menjawab berhasil.
 *
 * Membutuhkan: window.PWA_CONFIG.execUrl (pwa-config.js) dan window.PWA_HALAMAN (disisipkan build).
 */
(function () {
  'use strict';
  var CFG = window.PWA_CONFIG || {};
  var URL_EXEC = CFG.execUrl || '';
  var HALAMAN = window.PWA_HALAMAN || '';
  var PESAN_JARINGAN = 'Tidak dapat menghubungi server. Periksa koneksi internet, lalu coba lagi.';

  var versiBedaDikabarkan = false;
  /** v33b-2: kabarkan putus/tersambung ke pita offline (pwa-tampilan.js) setiap panggilan; pita sendiri idempoten,
      sehingga selalu sesuai keadaan terakhir (juga setelah peristiwa online/offline dari browser). */
  function kabarJaringan(tersambung) {
    if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent(tersambung ? 'pwa-tersambung' : 'pwa-terputus'));
  }

  function galat(pesan) { var e = new Error(pesan); e.name = 'Error'; return e; }

  /** Kirim satu panggilan ke pintu API. keepalive hanya untuk panggilan tanpa handler (log, logout sebelum pindah halaman). */
  function kirim(fn, args, keepalive) {
    if (!URL_EXEC || /GANTI_DENGAN/.test(URL_EXEC)) return Promise.reject(galat('Alamat server (execUrl) belum diatur di pwa-config.js.'));
    var body;
    try { body = JSON.stringify({ fn: fn, args: args }); } catch (e) { return Promise.reject(galat('Data yang dikirim tidak dapat diproses: ' + e.message)); }
    var opsi = {
      method: 'POST', redirect: 'follow', cache: 'no-store', credentials: 'omit',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // tanpa header khusus → tanpa preflight CORS
      body: body
    };
    if (keepalive && body.length < 60000) opsi.keepalive = true;
    return fetch(URL_EXEC, opsi).then(function (r) {
      if (!r.ok) throw galat('Server menjawab HTTP ' + r.status + '. Coba lagi beberapa saat lagi.');
      return r.json().catch(function () { throw galat('Jawaban server tidak dapat dibaca. Coba lagi.'); });
    }, function () {
      kabarJaringan(false);
      throw galat(PESAN_JARINGAN);
    }).then(function (j) {
      if (!j || typeof j !== 'object' || typeof j.ok !== 'boolean') throw galat('Jawaban server tidak dikenali.');
      window.PWA_VERSI_BACKEND = j.versi || '';
      // v33b-2: versi backend berbeda dengan versi halaman PWA → beri tahu tampilan (sekali per halaman)
      if (j.versi && window.PWA_VERSI && j.versi !== window.PWA_VERSI && !versiBedaDikabarkan && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        versiBedaDikabarkan = true;
        window.dispatchEvent(new CustomEvent('pwa-versi-beda', { detail: { backend: j.versi, halaman: window.PWA_VERSI } }));
      }
      kabarJaringan(true);
      if (!j.ok) throw galat(j.galat || 'Permintaan ditolak server.');
      return j.hasil === undefined ? null : j.hasil;
    });
  }

  // ---- Info awal halaman (pengganti nilai <?= … ?> Apps Script) ----
  var infoJanji = null;
  function ambilInfo() {
    if (!infoJanji) {
      infoJanji = kirim('apiInfoPwa', [], false).then(function (info) {
        info = info || {};
        window.PWA_INFO = info;
        if (HALAMAN === 'index') window.SECURITY_TOKEN = info.tokenPublik || '';
        if (info.tanggalAcuanUmur) window.TANGGAL_ACUAN_UMUR = info.tanggalAcuanUmur;
        isiWaktuUpdate(info);
        return info;
      }, function (e) { infoJanji = null; throw e; }); // gagal → boleh dicoba lagi pada panggilan berikutnya
    }
    return infoJanji;
  }
  function isiWaktuUpdate(info) {
    var isi = function () {
      var el = document.querySelectorAll('[data-pwa="waktu-update"]');
      for (var i = 0; i < el.length; i++) el[i].textContent = info.waktuUpdate || '';
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', isi); else isi();
  }

  /**
   * Halaman login: token halaman (publik, per jam) didapat dari apiInfoPwa (±3 detik).
   * Bila tombol ditekan sebelum token tiba, payload berisi token "" → tunggu info lalu isi token itu saja.
   * Hanya untuk halaman login, hanya loginUser/doPostManual, hanya bila token benar-benar kosong.
   */
  function siapkanArgs(fn, args) {
    if (HALAMAN !== 'index' || (fn !== 'loginUser' && fn !== 'doPostManual') || typeof args[0] !== 'string') return Promise.resolve(args);
    var obj;
    try { obj = JSON.parse(args[0]); } catch (e) { return Promise.resolve(args); }
    if (!obj || typeof obj !== 'object' || obj.token !== '') return Promise.resolve(args);
    return ambilInfo().then(function (info) {
      obj.token = info.tokenPublik || '';
      return [JSON.stringify(obj)].concat(args.slice(1));
    });
  }

  function jadwal(fn, nilai, uo) { setTimeout(function () { fn(nilai, uo); }, 0); }
  function catatGagal(e) { if (window.console) console.error('[PWA] ' + ((e && e.message) || e)); }

  function panggil(fn, args, sukses, gagal, uo) {
    var tanpaHandler = !sukses && !gagal;
    // v33c: kartu pindai menggambar QR dari alamat PWA (apiInfoPwa.pwaUrl). Tampilkan hasil baru setelah info tiba atau gagal (maks 8 dtk).
    var tungguInfo = fn === 'getAsetPublikById' ? Promise.race([ambilInfo().then(function () {}, function () {}), new Promise(function (r) { setTimeout(r, 8000); })]) : null;
    siapkanArgs(fn, args).then(function (a) { return kirim(fn, a, tanpaHandler); }).then(function (hasil) {
      return tungguInfo ? tungguInfo.then(function () { return hasil; }) : hasil;
    }).then(function (hasil) {
      if (sukses) jadwal(sukses, hasil, uo);
    }, function (e) {
      jadwal(gagal || catatGagal, e instanceof Error ? e : galat(String(e)), uo);
    });
  }

  function buatRunner(sukses, gagal, uo) {
    var dasar = {
      withSuccessHandler: function (f) { return buatRunner(f, gagal, uo); },
      withFailureHandler: function (f) { return buatRunner(sukses, f, uo); },
      withUserObject: function (o) { return buatRunner(sukses, gagal, o); }
    };
    return new Proxy(dasar, {
      get: function (t, nama) {
        if (Object.prototype.hasOwnProperty.call(t, nama)) return t[nama];
        if (typeof nama !== 'string' || nama === 'then' || nama === 'toJSON') return undefined;
        return function () { panggil(nama, Array.prototype.slice.call(arguments), sukses, gagal, uo); };
      }
    });
  }

  window.google = window.google || {};
  window.google.script = { run: buatRunner(null, null, undefined) };
  window.PWA_JEMBATAN = { versi: '33c', ambilInfo: ambilInfo };
  ambilInfo().catch(function (e) { catatGagal(e); });
})();

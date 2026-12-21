/*
 * PWA v33b-2 — TAMPILAN PWA: service worker, pita offline, pemberitahuan versi baru, tombol "Pasang aplikasi".
 *
 * Hanya dimuat di halaman PWA (GitHub Pages), tidak pernah di Apps Script. Elemen yang dibuat memakai id berawalan
 * "pwa-" sehingga tidak bertabrakan dengan id/elemen yang dipakai kode aplikasi. Tidak menyimpan data apa pun.
 *   - Pita offline : muncul saat browser offline atau panggilan server gagal karena jaringan; hilang saat tersambung.
 *   - Versi baru   : service worker baru dipasang di latar, TIDAK langsung mengambil alih (X5). Muncul pemberitahuan
 *                    dengan tombol "Muat ulang" agar form yang sedang diisi tidak hilang tiba-tiba.
 *                    Juga muncul bila versi backend (jawaban API) berbeda dengan versi halaman ini.
 *   - Pasang       : hanya di halaman login, hanya bila browser menawarkan (beforeinstallprompt) dan belum terpasang.
 */
(function () {
  'use strict';
  var HALAMAN = window.PWA_HALAMAN || '';
  var PESAN_OFFLINE = 'Tidak ada koneksi internet. Data tidak dapat dimuat atau disimpan.';

  function gaya(el, css) { el.setAttribute('style', css); return el; }
  function buat(tag, id, css, teks) { var el = document.createElement(tag); if (id) el.id = id; if (css) gaya(el, css); if (teks) el.textContent = teks; return el; }

  // ---------- Pita offline ----------
  var pita = null;
  function tampilkanOffline(ya) {
    if (!document.body) return;
    if (!pita) {
      pita = buat('div', 'pwa-pita-offline', 'position:fixed;left:0;right:0;top:0;z-index:2147483646;background:#b91c1c;color:#fff;' +
        'font:600 13px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:8px 12px;padding-top:calc(8px + env(safe-area-inset-top));text-align:center;display:none', PESAN_OFFLINE);
      pita.setAttribute('role', 'status'); pita.setAttribute('aria-live', 'polite');
      document.body.appendChild(pita);
    }
    pita.style.display = ya ? 'block' : 'none';
  }
  window.addEventListener('offline', function () { tampilkanOffline(true); });
  window.addEventListener('online', function () { tampilkanOffline(false); });
  window.addEventListener('pwa-terputus', function () { tampilkanOffline(true); });
  window.addEventListener('pwa-tersambung', function () { tampilkanOffline(false); });

  // ---------- Pemberitahuan versi baru ----------
  var kotakVersi = null, regSW = null, mintaMuatUlang = false;
  function tampilkanVersiBaru(alasan) {
    if (!document.body || kotakVersi) return;
    kotakVersi = buat('div', 'pwa-versi-baru', 'position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:2147483647;max-width:520px;margin:0 auto;' +
      'background:#0f172a;color:#fff;border-radius:12px;padding:12px 14px;box-shadow:0 8px 24px rgba(0,0,0,.25);display:flex;gap:10px;align-items:center;flex-wrap:wrap;' +
      'font:14px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif');
    kotakVersi.setAttribute('role', 'alertdialog'); kotakVersi.setAttribute('aria-live', 'assertive');
    kotakVersi.dataset.alasan = alasan;
    var teks = buat('span', 'pwa-versi-teks', 'flex:1 1 200px', 'Versi baru aplikasi tersedia. Simpan pekerjaan Anda, lalu muat ulang.');
    var muat = buat('button', 'pwa-versi-muat', 'background:#f59e0b;color:#111827;border:0;border-radius:8px;padding:10px 14px;font-weight:700;min-height:44px;cursor:pointer', 'Muat ulang');
    var nanti = buat('button', 'pwa-versi-nanti', 'background:transparent;color:#cbd5e1;border:1px solid #475569;border-radius:8px;padding:10px 14px;min-height:44px;cursor:pointer', 'Nanti');
    muat.type = nanti.type = 'button';
    muat.addEventListener('click', muatUlangVersiBaru);
    nanti.addEventListener('click', function () { kotakVersi.style.display = 'none'; });
    kotakVersi.appendChild(teks); kotakVersi.appendChild(muat); kotakVersi.appendChild(nanti);
    document.body.appendChild(kotakVersi);
  }
  function muatUlangVersiBaru() {
    mintaMuatUlang = true;
    if (regSW && regSW.waiting) { regSW.waiting.postMessage('LEWATI_TUNGGU'); return; } // reload setelah controllerchange
    var selesai = function () { location.reload(); };
    if (regSW) regSW.update().then(function () {
      if (regSW.waiting) regSW.waiting.postMessage('LEWATI_TUNGGU'); else selesai();
    }, selesai); else selesai();
  }
  window.addEventListener('pwa-versi-beda', function () {
    tampilkanVersiBaru('backend');
    if (regSW) regSW.update().catch(function () {});
  });

  // ---------- Service worker ----------
  if ('serviceWorker' in navigator && window.isSecureContext) {
    var pantau = function (reg) {
      if (!reg) return; // mis. service worker diblokir kebijakan browser
      regSW = reg;
      if (reg.waiting && navigator.serviceWorker.controller) tampilkanVersiBaru('sw');
      reg.addEventListener('updatefound', function () {
        var baru = reg.installing;
        if (!baru) return;
        baru.addEventListener('statechange', function () {
          // Hanya bila sudah ada versi yang berjalan; pemasangan pertama tidak perlu pemberitahuan.
          if (baru.state === 'installed' && navigator.serviceWorker.controller) tampilkanVersiBaru('sw');
        });
      });
      setInterval(function () { reg.update().catch(function () {}); }, 60 * 60 * 1000);
    };
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (mintaMuatUlang) location.reload(); });
    navigator.serviceWorker.register('sw.js', { scope: './' }).then(pantau, function (e) { if (window.console) console.warn('[PWA] service worker gagal didaftarkan: ' + e.message); });
  }

  // ---------- Tombol "Pasang aplikasi" (hanya halaman login) ----------
  var tawaran = null, tombolPasang = null;
  function sudahTerpasang() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  if (HALAMAN === 'index') {
    window.addEventListener('beforeinstallprompt', function (ev) {
      ev.preventDefault(); tawaran = ev;
      if (sudahTerpasang() || tombolPasang || !document.body) return;
      tombolPasang = buat('button', 'pwa-pasang', 'position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:2147483645;background:#0b5ed7;color:#fff;border:0;border-radius:999px;' +
        'padding:12px 18px;min-height:44px;font:700 14px/1 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;box-shadow:0 6px 18px rgba(11,94,215,.35);cursor:pointer', 'Pasang aplikasi');
      tombolPasang.type = 'button';
      tombolPasang.setAttribute('aria-label', 'Pasang aplikasi ASET di perangkat ini');
      tombolPasang.addEventListener('click', function () {
        if (!tawaran) return;
        tawaran.prompt();
        tawaran.userChoice.then(function () { tawaran = null; if (tombolPasang) tombolPasang.remove(); tombolPasang = null; }, function () {});
      });
      document.body.appendChild(tombolPasang);
    });
    window.addEventListener('appinstalled', function () { tawaran = null; if (tombolPasang) { tombolPasang.remove(); tombolPasang = null; } });
  }

  // ---------- v33c (Y6): tombol "Buka lewat alamat cadangan" di halaman pindai ----------
  // Muncul HANYA saat kartu pindai gagal memuat data dari server (bukan saat aset tidak ditemukan). Membuka halaman pindai
  // yang sama di alamat Apps Script. Tidak memanggil server, tidak menyimpan apa pun.
  function pasangCadanganPindai() {
    if (HALAMAN !== 'scan') return;
    var pesan = document.getElementById('errMsg');
    var kode = (new URLSearchParams(location.search).get('kode') || '').replace(/[^a-zA-Z0-9_-]/g, '');
    var dasar = window.PWA_CONFIG && window.PWA_CONFIG.execUrl;
    if (!pesan || !kode || !dasar) return;
    var periksa = function () {
      var ada = document.getElementById('pwa-cadangan');
      if (/^Gagal memuat data/.test(pesan.textContent || '')) {
        if (ada) return;
        var a = buat('a', 'pwa-cadangan', 'display:block;margin:14px auto 0;max-width:320px;text-align:center;background:#0b5ed7;color:#fff;border-radius:10px;' +
          'padding:12px 16px;font:700 14px/1.3 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-decoration:none', 'Buka lewat alamat cadangan');
        a.href = dasar + '?p=scan&kode=' + encodeURIComponent(kode);
        a.rel = 'noopener';
        pesan.parentNode.appendChild(a);
      } else if (ada) { ada.remove(); }
    };
    if (typeof MutationObserver === 'function') new MutationObserver(periksa).observe(pesan, { childList: true, characterData: true, subtree: true });
    periksa();
  }

  function awal() { if (navigator.onLine === false) tampilkanOffline(true); pasangCadanganPindai(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', awal); else awal();
  window.PWA_TAMPILAN = { versi: '33c', tampilkanOffline: tampilkanOffline, tampilkanVersiBaru: tampilkanVersiBaru };
})();

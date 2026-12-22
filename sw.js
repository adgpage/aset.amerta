/*
 * PWA v33b-2 — SERVICE WORKER (X4, X5)
 *
 * Yang disimpan: KERANGKA TAMPILAN saja (halaman, jembatan, manifest, ikon) + salinan perpustakaan CDN & font.
 * Yang TIDAK PERNAH disimpan / disentuh: semua permintaan ke Apps Script (script.google.com,
 * script.googleusercontent.com) — data aset, jawaban server, token sesi selalu langsung lewat jaringan.
 * Hanya permintaan GET yang ditangani; POST (semua panggilan API) tidak disentuh.
 *
 * Pembaruan: versi baru dipasang di latar lalu MENUNGGU; baru mengambil alih setelah pengguna menekan "Muat ulang"
 * (pesan 'LEWATI_TUNGGU'). Cache versi lama dihapus saat versi baru aktif.
 *
 * __VERSI_CACHE__ dan __DAFTAR_KERANGKA__ diisi tools/build_pwa.js (sidik isi kerangka → versi berubah bila isi berubah).
 */
'use strict';
var VERSI = "33c-fc5b6cff7c59";
var CACHE_KERANGKA = 'aset-kerangka-' + VERSI;
var CACHE_CDN = 'aset-cdn-' + VERSI;
var KERANGKA = ["./","index.html","login.html","user.html","admin.html","scan.html","pwa-config.js","pwa-jembatan.js","pwa-tampilan.js","manifest.webmanifest","icons/apple-touch-icon.png","icons/favicon-16.png","icons/favicon-32.png","icons/favicon-48.png","icons/favicon.ico","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png","icons/logo-splash.png"];
var HOST_CDN = ['cdn.jsdelivr.net', 'cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
var HOST_SERVER = /(^|\.)script\.google\.com$|(^|\.)googleusercontent\.com$/;

self.addEventListener('install', function (ev) {
  ev.waitUntil(caches.open(CACHE_KERANGKA).then(function (c) {
    return c.addAll(KERANGKA.map(function (u) { return new Request(u, { cache: 'reload' }); }));
  }));
  // Sengaja TIDAK skipWaiting(): versi baru menunggu persetujuan pengguna (tombol "Muat ulang").
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil(caches.keys().then(function (nama) {
    return Promise.all(nama.filter(function (n) { return /^aset-/.test(n) && n !== CACHE_KERANGKA && n !== CACHE_CDN; })
      .map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('message', function (ev) {
  if (ev.data === 'LEWATI_TUNGGU') self.skipWaiting();
});

self.addEventListener('fetch', function (ev) {
  var req = ev.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (HOST_SERVER.test(url.hostname)) return; // data & server: selalu jaringan, tidak pernah cache

  if (url.origin === self.location.origin) {
    var jalur = url.pathname.slice(new URL(self.registration.scope).pathname.length);
    var kerangka = req.mode === 'navigate' || KERANGKA.indexOf(jalur) >= 0 || KERANGKA.indexOf('./' + jalur) >= 0;
    if (!kerangka) return; // berkas lain di repo (mis. uji.html): langsung jaringan
    var kunci = req.mode === 'navigate' && (jalur === '' || jalur === 'index.html') ? './' : req;
    ev.respondWith(caches.open(CACHE_KERANGKA).then(function (c) {
      return c.match(kunci, { ignoreSearch: true }).then(function (ada) {
        if (ada) return ada;
        return fetch(req).catch(function () {
          // Offline & halaman belum tersimpan → halaman login tersimpan (bukan halaman kosong)
          return req.mode === 'navigate' ? c.match('login.html') : Response.error();
        });
      });
    }));
    return;
  }

  if (HOST_CDN.indexOf(url.hostname) >= 0) {
    ev.respondWith(caches.open(CACHE_CDN).then(function (c) {
      return c.match(req).then(function (ada) {
        return ada || fetch(req).then(function (res) {
          if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone());
          return res;
        });
      });
    }));
  }
  // Selain itu (foto aset dari Drive, dll.): tidak ditangani → langsung jaringan, tidak disimpan.
});

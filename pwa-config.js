// Konfigurasi frontend PWA (v33a). Satu-satunya tempat alamat backend Apps Script ditulis.
// Alamat ini memang publik (sudah tercantum di QR label); TIDAK ada rahasia di berkas ini.
var PWA_CONFIG = {
  // Alamat web app (Deploy → Manage deployments → Web app URL, berakhiran /exec).
  // Diisi dari config.js ZIP referensi — PASTIKAN sama dengan alamat deployment yang aktif sekarang.
  execUrl: "https://script.google.com/macros/s/AKfycbyEZefmSE2IOffE50VZdabSmzzlXH_Q00LxvKWgoxwznVL8_FUIqVDKfaxwzUZfMBKD8A/exec",
  versi: "33c", // nomor ini harus sama dengan API_PWA_VERSI di backend; v33d hanya mengubah tampilan, jadi tetap 33c
  // v33d: layar pembuka bermerek saat aplikasi dibuka. false = kembali ke perilaku lama (tanpa layar pembuka, tanpa pintasan langsung ke dasbor).
  splash: true,
  // v33d: lama layar pembuka saat membuka aplikasi dari ikon (milidetik, 800–6000). Makin besar makin lama; ubah langsung di berkas ini (tanpa build).
  splashMinMs: 1800
};

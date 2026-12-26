<div align="center">

# prostok

**Stok gudang & workshop, rapi dalam satu aplikasi.**

PWA ringan untuk mencatat stok, memproses order, dan memantau kekurangan — langsung dari HP.

[![Live](https://img.shields.io/badge/live-prostok.pages.dev-2ea44f?style=flat-square)](https://prostok.pages.dev)
[![PWA](https://img.shields.io/badge/PWA-installable-334155?style=flat-square)](#)
[![Supabase](https://img.shields.io/badge/database-Supabase-3ecf8e?style=flat-square)](#)
[![Cloudflare Pages](https://img.shields.io/badge/hosting-Cloudflare%20Pages-f38020?style=flat-square)](#)

</div>

---

## Tentang

prostok adalah aplikasi stok internal untuk operasional gudang dan dua workshop. Satu order masuk, komponennya langsung terpotong dari lokasi yang benar — layar dan perlengkapan rakit dari workshop pengerja, konsol dan aksesoris dari gudang. Kalau stok kurang, order tidak dipotong setengah-setengah: statusnya Pending dengan keterangan barang apa yang kurang.

## Fitur

- **Beranda** — ringkasan order pending, barang habis/menipis, dan kapasitas rakit tiap paket per workshop
- **Order** — pilih workshop, paket, merek layar, PS, dan add-on; preview potongan stok sebelum proses
- **Stok** — gudang dan tiap workshop terpisah, lengkap dengan status aman, menipis, dan habis
- **Mutasi** — buku catatan barang masuk, keluar, dan kirim gudang ke workshop
- **Kekurangan** — antrean barang yang dijanjikan ke customer
- **Opname** — hitung fisik blind count, selisih masuk stok hanya setelah persetujuan admin lain
- **Login nama + PIN** — tiap orang punya PIN sendiri, semua perubahan tercatat siapa yang melakukan
- **Antrean offline** — order tetap bisa diinput saat sinyal jelek, terkirim otomatis saat online

## Aturan paket

| Paket | Yang berkurang |
|---|---|
| 32″ | TV TCL/Samsung + HDMI 32 dari workshop, kabel power 3m dari gudang |
| 25″ 120Hz | Monitor MSI 25″ + HDMI 25 dari workshop |
| 27″ 144/200Hz | Monitor MSI 27″ dari workshop |
| Tanpa layar | Layar, HDMI, kabel power tidak berkurang |
| Bawa layar sendiri | Stok layar tidak berkurang, HDMI dan kabel power tetap berkurang |

PS dan add-on seperti stik dan tas diambil dari gudang, timer dari workshop pengerja. Semua opsional — customer tanpa add-on tetap bisa diproses.

## Teknologi

- **Frontend** — HTML, CSS, JavaScript polos, tanpa framework, sekitar 30 KB
- **Backend** — Supabase Postgres dengan Row Level Security dan fungsi RPC
- **Hosting** — Cloudflare Pages, auto-deploy dari branch `main`
- **PWA** — bisa diinstall di Android dan iPhone, jalan seperti aplikasi native

## Struktur

```
prostok/
├── index.html          # tampilan
├── styles.css          # gaya minimalis
├── app.js              # logika aplikasi
├── config.js           # konfigurasi Supabase
├── manifest.webmanifest
├── sw.js               # service worker PWA
└── backend/            # migration & seed SQL
```

## Status

Aktif dipakai untuk operasional harian. Modul invoice menyusul di aplikasi yang sama.

---

<div align="center">
<sub>Dibangun dari HP, untuk kerjaan nyata.</sub>
</div>

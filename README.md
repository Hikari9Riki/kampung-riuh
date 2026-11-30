# KAMPUNG RIUH!
> **Satu skrin. Empat pemain. Seribu gelagat.**

Permainan parti multiplayer **Shared-Screen 2.5D Pixel Art** bertemakan nostalgia kampung, pesta rakyat, dan kejiranan Malaysia — dibina menggunakan **Phaser 3, TypeScript, Vite, Node.js, Socket.IO, QR Pairing, Web Audio API Chiptune & PWA**.

---

## Ciri-Ciri Utama
- **Shared Screen Party (1–4 Pemain Manusia + 0–3 AI)**:
  - Paparan Utama (TV / Laptop / Tablet) merender arena pixel art 16-bit melalui Phaser 3 pada 60 FPS.
  - 1 hingga 4 Telefon Pintar bertindak sebagai **Controller Konsol Pixel Art (Landscape)** tanpa merender kanvas berat.
- **Sistem Bilik, QR & Game Master (P1)**:
  - Kod bilik unik 6 aksara + QR Code awam (tanpa token rahsia GM) + Pengimbas QR kamera (`@zxing/browser`) & fallback kod manual + Pairing Sementara.
  - Game Master (P1) boleh mengawal menu terus daripada telefon (Mod Navigasi Menu) atau tetikus paparan utama.
- **6 Mini-Game Lengkap (+ 12 Label Akan Datang)**:
  1. **Ayam Lepas!** (*Rebut Ayam Kampung*)
  2. **Jangan Jatuh!** (*Lantai Runtuh 5 Fasa + Lompat 2.5D*)
  3. **Bom Bertaburan!** (*Mengelak Bom Pesta, 3 Nyawa*)
  4. **Lumba Balik Kampung** (*Lumba Kereta Kampung, 3 Lap, Checkpoint, Drift*)
  5. **Tempur Tin!** (*Arena Kereta Kebal Mainan, Blok Boleh Musnah, Perisai & Power-Up*)
  6. **Jangan Pandang Belakang!** (*Kampung Malam, Hantu Kartun AI, Lampu Suluh & Stamina*)
- **Sistem Pertandingan**: *Permainan Pantas*, *Pesta Kampung* (3 / 5 / 7 pusingan, mata 10/7/4/2 & pemecah seri), serta *Latihan Solo Offline (1 Peranti Papan Kekunci)*.
- **Keselamatan & Reconnection**: Token GM berasingan, Reconnect Token, validasi julat input `[-1, 1]`, sanitasi nama, rate limiting, dan pembersihan bilik automatik.

---

## Pemasangan & Pembangunan Tempatan

```bash
npm install

# Terminal 1: Jalankan pelayan multiplayer berautoriti (port 3002)
npm run server

# Terminal 2: Jalankan paparan web & controller Vite (port 5174)
npm run dev

# Jalankan ujian automatik Vitest
npm run test

# Bina versi produksi (apps/web/dist)
npm run build
```

### Menguji Dengan Telefon Pintar Di Rangkaian Wi-Fi Yang Sama
1. Semak IP rangkaian komputer anda (contoh: `192.168.0.32`).
2. Cipta `.env` dengan `VITE_SERVER_URL=http://192.168.0.32:3002`.
3. Buka `http://192.168.0.32:5174` di laptop sebagai **Paparan Utama** (`CIPTA BILIK`), dan imbas QR / buka URL yang sama pada 1–4 telefon pintar untuk masuk sebagai **Controller**!

---

## Deployment Produksi
- **Pilihan A (GitHub Pages + Render)**:
  1. Hoskan backend (`apps/server`) di **Render** menggunakan `render.yaml` (`npm run server`, endpoint `/health`).
  2. Tetapkan pemboleh ubah `VITE_SERVER_URL=https://<pelayan-render>.onrender.com` dalam GitHub Repository Variables dan aktifkan `.github/workflows/deploy.yml`.
- **Pilihan B (Netlify + Render)**:
  1. Sambungkan repositori ke Netlify (`netlify.toml` sudah menetapkan `npm run build` dan `apps/web/dist`).
  2. Tetapkan `VITE_SERVER_URL` kepada URL HTTPS pelayan Render anda (Socket.IO menggunakan WSS secara automatik melalui HTTPS).

## Status Pengujian (Ketelusan Seksyen 33)
- **Disahkan secara automatik (Vitest & Node.js Socket.IO E2E)**: Pengurusan bilik (1–4 pemain + 0–3 AI), tolakan pemain ke-5, kod tidak sah, keselamatan token GM, sanitasi nama, validasi input `[-1, 1]`, reconnection, pairing sementara, pengasingan bilik serentak, semua 6 mini-game, sistem markah 10/7/4/2 & pemecah seri, serta binaan produksi Vite/TypeScript.
- **Memerlukan ujian peranti fizikal selepas deployment HTTPS**: Sentuhan fizikal serentak di skrin telefon Android Chrome / iPhone Safari, pengimbasan kamera QR sebenar, kunci orientasi `ScreenOrientation.lock`, getaran `navigator.vibrate`, dan pemasangan PWA pada skrin utama telefon.

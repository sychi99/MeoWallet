# DuitBot — Aplikasi Pemantau Keuangan Terintegrasi Discord

Aplikasi pemantau keuangan pribadi yang terintegrasi langsung dengan Discord (`discord.js` v14) dan dilengkapi **Web Dashboard interaktif** + **Konsol Simulasi Discord `#keuangan`**, berbasis **TypeScript**, **SQLite (`node:sqlite`)**, **Express**, dan **React + Tailwind CSS**.

## Fitur Utama (Sesuai PRD)

- **Pencatatan Super Cepat (<10 detik):** Slash command (`/catat`), perintah awalan (`!catat 25000 makan siang`), serta **parsing pesan bebas** (`makan siang 25rb gopay`, `gaji 6.5jt bca`) dengan deteksi nominal `rb`/`k`/`jt`/`Rp`, kategori, dan dompet otomatis (FR-10, FR-11).
- **Undo 60 Detik & Audit Log:** Setiap transaksi dapat diubah, dihapus lunak, atau dibatalkan dalam 60 detik (`!batal` / `/batal`), lengkap dengan riwayat audit (FR-12).
- **Dompet & Saldo Real-time:** Perhitungan saldo otomatis `saldo_awal + pemasukan - pengeluaran` untuk Tunai, E-Wallet, dan Bank (FR-14).
- **Anggaran & Peringatan Otomatis 80% / 100%:** Anggaran bulanan total maupun per kategori dengan peringatan sekali per ambang per periode (FR-20, FR-21, FR-22).
- **Laporan, Pengingat Tagihan & Ekspor CSV:** Ringkasan harian/mingguan/bulanan dengan 3 kategori teratas, pengingat tagihan jatuh tempo (H-3 & Hari H) beserta tombol **Tandai Lunas**, dan ekspor CSV (FR-30, FR-32, FR-33).
- **Bilingual Indonesia & Inggris:** Seluruh balasan bot dan antarmuka dashboard mendukung `id` (default) dan `en` (FR-06).
- **Keamanan & Privasi (FR-02, FR-42):** Token hanya dibaca dari `.env`, dilengkapi **Token-Leak Guard** yang menolak menyimpan token Discord jika tertempel di chat, serta perintah `/hapus-data` terkonfirmasi.

> **Catatan Kepatuhan Discord:** Untuk menjaga keamanan akun sesuai Ketentuan Layanan Discord (ToS), konektor Discord yang diimplementasikan menggunakan **Mode Bot Token resmi** (`discord.js` v14) dengan dukungan penuh Slash Command (`/`) maupun perintah teks (`!`) & pesan bebas di channel keuangan yang dikonfigurasi. Mode *self-bot* / *user token* sengaja tidak diimplementasikan.

## Cara Menjalankan

```bash
npm install
npm run dev
```

- **Dashboard Web:** `http://127.0.0.1:5173`
- **API Server:** `http://127.0.0.1:3847`

### Menghubungkan Bot Discord Asli (Opsional)

1. Salin `.env.example` menjadi `.env`.
2. Buat aplikasi di [Discord Developer Portal](https://discord.com/developers/applications), aktifkan **Message Content Intent**, lalu isi `DISCORD_BOT_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_GUILD_ID`, dan `DISCORD_FINANCE_CHANNEL_ID` di `.env`.
3. Jalankan ulang `npm run dev` (atau `npm run build && npm start` untuk produksi).

## Pengujian

```bash
npm run typecheck
npm test
npm run build
```

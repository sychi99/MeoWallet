# Panduan Deploy DuitBot di VPS Pterodactyl

DuitBot sudah dikonfigurasi khusus agar langsung berjalan di **Pterodactyl Panel**:
- Membaca **`SERVER_PORT`** otomatis dari alokasi port Pterodactyl dan listen di **`0.0.0.0`**.
- Memiliki entrypoint root **`index.js`** (cocok dengan pengaturan bawaan *Node.js Generic Egg*).
- Dilengkapi **proteksi password dashboard (`DASHBOARD_PASSWORD`)** dengan cookie `HttpOnly` + *rate limiter* agar aman saat diakses lewat IP publik VPS.
- Dilengkapi **backup SQLite harian otomatis** (`data/backups/`, retensi 14 hari sesuai PRD Bagian 7.3).

---

## Prasyarat Container Pterodactyl

- **Docker Image:** Pilih **Node.js 22** (`ghcr.io/parkervcp/yolks:nodejs_22`) atau **Node.js 24** (`ghcr.io/parkervcp/yolks:nodejs_24`).
  > DuitBot memakai `node:sqlite` bawaan Node.js `>= 22.5.0` sehingga **tidak perlu kompilasi C++/Python** di dalam container.
- **RAM:** Minimal **256 MB** (jika upload folder `dist/` yang sudah di-build dari lokal), atau **512 MB+** jika ingin menjalankan `npm run build` di dalam container.

---

## Cara 1 — Menggunakan Hosting / Panel Pterodactyl (Egg Node.js Generic)

Ini cara paling umum jika Anda menyewa server Node.js di panel Pterodactyl:

### 1. Siapkan Build & Arsip dari PC Lokal (Direkomendasikan agar Hemat RAM)
Di folder `duitbot`, jalankan:
```bash
npm run build
```
Lalu kompres folder proyek menjadi `duitbot.zip`, **sertakan**:
- `dist/`
- `src/` *(opsional jika sudah membawa `dist/`)*
- `scripts/`
- `index.js`
- `package.json`
- `package-lock.json`
- `.env.example`

> **Jangan** masukkan `node_modules/`, `.env` lokal, atau `data/` lama jika ingin mulai bersih.

### 2. Upload ke File Manager Pterodactyl
1. Buka **Files** di panel Pterodactyl Anda.
2. Upload `duitbot.zip` (atau lewat SFTP jika ukuran besar), lalu klik kanan → **Unarchive**.
3. Pastikan file `index.js`, `package.json`, dan folder `dist/` berada langsung di folder root (`/home/container`).

### 3. Buat File `.env` di Pterodactyl
Klik **New File** di root folder, beri nama `.env`, lalu isi:
```env
HOST=0.0.0.0
# SERVER_PORT diisi otomatis oleh Pterodactyl, tidak perlu diubah

# WAJIB DIISI di VPS publik agar dashboard keuangan Anda terkunci!
DASHBOARD_PASSWORD=ganti-dengan-password-kuat-anda

# Database & Backup Harian (retensi 14 hari)
DB_PATH=./data/duitbot.sqlite
AUTO_BACKUP=true
BACKUP_RETENTION_DAYS=14
SEED_DEMO_DATA=false

# Bot Discord (isi dari https://discord.com/developers/applications)
DISCORD_BOT_TOKEN=
DISCORD_CLIENT_ID=
DISCORD_GUILD_ID=
DISCORD_FINANCE_CHANNEL_ID=

DEFAULT_CURRENCY=IDR
DEFAULT_TIMEZONE=Asia/Jakarta
DEFAULT_LANGUAGE=id
```

### 4. Atur Tab **Startup** di Pterodactyl
- **Docker Image:** pilih **Node.js 22** atau **Node.js 24**.
- **Main file / Bot JS File:** `index.js`
- **Install Packages:** pastikan `npm install --omit=dev` (atau `npm install`) dijalankan sekali. Jika egg menyediakan kolom *Additional Node Packages* atau *Auto Install*, aktifkan — atau ubah Startup Command menjadi:
  ```bash
  if [[ ! -d node_modules ]]; then npm install --omit=dev --no-audit --no-fund; fi && node index.js
  ```

### 5. Klik **Start** & Akses Dashboard
Di **Console**, Anda akan melihat log:
```json
{"level":"info","msg":"DuitBot API & Dashboard listening on http://0.0.0.0:25xxx","meta":{"dashboardAuthEnabled":true,"pterodactylPortDetected":true}}
```
Buka browser ke `http://<IP-VPS>:<PORT-PTERODACTYL>` → masukkan `DASHBOARD_PASSWORD` Anda!

---

## Cara 2 — Import Egg Resmi (Khusus Admin Panel Pterodactyl)

Jika Anda memiliki VPS sendiri dengan akses **Admin Pterodactyl Panel**:
1. Masuk ke **Admin Panel → Nests → Import Egg**.
2. Upload file [egg-duitbot.json](./egg-duitbot.json) ke Nest pilihan Anda.
3. Buat Server baru menggunakan Egg **DuitBot (Node.js Discord Finance + Dashboard)**.
4. Isi variabel `DASHBOARD_PASSWORD` dan token Discord langsung di tab **Startup** (tidak perlu membuat `.env` manual).
5. Upload file proyek (atau hubungkan Git repo), lalu klik **Start**.

---

## Mengaktifkan Bot Discord Asli

1. Buka [Discord Developer Portal](https://discord.com/developers/applications) → **New Application** → menu **Bot**.
2. Aktifkan **Message Content Intent** *(wajib untuk parsing pesan bebas seperti `makan siang 25rb gopay`)*.
3. Salin **Bot Token** ke `DISCORD_BOT_TOKEN` dan **Application ID** ke `DISCORD_CLIENT_ID`.
4. Invite bot ke server pribadi Anda melalui **OAuth2 → URL Generator** dengan scope `bot` + `applications.commands` dan permission minimum: `View Channels`, `Send Messages`, `Embed Links`, `Attach Files`, `Read Message History`.
5. Isi `DISCORD_GUILD_ID` (ID server) dan `DISCORD_FINANCE_CHANNEL_ID` (ID channel `#keuangan`), lalu **Restart** server di Pterodactyl.

---

## Tips Keamanan & Operasional di VPS

- **HTTPS / Domain Kustom:** Arahkan domain (mis. `duit.domainanda.com`) ke `http://<IP-VPS>:<SERVER_PORT>` melalui **Nginx Reverse Proxy + Certbot** atau **Cloudflare Tunnel**, agar koneksi login dashboard terenkripsi TLS (HTTPS).
- **Backup Eksternal:** File backup harian otomatis disimpan di `data/backups/duitbot-YYYY-MM-DD.sqlite` (retensi 14 hari). Anda juga bisa menggunakan tab **Backups** bawaan Pterodactyl Panel atau **Schedules** untuk mencadangkan server secara berkala.
- **Troubleshooting:**
  - *Error `Node.js terlalu lama`*: Ganti **Docker Image** di tab Startup ke Node.js 22 atau Node.js 24.
  - *Dashboard tidak bisa dibuka (`Connection refused`)*: Pastikan menggunakan **Port Primary Allocation** dari tab **Network** Pterodactyl dan `HOST=0.0.0.0`.
  - *Out of Memory saat build*: Jalankan `npm run build` di komputer lokal, lalu upload folder `dist/` dan jalankan `npm install --omit=dev` di container.

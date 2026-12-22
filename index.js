import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 1. Verify Node.js >= 22.5.0 for built-in node:sqlite
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 5)) {
  console.error(
    `\n[DuitBot] ERROR: Node.js ${process.versions.node} terlalu lama. DuitBot membutuhkan Node.js >= 22.5.0 (untuk SQLite bawaan).\n` +
      `Di Pterodactyl Panel, buka tab Startup -> Docker Image, lalu pilih Node.js 22 atau Node.js 24 (ghcr.io/parkervcp/yolks:nodejs_22 / nodejs_24).\n`,
  );
  process.exit(1);
}

// 2. Load .env values early (pure fs, works even before npm install)
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

// 3. Optional built-in Cloudflare Tunnel runner (for Pterodactyl eggs without native cloudflared)
async function startCloudflareTunnelIfConfigured() {
  const token = (process.env.CLOUDFLARE_TOKEN || '').trim();
  if (!token || process.env.CLOUDFLARE_TUNNEL === 'false') return;

  // Match the port configured in .env (e.g. 6100) so Cloudflare Tunnel ingress connects cleanly
  if (process.env.PORT) {
    process.env.SERVER_PORT = process.env.PORT;
  }

  let binPath = 'cloudflared';
  try {
    execSync('command -v cloudflared', { stdio: 'ignore' });
  } catch {
    const binDir = path.join(__dirname, 'bin');
    binPath = path.join(binDir, 'cloudflared');
    if (!fs.existsSync(binPath)) {
      fs.mkdirSync(binDir, { recursive: true });
      const arch = process.arch === 'arm64' ? 'arm64' : 'amd64';
      const url = `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${arch}`;
      console.log(`[MeoWallet] Downloading cloudflared (${arch})...`);
      const res = await fetch(url);
      if (!res.ok) {
        console.error(`[MeoWallet] Failed downloading cloudflared: HTTP ${res.status}`);
        return;
      }
      fs.writeFileSync(binPath, Buffer.from(await res.arrayBuffer()));
      fs.chmodSync(binPath, 0o755);
      console.log('[MeoWallet] cloudflared ready.');
    }
  }

  const logFd = fs.openSync(path.join(__dirname, 'cloudflared.log'), 'a');
  const child = spawn(binPath, ['tunnel', '--no-autoupdate', 'run', '--token', token], {
    stdio: ['ignore', logFd, logFd],
  });
  console.log('[MeoWallet] Cloudflare Tunnel started in background.');

  const cleanup = () => {
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore
    }
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
  process.on('exit', cleanup);
}

// 4. Auto-build if dist/ artifacts are missing (handy for Git-pull deployments on Pterodactyl)
const serverEntry = path.join(__dirname, 'dist', 'server', 'index.js');
const webEntry = path.join(__dirname, 'dist', 'web', 'index.html');

if (!fs.existsSync(serverEntry) || !fs.existsSync(webEntry)) {
  console.log('[DuitBot] Build artifacts (dist/) belum ditemukan. Menjalankan npm run build...');
  try {
    execSync('npm run build', { cwd: __dirname, stdio: 'inherit' });
  } catch {
    console.error(
      '\n[DuitBot] Gagal menjalankan npm run build (bisa karena RAM container kecil).\n' +
        'Tips: jalankan `npm run build` di PC lokal, lalu upload folder `dist/` ke server Pterodactyl.\n',
    );
    process.exit(1);
  }
}

await startCloudflareTunnelIfConfigured();

// 5. Boot production server
await import('./dist/server/index.js');

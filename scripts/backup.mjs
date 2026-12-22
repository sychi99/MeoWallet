import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';

const dbPath = path.resolve(process.env.DB_PATH || './data/duitbot.sqlite');
const retentionDays = Number(process.env.BACKUP_RETENTION_DAYS || 14);

if (!fs.existsSync(dbPath)) {
  console.error(`[DuitBot Backup] Database belum ditemukan di: ${dbPath}`);
  process.exit(1);
}

const backupDir = path.join(path.dirname(dbPath), 'backups');
fs.mkdirSync(backupDir, { recursive: true });

const now = new Date();
const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
const dest = path.join(backupDir, `duitbot-${stamp}.sqlite`);
fs.copyFileSync(dbPath, dest);
console.log(`[DuitBot Backup] Berhasil membuat cadangan: ${dest}`);

const cutoff = Date.now() - retentionDays * 86_400_000;
let removed = 0;
for (const file of fs.readdirSync(backupDir)) {
  if (!file.endsWith('.sqlite')) continue;
  const full = path.join(backupDir, file);
  if (fs.statSync(full).mtimeMs < cutoff) {
    fs.unlinkSync(full);
    removed++;
  }
}
if (removed > 0) {
  console.log(`[DuitBot Backup] Menghapus ${removed} cadangan lama (> ${retentionDays} hari).`);
}

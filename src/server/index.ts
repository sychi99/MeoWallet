import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './app.js';
import { isDashboardAuthEnabled } from './auth.js';
import { openDatabase } from './db.js';
import { FinanceService } from './financeService.js';
import { safeLog } from './security.js';

// Pterodactyl injects SERVER_PORT automatically; fall back to PORT or 3847
const PORT = Number(process.env.SERVER_PORT || process.env.PORT || 3847);
const HOST = process.env.HOST || '0.0.0.0';
const DB_PATH = process.env.DB_PATH || './data/duitbot.sqlite';
const SEED_DEMO = process.env.SEED_DEMO_DATA !== 'false';
const AUTO_BACKUP = process.env.AUTO_BACKUP !== 'false';
const BACKUP_RETENTION_DAYS = Number(process.env.BACKUP_RETENTION_DAYS || 14);

function runDailyBackup() {
  if (!AUTO_BACKUP || DB_PATH === ':memory:') return;
  try {
    const absDb = path.resolve(DB_PATH);
    if (!fs.existsSync(absDb)) return;
    const backupDir = path.join(path.dirname(absDb), 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().slice(0, 10);
    const dest = path.join(backupDir, `duitbot-${stamp}.sqlite`);
    if (!fs.existsSync(dest)) {
      fs.copyFileSync(absDb, dest);
      safeLog('info', `Daily SQLite backup created: ${dest}`);
    }
    const cutoff = Date.now() - BACKUP_RETENTION_DAYS * 86_400_000;
    for (const file of fs.readdirSync(backupDir)) {
      if (!file.endsWith('.sqlite')) continue;
      const full = path.join(backupDir, file);
      if (fs.statSync(full).mtimeMs < cutoff) {
        fs.unlinkSync(full);
      }
    }
  } catch (err) {
    safeLog('warn', `Auto backup skipped: ${(err as Error).message}`);
  }
}

const db = openDatabase(DB_PATH);
const finance = new FinanceService(db, { seedDemo: SEED_DEMO });

// Evaluate due reminders on startup and hourly thereafter
finance.evaluateDueReminders();
runDailyBackup();
const reminderTimer = setInterval(() => {
  try {
    const triggered = finance.evaluateDueReminders();
    if (triggered.length > 0) {
      safeLog('info', `Triggered ${triggered.length} scheduled bill reminders.`);
    }
    runDailyBackup();
  } catch (err) {
    safeLog('error', `Reminder scheduler error: ${(err as Error).message}`);
  }
}, 60 * 60 * 1000);

const app = createApp(finance);

const server = app.listen(PORT, HOST, () => {
  const authEnabled = isDashboardAuthEnabled();
  safeLog('info', `MeoWallet API & Dashboard listening on http://${HOST}:${PORT}`, {
    host: HOST,
    port: PORT,
    dashboardAuthEnabled: authEnabled,
    pterodactylPortDetected: Boolean(process.env.SERVER_PORT),
  });
});

function shutdown() {
  clearInterval(reminderTimer);
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { currentYearMonth, toIsoDate } from '../shared/format.js';
import { hashPassword } from './auth.js';

export interface DefaultCategorySeed {
  name: string;
  type: 'expense' | 'income';
  color: string;
}

export const DEFAULT_CATEGORIES: DefaultCategorySeed[] = [
  { name: 'Makan & Minum', type: 'expense', color: '#10B981' },
  { name: 'Transportasi', type: 'expense', color: '#3B82F6' },
  { name: 'Tagihan & Utilitas', type: 'expense', color: '#F59E0B' },
  { name: 'Hiburan', type: 'expense', color: '#8B5CF6' },
  { name: 'Belanja', type: 'expense', color: '#EC4899' },
  { name: 'Kesehatan', type: 'expense', color: '#14B8A6' },
  { name: 'Lainnya', type: 'expense', color: '#64748B' },
  { name: 'Gaji & Honor', type: 'income', color: '#22C55E' },
  { name: 'Freelance', type: 'income', color: '#06B6D4' },
  { name: 'Uang Saku', type: 'income', color: '#84CC16' },
];

export function openDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(path.resolve(dbPath));
    fs.mkdirSync(dir, { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  initSchema(db);
  return db;
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      discord_user_id TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL DEFAULT 'Rani',
      timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
      language TEXT NOT NULL DEFAULT 'id',
      dm_mode INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS spaces (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL DEFAULT 'personal',
      name TEXT NOT NULL DEFAULT 'Keuangan Pribadi',
      discord_guild_id TEXT,
      discord_channel_id TEXT,
      currency TEXT NOT NULL DEFAULT 'IDR',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS space_members (
      space_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      PRIMARY KEY (space_id, user_id),
      FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wallets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      space_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'cash',
      initial_balance INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      space_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'expense',
      color TEXT NOT NULL DEFAULT '#64748B',
      archived INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      space_id INTEGER NOT NULL,
      wallet_id INTEGER NOT NULL,
      category_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      amount INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      occurred_at TEXT NOT NULL,
      deleted_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
      FOREIGN KEY (wallet_id) REFERENCES wallets(id),
      FOREIGN KEY (category_id) REFERENCES categories(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS budgets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      space_id INTEGER NOT NULL,
      category_id INTEGER,
      period TEXT NOT NULL,
      limit_amount INTEGER NOT NULL,
      alert_80_sent_at TEXT,
      alert_100_sent_at TEXT,
      FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      space_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      amount INTEGER NOT NULL DEFAULT 0,
      due_day INTEGER NOT NULL,
      next_due_date TEXT NOT NULL,
      recurrence TEXT NOT NULL DEFAULT 'monthly',
      status TEXT NOT NULL DEFAULT 'pending',
      last_reminded_h3 TEXT,
      last_reminded_h0 TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      space_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      summary TEXT NOT NULL,
      before_json TEXT,
      after_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      space_id INTEGER NOT NULL,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_tx_space_date ON transactions(space_id, occurred_at);
    CREATE INDEX IF NOT EXISTS idx_tx_deleted ON transactions(deleted_at);
    CREATE INDEX IF NOT EXISTS idx_budgets_space_period ON budgets(space_id, period);
    CREATE INDEX IF NOT EXISTS idx_audit_space_created ON audit_logs(space_id, created_at);
  `);

  // Safe non-destructive migration for multi-user accounts (preserves existing single-user data)
  const cols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  const colNames = new Set(cols.map((c) => c.name));
  if (!colNames.has('username')) {
    db.exec('ALTER TABLE users ADD COLUMN username TEXT;');
  }
  if (!colNames.has('password_hash')) {
    db.exec('ALTER TABLE users ADD COLUMN password_hash TEXT;');
  }
  if (!colNames.has('webhook_token')) {
    db.exec('ALTER TABLE users ADD COLUMN webhook_token TEXT;');
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(LOWER(username)) WHERE username IS NOT NULL;');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_webhook_token ON users(webhook_token) WHERE webhook_token IS NOT NULL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS ingested_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      space_id INTEGER NOT NULL,
      dedupe_key TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(space_id, dedupe_key),
      FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      space_id INTEGER NOT NULL,
      from_wallet_id INTEGER NOT NULL,
      to_wallet_id INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
      FOREIGN KEY (from_wallet_id) REFERENCES wallets(id),
      FOREIGN KEY (to_wallet_id) REFERENCES wallets(id)
    );

    CREATE TABLE IF NOT EXISTS savings_goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      space_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      target_amount INTEGER NOT NULL,
      current_amount INTEGER NOT NULL DEFAULT 0,
      color TEXT NOT NULL DEFAULT '#FF6B8B',
      deadline TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS debts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      space_id INTEGER NOT NULL,
      person_name TEXT NOT NULL,
      direction TEXT NOT NULL,
      amount INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL,
      settled_at TEXT,
      FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS recurring_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      space_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      amount INTEGER NOT NULL,
      category_id INTEGER NOT NULL,
      wallet_id INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      day_of_month INTEGER NOT NULL DEFAULT 1,
      last_run_month TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id),
      FOREIGN KEY (wallet_id) REFERENCES wallets(id)
    );

    CREATE TABLE IF NOT EXISTS notification_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      space_id INTEGER NOT NULL,
      package_name TEXT NOT NULL DEFAULT '',
      provider_name TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL DEFAULT '',
      text TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      transaction_id INTEGER,
      created_at TEXT NOT NULL,
      FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_transfers_space ON transfers(space_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_notif_logs_space ON notification_logs(space_id, created_at);
  `);
}

export function generateWebhookToken(): string {
  return `dbk_${crypto.randomBytes(20).toString('hex')}`;
}

export function seedDefaultCategories(db: DatabaseSync, spaceId: number): void {
  const insertCat = db.prepare(
    'INSERT INTO categories (space_id, name, type, color, archived) VALUES (?, ?, ?, ?, 0)',
  );
  for (const cat of DEFAULT_CATEGORIES) {
    insertCat.run(spaceId, cat.name, cat.type, cat.color);
  }
}

export function ensureBootstrapData(
  db: DatabaseSync,
  options: {
    ownerDiscordId?: string;
    guildId?: string | null;
    channelId?: string | null;
    seedDemo?: boolean;
  } = {},
): { userId: number; spaceId: number } {
  const existingUser = db.prepare('SELECT id FROM users ORDER BY id ASC LIMIT 1').get() as
    | { id: number }
    | undefined;
  const existingSpace = db.prepare('SELECT id FROM spaces ORDER BY id ASC LIMIT 1').get() as
    | { id: number }
    | undefined;

  if (existingUser && existingSpace) {
    // Backfill username, password_hash & webhook_token for existing single-user DBs on upgrade
    const row = db
      .prepare('SELECT username, password_hash, webhook_token FROM users WHERE id = ?')
      .get(existingUser.id) as { username: string | null; password_hash: string | null; webhook_token: string | null };
    if (!row.username) {
      db.prepare('UPDATE users SET username = ? WHERE id = ?').run('admin', existingUser.id);
    }
    if (!row.password_hash) {
      const initialPwd = process.env.DASHBOARD_PASSWORD?.trim() || 'duitbot123';
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(initialPwd), existingUser.id);
    }
    if (!row.webhook_token) {
      db.prepare('UPDATE users SET webhook_token = ? WHERE id = ?').run(generateWebhookToken(), existingUser.id);
    }
    return { userId: existingUser.id, spaceId: existingSpace.id };
  }

  const nowIso = new Date().toISOString();
  const ownerId = options.ownerDiscordId || 'local-owner';
  const initialPwd = process.env.DASHBOARD_PASSWORD?.trim() || 'duitbot123';

  const uRes = db
    .prepare(
      'INSERT INTO users (discord_user_id, username, password_hash, webhook_token, display_name, timezone, language, dm_mode, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)',
    )
    .run(
      ownerId,
      'admin',
      hashPassword(initialPwd),
      generateWebhookToken(),
      'Rani',
      process.env.DEFAULT_TIMEZONE || 'Asia/Jakarta',
      process.env.DEFAULT_LANGUAGE || 'id',
      nowIso,
    );
  const userId = Number(uRes.lastInsertRowid);

  const sRes = db
    .prepare(
      'INSERT INTO spaces (type, name, discord_guild_id, discord_channel_id, currency, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run(
      'personal',
      'Keuangan Pribadi',
      options.guildId ?? process.env.DISCORD_GUILD_ID ?? null,
      options.channelId ?? process.env.DISCORD_FINANCE_CHANNEL_ID ?? '#keuangan',
      process.env.DEFAULT_CURRENCY || 'IDR',
      nowIso,
    );
  const spaceId = Number(sRes.lastInsertRowid);

  db.prepare('INSERT INTO space_members (space_id, user_id, role) VALUES (?, ?, ?)').run(spaceId, userId, 'admin');

  seedDefaultCategories(db, spaceId);

  if (options.seedDemo !== false) {
    seedDemoFinanceData(db, spaceId, userId);
  } else {
    db.prepare(
      'INSERT INTO wallets (space_id, name, type, initial_balance, archived, created_at) VALUES (?, ?, ?, ?, 0, ?)',
    ).run(spaceId, 'Tunai', 'cash', 0, nowIso);
  }

  return { userId, spaceId };
}

export function seedDemoFinanceData(db: DatabaseSync, spaceId: number, userId: number): void {
  const now = new Date();
  const nowIso = now.toISOString();
  const period = currentYearMonth(now);

  // Wallets
  const insertWallet = db.prepare(
    'INSERT INTO wallets (space_id, name, type, initial_balance, archived, created_at) VALUES (?, ?, ?, ?, 0, ?)',
  );
  const bcaId = Number(insertWallet.run(spaceId, 'BCA Utama', 'bank', 4250000, nowIso).lastInsertRowid);
  const gopayId = Number(insertWallet.run(spaceId, 'GoPay', 'ewallet', 680000, nowIso).lastInsertRowid);
  const tunaiId = Number(insertWallet.run(spaceId, 'Tunai Dompet', 'cash', 350000, nowIso).lastInsertRowid);

  const cats = db
    .prepare('SELECT id, name FROM categories WHERE space_id = ?')
    .all(spaceId) as Array<{ id: number; name: string }>;
  const catByName = new Map(cats.map((c) => [c.name, c.id]));
  const c = (name: string) => catByName.get(name) ?? cats[0].id;

  const daysAgoIso = (daysAgo: number, hour = 12) => {
    const d = new Date(now);
    d.setDate(d.getDate() - daysAgo);
    d.setHours(hour, 15, 0, 0);
    return d.toISOString();
  };

  const insertTx = db.prepare(
    `INSERT INTO transactions
      (space_id, wallet_id, category_id, user_id, type, amount, note, occurred_at, deleted_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
  );

  // Realistic transactions for Rani (mahasiswa/pekerja muda)
  const demoTx: Array<[number, number, 'expense' | 'income', number, string, number, number]> = [
    [bcaId, c('Gaji & Honor'), 'income', 6500000, 'Gaji bulanan', 8, 9],
    [bcaId, c('Freelance'), 'income', 1450000, 'Desain landing page klien', 5, 16],
    [bcaId, c('Tagihan & Utilitas'), 'expense', 1500000, 'Bayar kos bulan ini', 7, 10],
    [bcaId, c('Tagihan & Utilitas'), 'expense', 285000, 'Internet & WiFi kos', 6, 11],
    [gopayId, c('Makan & Minum'), 'expense', 42000, 'Ayam geprek + es teh', 6, 12],
    [gopayId, c('Transportasi'), 'expense', 28000, 'Gojek ke kantor', 6, 8],
    [gopayId, c('Hiburan'), 'expense', 165000, 'Nonton bioskop IMAX', 5, 19],
    [tunaiId, c('Makan & Minum'), 'expense', 35000, 'Sarapan bubur & kopi', 5, 8],
    [bcaId, c('Belanja'), 'expense', 340000, 'Kebutuhan bulanan minimarket', 4, 17],
    [gopayId, c('Hiburan'), 'expense', 135000, 'Top up game & Discord Nitro', 4, 21],
    [gopayId, c('Transportasi'), 'expense', 45000, 'Isi bensin Pertamax', 3, 18],
    [gopayId, c('Makan & Minum'), 'expense', 68000, 'Kopi kenangan & snack bareng tim', 3, 14],
    [bcaId, c('Kesehatan'), 'expense', 120000, 'Vitamin & obat apotek', 2, 11],
    [gopayId, c('Hiburan'), 'expense', 125000, 'Langganan Spotify & Netflix', 2, 10],
    [tunaiId, c('Makan & Minum'), 'expense', 27000, 'Nasi padang makan siang', 1, 12],
    [gopayId, c('Transportasi'), 'expense', 32000, 'GrabBike pulang hujan', 1, 18],
    [gopayId, c('Makan & Minum'), 'expense', 25000, 'Makan siang warteg', 0, 12],
    // Previous month comparison sample
    [bcaId, c('Makan & Minum'), 'expense', 920000, 'Total makan bulan lalu', 33, 12],
    [bcaId, c('Tagihan & Utilitas'), 'expense', 1750000, 'Kos & listrik bulan lalu', 34, 10],
    [gopayId, c('Hiburan'), 'expense', 380000, 'Hiburan bulan lalu', 32, 20],
  ];

  for (const [walletId, catId, type, amount, note, daysAgo, hour] of demoTx) {
    const ts = daysAgoIso(daysAgo, hour);
    insertTx.run(spaceId, walletId, catId, userId, type, amount, note, ts, ts);
  }

  // Monthly Budgets (Hiburan at 85% so 80% warning alert is immediately showcased!)
  const insertBudget = db.prepare(
    `INSERT INTO budgets (space_id, category_id, period, limit_amount, alert_80_sent_at, alert_100_sent_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  insertBudget.run(spaceId, null, period, 4500000, null, null);
  insertBudget.run(spaceId, c('Makan & Minum'), period, 1200000, null, null);
  insertBudget.run(spaceId, c('Transportasi'), period, 450000, null, null);
  insertBudget.run(spaceId, c('Hiburan'), period, 500000, nowIso, null);
  insertBudget.run(spaceId, c('Tagihan & Utilitas'), period, 2100000, nowIso, null);

  // Upcoming Bill Reminders (H-2 and H-5)
  const plusDays = (n: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + n);
    return toIsoDate(d);
  };

  const insertRem = db.prepare(
    `INSERT INTO reminders (space_id, name, amount, due_day, next_due_date, recurrence, status, last_reminded_h3, last_reminded_h0, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const dueSoonDate = plusDays(2);
  const dueTodayDate = plusDays(0);
  const dueLaterDate = plusDays(9);
  insertRem.run(
    spaceId,
    'Token Listrik PLN',
    250000,
    Number(dueTodayDate.slice(8, 10)),
    dueTodayDate,
    'monthly',
    'pending',
    nowIso,
    nowIso,
    nowIso,
  );
  insertRem.run(
    spaceId,
    'Tagihan WiFi Indihome',
    315000,
    Number(dueSoonDate.slice(8, 10)),
    dueSoonDate,
    'monthly',
    'pending',
    nowIso,
    null,
    nowIso,
  );
  insertRem.run(
    spaceId,
    'Cicilan Laptop',
    850000,
    Number(dueLaterDate.slice(8, 10)),
    dueLaterDate,
    'monthly',
    'pending',
    null,
    null,
    nowIso,
  );

  // Seed Notifications matching budget 80% & H-0 bill
  const insertNotif = db.prepare(
    'INSERT INTO notifications (space_id, kind, title, body, read, created_at) VALUES (?, ?, ?, ?, 0, ?)',
  );
  insertNotif.run(
    spaceId,
    'budget_80',
    'Peringatan Anggaran 80% — Hiburan',
    'Pengeluaran kategori "Hiburan" sudah mencapai 85% (Rp425.000 / Rp500.000) dari batas bulan ini.',
    nowIso,
  );
  insertNotif.run(
    spaceId,
    'bill_h0',
    'Tagihan Jatuh Tempo Hari Ini — Token Listrik PLN',
    'Tagihan "Token Listrik PLN" sebesar Rp250.000 jatuh tempo hari ini. Klik Tandai Lunas jika sudah dibayar.',
    nowIso,
  );

  // Seed initial audit log
  db.prepare(
    `INSERT INTO audit_logs (space_id, user_id, action, entity_type, entity_id, summary, before_json, after_json, created_at)
     VALUES (?, ?, ?, ?, NULL, ?, NULL, NULL, ?)`,
  ).run(spaceId, userId, 'setup.init', 'space', 'Inisialisasi ruang keuangan pribadi & data awal DuitBot', nowIso);
}

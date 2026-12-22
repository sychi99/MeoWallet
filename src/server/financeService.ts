import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { currentYearMonth, formatMoney, toIsoDate } from '../shared/format.js';
import { t } from '../shared/i18n.js';
import type {
  AuditLog,
  BankNotificationLog,
  BudgetItem,
  Category,
  CategoryBreakdownItem,
  Currency,
  DailySeriesPoint,
  DebtDirection,
  DebtItem,
  DebtStatus,
  FinanceSpace,
  Language,
  NotificationItem,
  PeriodKey,
  RecurringTransaction,
  Reminder,
  ReminderRecurrence,
  SavingsGoal,
  SummaryReport,
  Transaction,
  TransactionType,
  UserProfile,
  Wallet,
  WalletTransfer,
  WalletType,
} from '../shared/types.js';
import { hashPassword, verifyPasswordHash } from './auth.js';
import { type IncomingNotificationPayload, parseBankNotification } from './bankNotificationParser.js';
import { ensureBootstrapData, generateWebhookToken, seedDefaultCategories } from './db.js';

export interface CreateTransactionInput {
  type: TransactionType;
  amount: number;
  categoryId: number;
  walletId: number;
  note: string;
  occurredAt?: string;
}

export interface UpdateTransactionInput {
  type?: TransactionType;
  amount?: number;
  categoryId?: number;
  walletId?: number;
  note?: string;
  occurredAt?: string;
}

export class FinanceService {
  readonly db: DatabaseSync;
  private spaceId: number;
  private userId: number;

  constructor(db: DatabaseSync, options?: { seedDemo?: boolean; userId?: number; spaceId?: number }) {
    this.db = db;
    if (options?.userId && options?.spaceId) {
      this.userId = options.userId;
      this.spaceId = options.spaceId;
    } else {
      const boot = ensureBootstrapData(db, { seedDemo: options?.seedDemo });
      this.userId = boot.userId;
      this.spaceId = boot.spaceId;
    }
  }

  forContext(userId: number, spaceId: number): FinanceService {
    return new FinanceService(this.db, { userId, spaceId });
  }

  countUsers(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
    return Number(row.cnt);
  }

  getAdminUsersOverview(): {
    totalUsers: number;
    activeLast7Days: number;
    users: Array<{
      id: number;
      username: string;
      displayName: string;
      createdAt: string;
      transactionCount: number;
      lastActivityAt: string | null;
      discordLinked: boolean;
    }>;
  } {
    const cutoff7d = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const rows = this.db
      .prepare(
        `SELECT
           u.id,
           COALESCE(u.username, 'admin') AS username,
           u.display_name,
           u.discord_user_id,
           u.created_at,
           COUNT(CASE WHEN tx.deleted_at IS NULL THEN tx.id END) AS tx_count,
           MAX(CASE WHEN tx.deleted_at IS NULL THEN tx.created_at END) AS last_tx_at
         FROM users u
         LEFT JOIN transactions tx ON tx.user_id = u.id
         GROUP BY u.id
         ORDER BY u.id ASC`,
      )
      .all() as Array<Record<string, unknown>>;

    const users = rows.map((r) => {
      const discordId = String(r.discord_user_id || '');
      return {
        id: Number(r.id),
        username: String(r.username),
        displayName: String(r.display_name),
        createdAt: String(r.created_at),
        transactionCount: Number(r.tx_count || 0),
        lastActivityAt: r.last_tx_at ? String(r.last_tx_at) : null,
        discordLinked: /^\d{17,20}$/.test(discordId),
      };
    });

    const activeLast7Days = users.filter((u) => u.lastActivityAt && u.lastActivityAt >= cutoff7d).length;
    return {
      totalUsers: users.length,
      activeLast7Days,
      users,
    };
  }

  findContextByUserId(userId: number): { userId: number; spaceId: number } | null {
    const row = this.db
      .prepare('SELECT user_id, space_id FROM space_members WHERE user_id = ? ORDER BY space_id ASC LIMIT 1')
      .get(userId) as { user_id: number; space_id: number } | undefined;
    return row ? { userId: Number(row.user_id), spaceId: Number(row.space_id) } : null;
  }

  findContextByDiscordUserId(discordUserId: string): { userId: number; spaceId: number } | null {
    const row = this.db
      .prepare(
        `SELECT u.id AS user_id, sm.space_id
         FROM users u
         JOIN space_members sm ON sm.user_id = u.id
         WHERE u.discord_user_id = ?
         ORDER BY sm.space_id ASC LIMIT 1`,
      )
      .get(discordUserId) as { user_id: number; space_id: number } | undefined;
    return row ? { userId: Number(row.user_id), spaceId: Number(row.space_id) } : null;
  }

  registerUser(input: {
    username: string;
    displayName: string;
    password: string;
    discordUserId?: string;
  }): { userId: number; spaceId: number; username: string; displayName: string } {
    const username = input.username.trim().toLowerCase();
    const existing = this.db
      .prepare('SELECT id FROM users WHERE LOWER(username) = ?')
      .get(username) as { id: number } | undefined;
    if (existing) {
      throw new Error(`Username "${username}" sudah digunakan. Pilih username lain.`);
    }

    const nowIso = new Date().toISOString();
    const discordId = input.discordUserId?.trim() || `web-${username}-${Date.now()}`;
    const uRes = this.db
      .prepare(
        `INSERT INTO users (discord_user_id, username, password_hash, webhook_token, display_name, timezone, language, dm_mode, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      )
      .run(
        discordId,
        username,
        hashPassword(input.password),
        generateWebhookToken(),
        input.displayName.trim(),
        process.env.DEFAULT_TIMEZONE || 'Asia/Jakarta',
        process.env.DEFAULT_LANGUAGE || 'id',
        nowIso,
      );
    const userId = Number(uRes.lastInsertRowid);

    const sRes = this.db
      .prepare(
        `INSERT INTO spaces (type, name, discord_guild_id, discord_channel_id, currency, created_at)
         VALUES ('personal', ?, NULL, '#keuangan', ?, ?)`,
      )
      .run(`Keuangan ${input.displayName.trim()}`, process.env.DEFAULT_CURRENCY || 'IDR', nowIso);
    const spaceId = Number(sRes.lastInsertRowid);

    this.db.prepare('INSERT INTO space_members (space_id, user_id, role) VALUES (?, ?, ?)').run(spaceId, userId, 'admin');
    seedDefaultCategories(this.db, spaceId);
    this.db
      .prepare(
        'INSERT INTO wallets (space_id, name, type, initial_balance, archived, created_at) VALUES (?, ?, ?, 0, 0, ?)',
      )
      .run(spaceId, 'Tunai', 'cash', nowIso);

    this.forContext(userId, spaceId).logAudit(
      'account.register',
      'user',
      userId,
      `Akun baru terdaftar (@${username}) dengan ruang keuangan pribadi`,
      null,
      { username, displayName: input.displayName.trim() },
    );

    return { userId, spaceId, username, displayName: input.displayName.trim() };
  }

  authenticateUser(
    username: string,
    password: string,
  ): { userId: number; spaceId: number; username: string; displayName: string } | null {
    const row = this.db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.password_hash, sm.space_id
         FROM users u
         JOIN space_members sm ON sm.user_id = u.id
         WHERE LOWER(u.username) = ?
         ORDER BY sm.space_id ASC LIMIT 1`,
      )
      .get(username.trim().toLowerCase()) as
      | { id: number; username: string; display_name: string; password_hash: string | null; space_id: number }
      | undefined;

    if (!row || !row.password_hash) return null;
    if (!verifyPasswordHash(password, row.password_hash)) return null;
    return {
      userId: Number(row.id),
      spaceId: Number(row.space_id),
      username: String(row.username),
      displayName: String(row.display_name),
    };
  }

  changePassword(currentPassword: string, newPassword: string): void {
    if (newPassword.length < 6) {
      throw new Error('Password baru minimal 6 karakter.');
    }
    const row = this.db
      .prepare('SELECT password_hash FROM users WHERE id = ?')
      .get(this.userId) as { password_hash: string | null } | undefined;
    if (!row?.password_hash || !verifyPasswordHash(currentPassword, row.password_hash)) {
      throw new Error('Password saat ini tidak cocok.');
    }
    this.db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), this.userId);
    this.logAudit('account.password', 'user', this.userId, 'Password akun diperbarui', null, null);
  }

  findContextByWebhookToken(token: string): { userId: number; spaceId: number } | null {
    const clean = token.trim();
    if (!clean) return null;
    const row = this.db
      .prepare(
        `SELECT u.id AS user_id, sm.space_id
         FROM users u
         JOIN space_members sm ON sm.user_id = u.id
         WHERE u.webhook_token = ?
         ORDER BY sm.space_id ASC LIMIT 1`,
      )
      .get(clean) as { user_id: number; space_id: number } | undefined;
    return row ? { userId: Number(row.user_id), spaceId: Number(row.space_id) } : null;
  }

  getWebhookToken(): string {
    const row = this.db.prepare('SELECT webhook_token FROM users WHERE id = ?').get(this.userId) as
      | { webhook_token: string | null }
      | undefined;
    if (row?.webhook_token) return row.webhook_token;
    const fresh = generateWebhookToken();
    this.db.prepare('UPDATE users SET webhook_token = ? WHERE id = ?').run(fresh, this.userId);
    return fresh;
  }

  rotateWebhookToken(): string {
    const fresh = generateWebhookToken();
    this.db.prepare('UPDATE users SET webhook_token = ? WHERE id = ?').run(fresh, this.userId);
    this.logAudit('integration.token.rotate', 'user', this.userId, 'Personal Auto-Capture API Token direset', null, null);
    return fresh;
  }

  private logBankNotification(entry: {
    packageName: string;
    providerName: string;
    title: string;
    text: string;
    status: 'recorded' | 'ignored' | 'duplicate';
    reason: string;
    transactionId: number | null;
  }): void {
    this.db
      .prepare(
        `INSERT INTO notification_logs
         (space_id, package_name, provider_name, title, text, status, reason, transaction_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        this.spaceId,
        entry.packageName.slice(0, 120),
        entry.providerName.slice(0, 60),
        entry.title.slice(0, 200),
        entry.text.slice(0, 400),
        entry.status,
        entry.reason.slice(0, 200),
        entry.transactionId,
        new Date().toISOString(),
      );
    // Keep only latest 50 notification logs per space
    this.db
      .prepare(
        `DELETE FROM notification_logs
         WHERE space_id = ? AND id NOT IN (
           SELECT id FROM notification_logs WHERE space_id = ? ORDER BY id DESC LIMIT 50
         )`,
      )
      .run(this.spaceId, this.spaceId);
  }

  listBankNotificationLogs(limit = 30): BankNotificationLog[] {
    const rows = this.db
      .prepare('SELECT * FROM notification_logs WHERE space_id = ? ORDER BY id DESC LIMIT ?')
      .all(this.spaceId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: Number(r.id),
      spaceId: Number(r.space_id),
      packageName: String(r.package_name || ''),
      providerName: String(r.provider_name || ''),
      title: String(r.title || ''),
      text: String(r.text || ''),
      status: r.status as 'recorded' | 'ignored' | 'duplicate',
      reason: String(r.reason || ''),
      transactionId: r.transaction_id === null ? null : Number(r.transaction_id),
      createdAt: String(r.created_at),
    }));
  }

  ingestBankNotification(payload: IncomingNotificationPayload): {
    ok: boolean;
    recorded: boolean;
    duplicate?: boolean;
    ignored?: boolean;
    reason?: string;
    transaction?: Transaction;
    alerts?: NotificationItem[];
  } {
    const res = parseBankNotification(payload, this.listCategories(), this.listWallets());
    if (!res.ok) {
      this.logBankNotification({
        packageName: payload.packageName || payload.appName || '',
        providerName: payload.appName || payload.packageName || 'Unknown',
        title: payload.title || '',
        text: payload.text || '',
        status: 'ignored',
        reason: res.reason,
        transactionId: null,
      });
      return { ok: true, recorded: false, ignored: true, reason: res.reason };
    }

    const { parsed } = res;
    // Smart deduplication:
    // - If Android sends exact sbn.getPostTime(), use postTime + normalized text so
    //   re-delivered unread notifications are blocked while a new transaction seconds later
    //   (even with the exact same amount!) is ALWAYS captured.
    // - Otherwise (manual/MacroDroid webhook), use a 15-second bucket + normalized text.
    const normText = `${payload.title || ''}|${payload.text || ''}`.trim().toLowerCase().replace(/\s+/g, ' ');
    const timeKey =
      typeof payload.postTime === 'number' && Number.isFinite(payload.postTime) && payload.postTime > 0
        ? `pt:${Math.floor(payload.postTime)}`
        : `b15:${Math.floor(Date.now() / 15_000)}`;
    const dedupeKey = crypto
      .createHash('sha256')
      .update(`${parsed.providerName}|${parsed.type}|${parsed.amount}|${normText}|${timeKey}`)
      .digest('hex')
      .slice(0, 24);

    try {
      this.db
        .prepare('INSERT INTO ingested_notifications (space_id, dedupe_key, created_at) VALUES (?, ?, ?)')
        .run(this.spaceId, dedupeKey, new Date().toISOString());
    } catch {
      this.logBankNotification({
        packageName: payload.packageName || '',
        providerName: parsed.providerName,
        title: payload.title || '',
        text: payload.text || '',
        status: 'duplicate',
        reason: 'Transaksi notifikasi duplikat diabaikan.',
        transactionId: null,
      });
      return { ok: true, recorded: false, duplicate: true, reason: 'Transaksi notifikasi duplikat diabaikan.' };
    }

    // Auto-create wallet if bank/e-wallet doesn't exist yet in user's space
    let walletId = parsed.walletId;
    if (!walletId) {
      const createdWallet = this.createWallet({
        name: parsed.providerName,
        type: parsed.walletType,
        initialBalance: 0,
      });
      walletId = createdWallet.id;
    }

    const { transaction, alerts } = this.createTransaction({
      type: parsed.type,
      amount: parsed.amount,
      categoryId: parsed.categoryId,
      walletId,
      note: parsed.note,
    });

    this.logBankNotification({
      packageName: payload.packageName || '',
      providerName: parsed.providerName,
      title: payload.title || '',
      text: payload.text || '',
      status: 'recorded',
      reason: `${parsed.type === 'income' ? '+' : '-'}Rp${parsed.amount.toLocaleString('id-ID')} (${parsed.categoryName})`,
      transactionId: transaction.id,
    });

    return { ok: true, recorded: true, transaction, alerts };
  }

  getContextIds() {
    return { userId: this.userId, spaceId: this.spaceId };
  }

  getUser(): UserProfile {
    const row = this.db
      .prepare('SELECT id, username, discord_user_id, display_name, timezone, language, dm_mode, created_at FROM users WHERE id = ?')
      .get(this.userId) as Record<string, unknown>;
    return {
      id: Number(row.id),
      username: row.username ? String(row.username) : 'admin',
      discordUserId: String(row.discord_user_id),
      displayName: String(row.display_name),
      timezone: String(row.timezone),
      language: (row.language === 'en' ? 'en' : 'id') as Language,
      dmMode: Boolean(row.dm_mode),
      createdAt: String(row.created_at),
    };
  }

  getSpace(): FinanceSpace {
    const row = this.db
      .prepare('SELECT id, type, name, discord_guild_id, discord_channel_id, currency, created_at FROM spaces WHERE id = ?')
      .get(this.spaceId) as Record<string, unknown>;
    return {
      id: Number(row.id),
      type: row.type === 'shared' ? 'shared' : 'personal',
      name: String(row.name),
      discordGuildId: row.discord_guild_id ? String(row.discord_guild_id) : null,
      discordChannelId: row.discord_channel_id ? String(row.discord_channel_id) : null,
      currency: (row.currency as Currency) || 'IDR',
      createdAt: String(row.created_at),
    };
  }

  updateSettings(patch: {
    displayName?: string;
    discordUserId?: string;
    language?: Language;
    timezone?: string;
    dmMode?: boolean;
    currency?: Currency;
    discordChannelId?: string;
    spaceName?: string;
  }): { user: UserProfile; space: FinanceSpace } {
    const before = { user: this.getUser(), space: this.getSpace() };
    if (patch.language || patch.timezone || patch.dmMode !== undefined || patch.displayName || patch.discordUserId) {
      this.db
        .prepare(
          `UPDATE users
           SET display_name = COALESCE(?, display_name),
               discord_user_id = COALESCE(?, discord_user_id),
               language = COALESCE(?, language),
               timezone = COALESCE(?, timezone),
               dm_mode = COALESCE(?, dm_mode)
           WHERE id = ?`,
        )
        .run(
          patch.displayName ?? null,
          patch.discordUserId?.trim() || null,
          patch.language ?? null,
          patch.timezone ?? null,
          patch.dmMode === undefined ? null : patch.dmMode ? 1 : 0,
          this.userId,
        );
    }
    if (patch.currency || patch.discordChannelId !== undefined || patch.spaceName) {
      this.db
        .prepare(
          `UPDATE spaces
           SET currency = COALESCE(?, currency),
               discord_channel_id = COALESCE(?, discord_channel_id),
               name = COALESCE(?, name)
           WHERE id = ?`,
        )
        .run(patch.currency ?? null, patch.discordChannelId ?? null, patch.spaceName ?? null, this.spaceId);
    }
    const after = { user: this.getUser(), space: this.getSpace() };
    this.logAudit('settings.update', 'space', this.spaceId, 'Perbarui pengaturan ruang keuangan', before, after);
    return after;
  }

  // ---------- Wallets ----------
  listWallets(includeArchived = false): Wallet[] {
    const sql = `
      SELECT
        w.id, w.space_id, w.name, w.type, w.initial_balance, w.archived, w.created_at,
        COALESCE((SELECT SUM(tx.amount) FROM transactions tx WHERE tx.wallet_id = w.id AND tx.space_id = w.space_id AND tx.deleted_at IS NULL AND tx.type = 'income'), 0) AS total_income,
        COALESCE((SELECT SUM(tx.amount) FROM transactions tx WHERE tx.wallet_id = w.id AND tx.space_id = w.space_id AND tx.deleted_at IS NULL AND tx.type = 'expense'), 0) AS total_expense,
        COALESCE((SELECT SUM(tr.amount) FROM transfers tr WHERE tr.to_wallet_id = w.id AND tr.space_id = w.space_id), 0) AS transfer_in,
        COALESCE((SELECT SUM(tr.amount) FROM transfers tr WHERE tr.from_wallet_id = w.id AND tr.space_id = w.space_id), 0) AS transfer_out
      FROM wallets w
      WHERE w.space_id = ? ${includeArchived ? '' : 'AND w.archived = 0'}
      ORDER BY w.id ASC
    `;
    const rows = this.db.prepare(sql).all(this.spaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => {
      const initialBalance = Number(r.initial_balance);
      const totalIncome = Number(r.total_income);
      const totalExpense = Number(r.total_expense);
      const transferIn = Number(r.transfer_in);
      const transferOut = Number(r.transfer_out);
      return {
        id: Number(r.id),
        spaceId: Number(r.space_id),
        name: String(r.name),
        type: (r.type as WalletType) || 'cash',
        initialBalance,
        totalIncome,
        totalExpense,
        balance: initialBalance + totalIncome - totalExpense + transferIn - transferOut,
        archived: Boolean(r.archived),
        createdAt: String(r.created_at),
      };
    });
  }

  createWallet(input: { name: string; type: WalletType; initialBalance: number }): Wallet {
    const name = input.name.trim();
    if (!name) throw new Error('Nama dompet wajib diisi.');
    const initial = Math.round(input.initialBalance || 0);
    const nowIso = new Date().toISOString();
    const res = this.db
      .prepare('INSERT INTO wallets (space_id, name, type, initial_balance, archived, created_at) VALUES (?, ?, ?, ?, 0, ?)')
      .run(this.spaceId, name, input.type, initial, nowIso);
    const id = Number(res.lastInsertRowid);
    const created = this.listWallets(true).find((w) => w.id === id)!;
    this.logAudit('wallet.create', 'wallet', id, `Tambah dompet ${name}`, null, created);
    return created;
  }

  archiveWallet(id: number): void {
    const activeWallets = this.listWallets(false);
    if (activeWallets.length <= 1) {
      throw new Error('Minimal harus ada 1 dompet aktif.');
    }
    this.db.prepare('UPDATE wallets SET archived = 1 WHERE id = ? AND space_id = ?').run(id, this.spaceId);
    this.logAudit('wallet.archive', 'wallet', id, `Arsipkan dompet #${id}`, null, { archived: true });
  }

  // ---------- Categories ----------
  listCategories(includeArchived = false): Category[] {
    const rows = this.db
      .prepare(
        `SELECT id, space_id, name, type, color, archived
         FROM categories
         WHERE space_id = ? ${includeArchived ? '' : 'AND archived = 0'}
         ORDER BY type ASC, id ASC`,
      )
      .all(this.spaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: Number(r.id),
      spaceId: Number(r.space_id),
      name: String(r.name),
      type: r.type === 'income' ? 'income' : 'expense',
      color: String(r.color),
      archived: Boolean(r.archived),
    }));
  }

  createCategory(input: { name: string; type: TransactionType; color?: string }): Category {
    const name = input.name.trim();
    if (!name) throw new Error('Nama kategori wajib diisi.');
    const color = input.color || (input.type === 'income' ? '#22C55E' : '#3B82F6');
    const res = this.db
      .prepare('INSERT INTO categories (space_id, name, type, color, archived) VALUES (?, ?, ?, ?, 0)')
      .run(this.spaceId, name, input.type, color);
    const id = Number(res.lastInsertRowid);
    const created = this.listCategories(true).find((c) => c.id === id)!;
    this.logAudit('category.create', 'category', id, `Tambah kategori ${name}`, null, created);
    return created;
  }

  updateCategory(id: number, patch: { name?: string; color?: string; archived?: boolean }): Category {
    const before = this.listCategories(true).find((c) => c.id === id);
    if (!before) throw new Error('Kategori tidak ditemukan.');
    this.db
      .prepare(
        `UPDATE categories
         SET name = COALESCE(?, name),
             color = COALESCE(?, color),
             archived = COALESCE(?, archived)
         WHERE id = ? AND space_id = ?`,
      )
      .run(
        patch.name?.trim() || null,
        patch.color ?? null,
        patch.archived === undefined ? null : patch.archived ? 1 : 0,
        id,
        this.spaceId,
      );
    const after = this.listCategories(true).find((c) => c.id === id)!;
    this.logAudit('category.update', 'category', id, `Ubah kategori ${after.name}`, before, after);
    return after;
  }

  // ---------- Transactions ----------
  private mapTransactionRow(r: Record<string, unknown>): Transaction {
    return {
      id: Number(r.id),
      spaceId: Number(r.space_id),
      walletId: Number(r.wallet_id),
      walletName: String(r.wallet_name),
      categoryId: Number(r.category_id),
      categoryName: String(r.category_name),
      categoryColor: String(r.category_color),
      userId: Number(r.user_id),
      type: r.type === 'income' ? 'income' : 'expense',
      amount: Number(r.amount),
      note: String(r.note),
      occurredAt: String(r.occurred_at),
      deletedAt: r.deleted_at ? String(r.deleted_at) : null,
      createdAt: String(r.created_at),
    };
  }

  getTransactionById(id: number, includeDeleted = false): Transaction | null {
    const row = this.db
      .prepare(
        `SELECT tx.*, w.name AS wallet_name, c.name AS category_name, c.color AS category_color
         FROM transactions tx
         JOIN wallets w ON w.id = tx.wallet_id
         JOIN categories c ON c.id = tx.category_id
         WHERE tx.id = ? AND tx.space_id = ? ${includeDeleted ? '' : 'AND tx.deleted_at IS NULL'}`,
      )
      .get(id, this.spaceId) as Record<string, unknown> | undefined;
    return row ? this.mapTransactionRow(row) : null;
  }

  listTransactions(filters: {
    period?: PeriodKey;
    type?: TransactionType;
    categoryId?: number;
    walletId?: number;
    search?: string;
    limit?: number;
  } = {}): Transaction[] {
    const where: string[] = ['tx.space_id = ?', 'tx.deleted_at IS NULL'];
    const params: Array<string | number> = [this.spaceId];

    if (filters.period && filters.period !== 'all') {
      const { startIso, endIso } = this.getPeriodBounds(filters.period);
      where.push('tx.occurred_at >= ?', 'tx.occurred_at <= ?');
      params.push(startIso, endIso);
    }
    if (filters.type) {
      where.push('tx.type = ?');
      params.push(filters.type);
    }
    if (filters.categoryId) {
      where.push('tx.category_id = ?');
      params.push(filters.categoryId);
    }
    if (filters.walletId) {
      where.push('tx.wallet_id = ?');
      params.push(filters.walletId);
    }
    if (filters.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      where.push('(LOWER(tx.note) LIKE ? OR LOWER(c.name) LIKE ? OR LOWER(w.name) LIKE ?)');
      params.push(q, q, q);
    }

    const limit = Math.min(Math.max(filters.limit ?? 200, 1), 1000);
    const rows = this.db
      .prepare(
        `SELECT tx.*, w.name AS wallet_name, c.name AS category_name, c.color AS category_color
         FROM transactions tx
         JOIN wallets w ON w.id = tx.wallet_id
         JOIN categories c ON c.id = tx.category_id
         WHERE ${where.join(' AND ')}
         ORDER BY tx.occurred_at DESC, tx.id DESC
         LIMIT ?`,
      )
      .all(...params, limit) as Array<Record<string, unknown>>;

    return rows.map((r) => this.mapTransactionRow(r));
  }

  createTransaction(input: CreateTransactionInput): {
    transaction: Transaction;
    alerts: NotificationItem[];
  } {
    const amount = Math.round(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Jumlah harus berupa angka positif.');
    }
    const nowIso = new Date().toISOString();
    const occurredAt = input.occurredAt || nowIso;

    const res = this.db
      .prepare(
        `INSERT INTO transactions
          (space_id, wallet_id, category_id, user_id, type, amount, note, occurred_at, deleted_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
      )
      .run(
        this.spaceId,
        input.walletId,
        input.categoryId,
        this.userId,
        input.type,
        amount,
        input.note.trim() || '-',
        occurredAt,
        nowIso,
      );

    const id = Number(res.lastInsertRowid);
    const tx = this.getTransactionById(id)!;
    const space = this.getSpace();
    this.logAudit(
      'transaction.create',
      'transaction',
      id,
      `${tx.type === 'income' ? '+' : '-'}${formatMoney(tx.amount, space.currency)} ${tx.categoryName} (${tx.note})`,
      null,
      tx,
    );

    const alerts = tx.type === 'expense' ? this.evaluateBudgetAlerts(occurredAt.slice(0, 7)) : [];
    return { transaction: tx, alerts };
  }

  updateTransaction(id: number, patch: UpdateTransactionInput): {
    transaction: Transaction;
    alerts: NotificationItem[];
  } {
    const before = this.getTransactionById(id);
    if (!before) throw new Error(`Transaksi #${id} tidak ditemukan.`);

    const nextAmount = patch.amount !== undefined ? Math.round(patch.amount) : before.amount;
    if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
      throw new Error('Jumlah harus berupa angka positif.');
    }

    this.db
      .prepare(
        `UPDATE transactions
         SET type = ?, amount = ?, category_id = ?, wallet_id = ?, note = ?, occurred_at = ?
         WHERE id = ? AND space_id = ?`,
      )
      .run(
        patch.type ?? before.type,
        nextAmount,
        patch.categoryId ?? before.categoryId,
        patch.walletId ?? before.walletId,
        patch.note !== undefined ? patch.note.trim() : before.note,
        patch.occurredAt ?? before.occurredAt,
        id,
        this.spaceId,
      );

    const after = this.getTransactionById(id)!;
    this.logAudit('transaction.update', 'transaction', id, `Ubah transaksi #${id}: ${after.note}`, before, after);
    const alerts = after.type === 'expense' ? this.evaluateBudgetAlerts(after.occurredAt.slice(0, 7)) : [];
    return { transaction: after, alerts };
  }

  deleteTransaction(id: number): Transaction {
    const before = this.getTransactionById(id);
    if (!before) throw new Error(`Transaksi #${id} tidak ditemukan.`);
    const nowIso = new Date().toISOString();
    this.db
      .prepare('UPDATE transactions SET deleted_at = ? WHERE id = ? AND space_id = ?')
      .run(nowIso, id, this.spaceId);
    this.logAudit('transaction.delete', 'transaction', id, `Hapus transaksi #${id}: ${before.note}`, before, {
      deletedAt: nowIso,
    });
    return before;
  }

  // Undo last mutating transaction action within 60 seconds (FR-12 & !batal)
  getUndoCandidate(): { auditId: number; summary: string; expiresAt: string } | null {
    const cutoff = new Date(Date.now() - 60_000).toISOString();
    const row = this.db
      .prepare(
        `SELECT id, action, entity_type, entity_id, summary, created_at
         FROM audit_logs
         WHERE space_id = ?
           AND entity_type = 'transaction'
           AND action IN ('transaction.create', 'transaction.update', 'transaction.delete')
           AND created_at >= ?
         ORDER BY id DESC LIMIT 1`,
      )
      .get(this.spaceId, cutoff) as Record<string, unknown> | undefined;

    if (!row) return null;

    // Make sure it wasn't already undone right after
    const newerUndo = this.db
      .prepare(
        `SELECT id FROM audit_logs
         WHERE space_id = ? AND action = 'transaction.undo' AND id > ?
         LIMIT 1`,
      )
      .get(this.spaceId, Number(row.id));
    if (newerUndo) return null;

    const expiresAt = new Date(new Date(String(row.created_at)).getTime() + 60_000).toISOString();
    return {
      auditId: Number(row.id),
      summary: String(row.summary),
      expiresAt,
    };
  }

  undoLastAction(): { undone: boolean; summary: string } {
    const candidate = this.getUndoCandidate();
    if (!candidate) {
      return { undone: false, summary: '' };
    }
    const row = this.db
      .prepare('SELECT id, action, entity_id, before_json, after_json, summary FROM audit_logs WHERE id = ?')
      .get(candidate.auditId) as Record<string, unknown>;

    const action = String(row.action);
    const entityId = Number(row.entity_id);
    const before = row.before_json ? (JSON.parse(String(row.before_json)) as Transaction) : null;

    if (action === 'transaction.create') {
      this.db
        .prepare('UPDATE transactions SET deleted_at = ? WHERE id = ? AND space_id = ?')
        .run(new Date().toISOString(), entityId, this.spaceId);
    } else if (action === 'transaction.delete') {
      this.db
        .prepare('UPDATE transactions SET deleted_at = NULL WHERE id = ? AND space_id = ?')
        .run(entityId, this.spaceId);
    } else if (action === 'transaction.update' && before) {
      this.db
        .prepare(
          `UPDATE transactions
           SET type = ?, amount = ?, category_id = ?, wallet_id = ?, note = ?, occurred_at = ?
           WHERE id = ? AND space_id = ?`,
        )
        .run(
          before.type,
          before.amount,
          before.categoryId,
          before.walletId,
          before.note,
          before.occurredAt,
          entityId,
          this.spaceId,
        );
    }

    this.logAudit('transaction.undo', 'transaction', entityId, `Batalkan aksi: ${String(row.summary)}`, null, {
      undoneAuditId: candidate.auditId,
    });
    return { undone: true, summary: String(row.summary) };
  }

  // ---------- Budgets & 80%/100% Threshold Alerts (FR-21 & FR-22) ----------
  listBudgets(period = currentYearMonth()): BudgetItem[] {
    const rows = this.db
      .prepare(
        `SELECT b.*, c.name AS category_name, c.color AS category_color
         FROM budgets b
         LEFT JOIN categories c ON c.id = b.category_id
         WHERE b.space_id = ? AND b.period = ?
         ORDER BY CASE WHEN b.category_id IS NULL THEN 0 ELSE 1 END, b.id ASC`,
      )
      .all(this.spaceId, period) as Array<Record<string, unknown>>;

    return rows.map((r) => {
      const categoryId = r.category_id === null ? null : Number(r.category_id);
      const spentRow = (
        categoryId === null
          ? this.db
              .prepare(
                `SELECT COALESCE(SUM(amount), 0) AS spent
                 FROM transactions
                 WHERE space_id = ? AND deleted_at IS NULL AND type = 'expense' AND substr(occurred_at, 1, 7) = ?`,
              )
              .get(this.spaceId, period)
          : this.db
              .prepare(
                `SELECT COALESCE(SUM(amount), 0) AS spent
                 FROM transactions
                 WHERE space_id = ? AND deleted_at IS NULL AND type = 'expense'
                   AND category_id = ? AND substr(occurred_at, 1, 7) = ?`,
              )
              .get(this.spaceId, categoryId, period)
      ) as { spent: number };

      const limitAmount = Number(r.limit_amount);
      const spentAmount = Number(spentRow.spent);
      const remainingAmount = limitAmount - spentAmount;
      const percentUsed = limitAmount > 0 ? Math.round((spentAmount / limitAmount) * 100) : 0;
      const status: BudgetItem['status'] =
        percentUsed >= 100 ? 'exceeded' : percentUsed >= 80 ? 'warning' : 'safe';

      return {
        id: Number(r.id),
        spaceId: Number(r.space_id),
        categoryId,
        categoryName: r.category_name ? String(r.category_name) : null,
        categoryColor: r.category_color ? String(r.category_color) : null,
        period: String(r.period),
        limitAmount,
        spentAmount,
        remainingAmount,
        percentUsed,
        status,
        alert80SentAt: r.alert_80_sent_at ? String(r.alert_80_sent_at) : null,
        alert100SentAt: r.alert_100_sent_at ? String(r.alert_100_sent_at) : null,
      };
    });
  }

  upsertBudget(input: { categoryId: number | null; limitAmount: number; period?: string }): {
    budget: BudgetItem;
    alerts: NotificationItem[];
  } {
    const period = input.period || currentYearMonth();
    const limitAmount = Math.round(input.limitAmount);
    if (!Number.isFinite(limitAmount) || limitAmount <= 0) {
      throw new Error('Batas anggaran harus berupa angka positif.');
    }

    const existing = (
      input.categoryId === null
        ? this.db
            .prepare('SELECT id FROM budgets WHERE space_id = ? AND category_id IS NULL AND period = ?')
            .get(this.spaceId, period)
        : this.db
            .prepare('SELECT id FROM budgets WHERE space_id = ? AND category_id = ? AND period = ?')
            .get(this.spaceId, input.categoryId, period)
    ) as { id: number } | undefined;

    let budgetId: number;
    if (existing) {
      this.db
        .prepare(
          'UPDATE budgets SET limit_amount = ?, alert_80_sent_at = NULL, alert_100_sent_at = NULL WHERE id = ?',
        )
        .run(limitAmount, existing.id);
      budgetId = existing.id;
    } else {
      const res = this.db
        .prepare('INSERT INTO budgets (space_id, category_id, period, limit_amount) VALUES (?, ?, ?, ?)')
        .run(this.spaceId, input.categoryId, period, limitAmount);
      budgetId = Number(res.lastInsertRowid);
    }

    const alerts = this.evaluateBudgetAlerts(period);
    const budget = this.listBudgets(period).find((b) => b.id === budgetId)!;
    this.logAudit(
      'budget.upsert',
      'budget',
      budgetId,
      `Atur anggaran ${budget.categoryName ?? 'Total Bulanan'} (${period}) = ${formatMoney(limitAmount)}`,
      null,
      budget,
    );
    return { budget, alerts };
  }

  deleteBudget(id: number): void {
    this.db.prepare('DELETE FROM budgets WHERE id = ? AND space_id = ?').run(id, this.spaceId);
    this.logAudit('budget.delete', 'budget', id, `Hapus anggaran #${id}`, null, null);
  }

  evaluateBudgetAlerts(period = currentYearMonth()): NotificationItem[] {
    const budgets = this.listBudgets(period);
    const lang = this.getUser().language;
    const dict = t(lang);
    const nowIso = new Date().toISOString();
    const newlyTriggered: NotificationItem[] = [];

    for (const b of budgets) {
      const label = b.categoryName ?? (lang === 'id' ? 'Total Bulanan' : 'Monthly Total');
      if (b.percentUsed >= 100 && !b.alert100SentAt) {
        this.db.prepare('UPDATE budgets SET alert_100_sent_at = ?, alert_80_sent_at = COALESCE(alert_80_sent_at, ?) WHERE id = ?')
          .run(nowIso, nowIso, b.id);
        newlyTriggered.push(
          this.createNotification(
            'budget_100',
            `${lang === 'id' ? 'Anggaran Terlampaui 100%' : 'Budget Exceeded 100%'} — ${label}`,
            dict.bot.budgetAlert100(label, b.percentUsed),
          ),
        );
      } else if (b.percentUsed >= 80 && !b.alert80SentAt) {
        this.db.prepare('UPDATE budgets SET alert_80_sent_at = ? WHERE id = ?').run(nowIso, b.id);
        newlyTriggered.push(
          this.createNotification(
            'budget_80',
            `${lang === 'id' ? 'Peringatan Anggaran 80%' : '80% Budget Alert'} — ${label}`,
            dict.bot.budgetAlert80(label, b.percentUsed),
          ),
        );
      }
    }
    return newlyTriggered;
  }

  // ---------- Reminders / Tagihan (FR-32) ----------
  listReminders(): Reminder[] {
    const rows = this.db
      .prepare('SELECT * FROM reminders WHERE space_id = ? ORDER BY status ASC, next_due_date ASC')
      .all(this.spaceId) as Array<Record<string, unknown>>;

    const todayStr = toIsoDate(new Date());
    const todayMs = new Date(`${todayStr}T00:00:00`).getTime();

    return rows.map((r) => {
      const nextDueDate = String(r.next_due_date);
      const dueMs = new Date(`${nextDueDate}T00:00:00`).getTime();
      const daysUntilDue = Math.round((dueMs - todayMs) / 86_400_000);
      const status = r.status === 'paid' ? 'paid' : 'pending';
      let urgency: Reminder['urgency'] = 'upcoming';
      if (status === 'paid') urgency = 'paid';
      else if (daysUntilDue < 0) urgency = 'overdue';
      else if (daysUntilDue === 0) urgency = 'due-today';
      else if (daysUntilDue <= 3) urgency = 'due-soon';

      return {
        id: Number(r.id),
        spaceId: Number(r.space_id),
        name: String(r.name),
        amount: Number(r.amount),
        dueDay: Number(r.due_day),
        nextDueDate,
        recurrence: (r.recurrence as ReminderRecurrence) || 'monthly',
        status,
        daysUntilDue,
        urgency,
        lastRemindedH3: r.last_reminded_h3 ? String(r.last_reminded_h3) : null,
        lastRemindedH0: r.last_reminded_h0 ? String(r.last_reminded_h0) : null,
        createdAt: String(r.created_at),
      };
    });
  }

  createReminder(input: {
    name: string;
    amount?: number;
    dueDay: number;
    recurrence?: ReminderRecurrence;
  }): Reminder {
    const name = input.name.trim();
    if (!name) throw new Error('Nama tagihan wajib diisi.');
    const dueDay = Math.min(Math.max(Math.round(input.dueDay), 1), 31);
    const now = new Date();
    const candidate = new Date(now.getFullYear(), now.getMonth(), dueDay);
    if (candidate < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
      candidate.setMonth(candidate.getMonth() + 1);
    }
    const nextDueDate = toIsoDate(candidate);
    const nowIso = now.toISOString();

    const res = this.db
      .prepare(
        `INSERT INTO reminders (space_id, name, amount, due_day, next_due_date, recurrence, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
      )
      .run(
        this.spaceId,
        name,
        Math.round(input.amount ?? 0),
        dueDay,
        nextDueDate,
        input.recurrence ?? 'monthly',
        nowIso,
      );

    const id = Number(res.lastInsertRowid);
    const created = this.listReminders().find((r) => r.id === id)!;
    this.logAudit('reminder.create', 'reminder', id, `Tambah pengingat tagihan: ${name} (tgl ${dueDay})`, null, created);
    return created;
  }

  markReminderPaid(id: number, recordTransaction = false): {
    reminder: Reminder;
    transaction?: Transaction;
    alerts: NotificationItem[];
  } {
    const rem = this.listReminders().find((r) => r.id === id);
    if (!rem) throw new Error(`Tagihan #${id} tidak ditemukan.`);

    if (rem.recurrence === 'monthly') {
      const d = new Date(`${rem.nextDueDate}T00:00:00`);
      d.setMonth(d.getMonth() + 1);
      this.db
        .prepare(
          `UPDATE reminders
           SET status = 'paid', next_due_date = ?, last_reminded_h3 = NULL, last_reminded_h0 = NULL
           WHERE id = ? AND space_id = ?`,
        )
        .run(toIsoDate(d), id, this.spaceId);
    } else if (rem.recurrence === 'weekly') {
      const d = new Date(`${rem.nextDueDate}T00:00:00`);
      d.setDate(d.getDate() + 7);
      this.db
        .prepare(
          `UPDATE reminders
           SET status = 'paid', next_due_date = ?, last_reminded_h3 = NULL, last_reminded_h0 = NULL
           WHERE id = ? AND space_id = ?`,
        )
        .run(toIsoDate(d), id, this.spaceId);
    } else {
      this.db.prepare("UPDATE reminders SET status = 'paid' WHERE id = ? AND space_id = ?").run(id, this.spaceId);
    }

    let transaction: Transaction | undefined;
    let alerts: NotificationItem[] = [];

    if (recordTransaction && rem.amount > 0) {
      const wallets = this.listWallets();
      const categories = this.listCategories();
      const billCat =
        categories.find((c) => c.type === 'expense' && /tagihan|bill|util/i.test(c.name)) ??
        categories.find((c) => c.type === 'expense')!;
      const res = this.createTransaction({
        type: 'expense',
        amount: rem.amount,
        categoryId: billCat.id,
        walletId: wallets[0].id,
        note: `Bayar tagihan: ${rem.name}`,
      });
      transaction = res.transaction;
      alerts = res.alerts;
    }

    const updated = this.listReminders().find((r) => r.id === id)!;
    this.logAudit('reminder.paid', 'reminder', id, `Tandai lunas tagihan: ${rem.name}`, rem, updated);
    return { reminder: updated, transaction, alerts };
  }

  deleteReminder(id: number): void {
    this.db.prepare('DELETE FROM reminders WHERE id = ? AND space_id = ?').run(id, this.spaceId);
    this.logAudit('reminder.delete', 'reminder', id, `Hapus tagihan #${id}`, null, null);
  }

  evaluateDueReminders(): NotificationItem[] {
    const reminders = this.listReminders().filter((r) => r.status === 'pending');
    const lang = this.getUser().language;
    const dict = t(lang);
    const todayStr = toIsoDate(new Date());
    const triggered: NotificationItem[] = [];

    for (const r of reminders) {
      if (r.daysUntilDue <= 0 && r.lastRemindedH0 !== todayStr) {
        this.db.prepare('UPDATE reminders SET last_reminded_h0 = ? WHERE id = ?').run(todayStr, r.id);
        triggered.push(
          this.createNotification(
            'bill_h0',
            `${lang === 'id' ? 'Tagihan Jatuh Tempo' : 'Bill Due Today'} — ${r.name}`,
            dict.bot.billReminderH0(r.name, r.nextDueDate),
          ),
        );
      } else if (r.daysUntilDue > 0 && r.daysUntilDue <= 3 && r.lastRemindedH3 !== todayStr) {
        this.db.prepare('UPDATE reminders SET last_reminded_h3 = ? WHERE id = ?').run(todayStr, r.id);
        triggered.push(
          this.createNotification(
            'bill_h3',
            `${lang === 'id' ? 'Pengingat Tagihan H-3' : 'Upcoming Bill (3d)'} — ${r.name}`,
            dict.bot.billReminderH3(r.name, r.nextDueDate),
          ),
        );
      }
    }
    return triggered;
  }

  // ---------- Summaries & Reports (FR-30 & FR-33) ----------
  getPeriodBounds(period: PeriodKey): { startIso: string; endIso: string; prevStartIso: string; prevEndIso: string } {
    const now = new Date();
    const start = new Date(now);
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);

    const prevStart = new Date(now);
    const prevEnd = new Date(now);

    if (period === 'today') {
      start.setHours(0, 0, 0, 0);
      prevStart.setDate(now.getDate() - 1);
      prevStart.setHours(0, 0, 0, 0);
      prevEnd.setDate(now.getDate() - 1);
      prevEnd.setHours(23, 59, 59, 999);
    } else if (period === 'week') {
      const day = (now.getDay() + 6) % 7; // Monday = 0
      start.setDate(now.getDate() - day);
      start.setHours(0, 0, 0, 0);
      prevStart.setTime(start.getTime() - 7 * 86_400_000);
      prevEnd.setTime(start.getTime() - 1);
    } else if (period === 'month') {
      start.setDate(1);
      start.setHours(0, 0, 0, 0);
      prevStart.setFullYear(now.getFullYear(), now.getMonth() - 1, 1);
      prevStart.setHours(0, 0, 0, 0);
      prevEnd.setFullYear(now.getFullYear(), now.getMonth(), 0);
      prevEnd.setHours(23, 59, 59, 999);
    } else {
      start.setFullYear(2000, 0, 1);
      start.setHours(0, 0, 0, 0);
      prevStart.setFullYear(1999, 0, 1);
      prevEnd.setFullYear(1999, 11, 31);
    }

    return {
      startIso: start.toISOString(),
      endIso: end.toISOString(),
      prevStartIso: prevStart.toISOString(),
      prevEndIso: prevEnd.toISOString(),
    };
  }

  getSummary(period: PeriodKey = 'month'): SummaryReport {
    const lang = this.getUser().language;
    const { startIso, endIso, prevStartIso, prevEndIso } = this.getPeriodBounds(period);
    const txs = this.listTransactions({ period, limit: 1000 });

    let totalIncome = 0;
    let totalExpense = 0;
    const catMap = new Map<number, { name: string; color: string; total: number; count: number }>();
    const dayMap = new Map<string, { income: number; expense: number }>();

    for (const tx of txs) {
      const dayKey = tx.occurredAt.slice(0, 10);
      const dayBucket = dayMap.get(dayKey) ?? { income: 0, expense: 0 };
      if (tx.type === 'income') {
        totalIncome += tx.amount;
        dayBucket.income += tx.amount;
      } else {
        totalExpense += tx.amount;
        dayBucket.expense += tx.amount;
        const cBucket = catMap.get(tx.categoryId) ?? {
          name: tx.categoryName,
          color: tx.categoryColor,
          total: 0,
          count: 0,
        };
        cBucket.total += tx.amount;
        cBucket.count += 1;
        catMap.set(tx.categoryId, cBucket);
      }
      dayMap.set(dayKey, dayBucket);
    }

    const prevRow = this.db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS prev_exp
         FROM transactions
         WHERE space_id = ? AND deleted_at IS NULL AND type = 'expense'
           AND occurred_at >= ? AND occurred_at <= ?`,
      )
      .get(this.spaceId, prevStartIso, prevEndIso) as { prev_exp: number };
    const previousExpense = Number(prevRow.prev_exp);
    const expenseDeltaPercent =
      previousExpense > 0 ? Math.round(((totalExpense - previousExpense) / previousExpense) * 100) : null;

    const topCategories: CategoryBreakdownItem[] = Array.from(catMap.entries())
      .map(([categoryId, v]) => ({
        categoryId,
        categoryName: v.name,
        categoryColor: v.color,
        total: v.total,
        count: v.count,
        sharePercent: totalExpense > 0 ? Math.round((v.total / totalExpense) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);

    // Build continuous daily series for the last 14 days (or period window)
    const seriesDays = period === 'today' ? 1 : period === 'week' ? 7 : 14;
    const dailySeries: DailySeriesPoint[] = [];
    const now = new Date();
    for (let i = seriesDays - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = toIsoDate(d);
      const bucket = dayMap.get(key) ?? { income: 0, expense: 0 };
      dailySeries.push({
        date: key,
        label: new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
          day: '2-digit',
          month: 'short',
        }).format(d),
        income: bucket.income,
        expense: bucket.expense,
      });
    }

    return {
      period,
      periodLabel: t(lang).periods[period],
      startDate: startIso.slice(0, 10),
      endDate: endIso.slice(0, 10),
      totalIncome,
      totalExpense,
      netCashflow: totalIncome - totalExpense,
      transactionCount: txs.length,
      previousExpense,
      expenseDeltaPercent,
      topCategories,
      dailySeries,
    };
  }

  exportCsv(period: PeriodKey = 'month'): { filename: string; content: string; rowCount: number } {
    const txs = this.listTransactions({ period, limit: 1000 });
    const escape = (val: string | number) => {
      const s = String(val);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['ID', 'Tanggal', 'Jenis', 'Jumlah', 'Kategori', 'Dompet', 'Catatan'];
    const lines = [
      header.join(','),
      ...txs.map((tx) =>
        [
          tx.id,
          tx.occurredAt,
          tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
          tx.amount,
          tx.categoryName,
          tx.walletName,
          tx.note,
        ]
          .map(escape)
          .join(','),
      ),
    ];
    return {
      filename: `duitbot-laporan-${period}-${toIsoDate(new Date())}.csv`,
      content: lines.join('\r\n'),
      rowCount: txs.length,
    };
  }

  // ---------- Notifications & Audit ----------
  createNotification(kind: NotificationItem['kind'], title: string, body: string): NotificationItem {
    const nowIso = new Date().toISOString();
    const res = this.db
      .prepare('INSERT INTO notifications (space_id, kind, title, body, read, created_at) VALUES (?, ?, ?, ?, 0, ?)')
      .run(this.spaceId, kind, title, body, nowIso);
    return {
      id: Number(res.lastInsertRowid),
      spaceId: this.spaceId,
      kind,
      title,
      body,
      read: false,
      createdAt: nowIso,
    };
  }

  listNotifications(limit = 30): NotificationItem[] {
    const rows = this.db
      .prepare('SELECT * FROM notifications WHERE space_id = ? ORDER BY id DESC LIMIT ?')
      .all(this.spaceId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: Number(r.id),
      spaceId: Number(r.space_id),
      kind: r.kind as NotificationItem['kind'],
      title: String(r.title),
      body: String(r.body),
      read: Boolean(r.read),
      createdAt: String(r.created_at),
    }));
  }

  markNotificationsRead(): void {
    this.db.prepare('UPDATE notifications SET read = 1 WHERE space_id = ?').run(this.spaceId);
  }

  listAuditLogs(limit = 60): AuditLog[] {
    const rows = this.db
      .prepare('SELECT * FROM audit_logs WHERE space_id = ? ORDER BY id DESC LIMIT ?')
      .all(this.spaceId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: Number(r.id),
      spaceId: Number(r.space_id),
      userId: Number(r.user_id),
      action: String(r.action),
      entityType: String(r.entity_type),
      entityId: r.entity_id === null ? null : Number(r.entity_id),
      summary: String(r.summary),
      beforeJson: r.before_json ? String(r.before_json) : null,
      afterJson: r.after_json ? String(r.after_json) : null,
      createdAt: String(r.created_at),
    }));
  }

  private logAudit(
    action: string,
    entityType: string,
    entityId: number | null,
    summary: string,
    before: unknown,
    after: unknown,
  ): void {
    this.db
      .prepare(
        `INSERT INTO audit_logs (space_id, user_id, action, entity_type, entity_id, summary, before_json, after_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        this.spaceId,
        this.userId,
        action,
        entityType,
        entityId,
        summary,
        before === null ? null : JSON.stringify(before),
        after === null ? null : JSON.stringify(after),
        new Date().toISOString(),
      );
  }

  // ---------- Wallet Transfers (Neutral Balance Move) ----------
  listTransfers(limit = 30): WalletTransfer[] {
    const rows = this.db
      .prepare(
        `SELECT tr.*, wf.name AS from_wallet_name, wt.name AS to_wallet_name
         FROM transfers tr
         JOIN wallets wf ON wf.id = tr.from_wallet_id
         JOIN wallets wt ON wt.id = tr.to_wallet_id
         WHERE tr.space_id = ?
         ORDER BY tr.id DESC
         LIMIT ?`,
      )
      .all(this.spaceId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: Number(r.id),
      spaceId: Number(r.space_id),
      fromWalletId: Number(r.from_wallet_id),
      fromWalletName: String(r.from_wallet_name),
      toWalletId: Number(r.to_wallet_id),
      toWalletName: String(r.to_wallet_name),
      amount: Number(r.amount),
      note: String(r.note || ''),
      createdAt: String(r.created_at),
    }));
  }

  createTransfer(input: { fromWalletId: number; toWalletId: number; amount: number; note?: string }): WalletTransfer {
    const amount = Math.round(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Nominal transfer harus positif.');
    if (input.fromWalletId === input.toWalletId) throw new Error('Dompet asal dan tujuan harus berbeda.');
    const nowIso = new Date().toISOString();
    const res = this.db
      .prepare(
        'INSERT INTO transfers (space_id, from_wallet_id, to_wallet_id, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(this.spaceId, input.fromWalletId, input.toWalletId, amount, (input.note || '').trim(), nowIso);
    const id = Number(res.lastInsertRowid);
    const created = this.listTransfers(50).find((t) => t.id === id)!;
    this.logAudit(
      'transfer.create',
      'transfer',
      id,
      `Transfer Rp${amount.toLocaleString('id-ID')} (${created.fromWalletName} → ${created.toWalletName})`,
      null,
      created,
    );
    return created;
  }

  deleteTransfer(id: number): void {
    this.db.prepare('DELETE FROM transfers WHERE id = ? AND space_id = ?').run(id, this.spaceId);
    this.logAudit('transfer.delete', 'transfer', id, `Hapus transfer #${id}`, null, null);
  }

  // ---------- Savings Goals (Celengan Meo) ----------
  listGoals(): SavingsGoal[] {
    const rows = this.db
      .prepare('SELECT * FROM savings_goals WHERE space_id = ? ORDER BY id DESC')
      .all(this.spaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => {
      const targetAmount = Number(r.target_amount);
      const currentAmount = Number(r.current_amount);
      return {
        id: Number(r.id),
        spaceId: Number(r.space_id),
        name: String(r.name),
        targetAmount,
        currentAmount,
        percentComplete: targetAmount > 0 ? Math.min(100, Math.round((currentAmount / targetAmount) * 100)) : 0,
        color: String(r.color || '#FF6B8B'),
        deadline: r.deadline ? String(r.deadline) : null,
        createdAt: String(r.created_at),
      };
    });
  }

  createGoal(input: { name: string; targetAmount: number; currentAmount?: number; color?: string; deadline?: string | null }): SavingsGoal {
    const name = input.name.trim();
    const targetAmount = Math.round(input.targetAmount);
    const currentAmount = Math.max(0, Math.round(input.currentAmount ?? 0));
    if (!name) throw new Error('Nama target tabungan wajib diisi.');
    if (!Number.isFinite(targetAmount) || targetAmount <= 0) throw new Error('Target nominal harus positif.');
    const res = this.db
      .prepare(
        'INSERT INTO savings_goals (space_id, name, target_amount, current_amount, color, deadline, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(this.spaceId, name, targetAmount, currentAmount, input.color || '#FF6B8B', input.deadline || null, new Date().toISOString());
    const id = Number(res.lastInsertRowid);
    const created = this.listGoals().find((g) => g.id === id)!;
    this.logAudit('goal.create', 'goal', id, `Buat celengan "${name}" target Rp${targetAmount.toLocaleString('id-ID')}`, null, created);
    return created;
  }

  contributeGoal(id: number, amount: number): SavingsGoal {
    const delta = Math.round(amount);
    if (!Number.isFinite(delta) || delta === 0) throw new Error('Nominal setoran harus valid.');
    const existing = this.listGoals().find((g) => g.id === id);
    if (!existing) throw new Error('Target tabungan tidak ditemukan.');
    const nextAmt = Math.max(0, existing.currentAmount + delta);
    this.db.prepare('UPDATE savings_goals SET current_amount = ? WHERE id = ? AND space_id = ?').run(nextAmt, id, this.spaceId);
    const updated = this.listGoals().find((g) => g.id === id)!;
    this.logAudit('goal.contribute', 'goal', id, `Isi celengan "${updated.name}" +Rp${delta.toLocaleString('id-ID')}`, existing, updated);
    return updated;
  }

  deleteGoal(id: number): void {
    this.db.prepare('DELETE FROM savings_goals WHERE id = ? AND space_id = ?').run(id, this.spaceId);
    this.logAudit('goal.delete', 'goal', id, `Hapus celengan #${id}`, null, null);
  }

  // ---------- Debts / Kasbon & Split Bill ----------
  listDebts(): DebtItem[] {
    const rows = this.db
      .prepare("SELECT * FROM debts WHERE space_id = ? ORDER BY CASE WHEN status = 'open' THEN 0 ELSE 1 END, id DESC")
      .all(this.spaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: Number(r.id),
      spaceId: Number(r.space_id),
      personName: String(r.person_name),
      direction: r.direction as DebtDirection,
      amount: Number(r.amount),
      note: String(r.note || ''),
      status: r.status as DebtStatus,
      createdAt: String(r.created_at),
      settledAt: r.settled_at ? String(r.settled_at) : null,
    }));
  }

  createDebt(input: { personName: string; direction: DebtDirection; amount: number; note?: string }): DebtItem {
    const personName = input.personName.trim();
    const amount = Math.round(input.amount);
    if (!personName) throw new Error('Nama orang wajib diisi.');
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Nominal kasbon harus positif.');
    const res = this.db
      .prepare(
        "INSERT INTO debts (space_id, person_name, direction, amount, note, status, created_at) VALUES (?, ?, ?, ?, ?, 'open', ?)",
      )
      .run(this.spaceId, personName, input.direction, amount, (input.note || '').trim(), new Date().toISOString());
    const id = Number(res.lastInsertRowid);
    const created = this.listDebts().find((d) => d.id === id)!;
    this.logAudit('debt.create', 'debt', id, `Catat kasbon ${personName} Rp${amount.toLocaleString('id-ID')}`, null, created);
    return created;
  }

  settleDebt(id: number, walletId?: number): DebtItem {
    const existing = this.listDebts().find((d) => d.id === id);
    if (!existing) throw new Error('Catatan kasbon tidak ditemukan.');
    if (existing.status === 'settled') return existing;
    const nowIso = new Date().toISOString();
    this.db.prepare("UPDATE debts SET status = 'settled', settled_at = ? WHERE id = ? AND space_id = ?").run(nowIso, id, this.spaceId);

    if (walletId) {
      const txType: TransactionType = existing.direction === 'owed_to_me' ? 'income' : 'expense';
      const cats = this.listCategories().filter((c) => !c.archived && c.type === txType);
      const cat = cats.find((c) => /lain|other/i.test(c.name)) ?? cats[0] ?? this.listCategories()[0];
      if (cat) {
        this.createTransaction({
          type: txType,
          amount: existing.amount,
          categoryId: cat.id,
          walletId,
          note: `${existing.direction === 'owed_to_me' ? 'Pelunasan piutang' : 'Bayar utang'}: ${existing.personName}${existing.note ? ` (${existing.note})` : ''}`,
        });
      }
    }

    const updated = this.listDebts().find((d) => d.id === id)!;
    this.logAudit('debt.settle', 'debt', id, `Kasbon ${existing.personName} ditandai lunas`, existing, updated);
    return updated;
  }

  deleteDebt(id: number): void {
    this.db.prepare('DELETE FROM debts WHERE id = ? AND space_id = ?').run(id, this.spaceId);
    this.logAudit('debt.delete', 'debt', id, `Hapus kasbon #${id}`, null, null);
  }

  // ---------- Auto-Recurring Transactions ----------
  listRecurring(): RecurringTransaction[] {
    const rows = this.db
      .prepare(
        `SELECT r.*, c.name AS category_name, w.name AS wallet_name
         FROM recurring_transactions r
         JOIN categories c ON c.id = r.category_id
         JOIN wallets w ON w.id = r.wallet_id
         WHERE r.space_id = ?
         ORDER BY r.day_of_month ASC, r.id DESC`,
      )
      .all(this.spaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: Number(r.id),
      spaceId: Number(r.space_id),
      type: r.type as TransactionType,
      amount: Number(r.amount),
      categoryId: Number(r.category_id),
      categoryName: String(r.category_name),
      walletId: Number(r.wallet_id),
      walletName: String(r.wallet_name),
      note: String(r.note || ''),
      dayOfMonth: Number(r.day_of_month),
      lastRunMonth: r.last_run_month ? String(r.last_run_month) : null,
      active: Boolean(r.active),
      createdAt: String(r.created_at),
    }));
  }

  createRecurring(input: {
    type: TransactionType;
    amount: number;
    categoryId: number;
    walletId: number;
    note: string;
    dayOfMonth: number;
  }): RecurringTransaction {
    const amount = Math.round(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Nominal transaksi rutin harus positif.');
    const day = Math.min(28, Math.max(1, Math.round(input.dayOfMonth)));
    const res = this.db
      .prepare(
        `INSERT INTO recurring_transactions (space_id, type, amount, category_id, wallet_id, note, day_of_month, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      )
      .run(this.spaceId, input.type, amount, input.categoryId, input.walletId, input.note.trim(), day, new Date().toISOString());
    const id = Number(res.lastInsertRowid);
    const created = this.listRecurring().find((r) => r.id === id)!;
    this.logAudit('recurring.create', 'recurring', id, `Buat transaksi rutin "${created.note}" tiap tgl ${day}`, null, created);
    return created;
  }

  toggleRecurring(id: number, active: boolean): void {
    this.db.prepare('UPDATE recurring_transactions SET active = ? WHERE id = ? AND space_id = ?').run(active ? 1 : 0, id, this.spaceId);
  }

  deleteRecurring(id: number): void {
    this.db.prepare('DELETE FROM recurring_transactions WHERE id = ? AND space_id = ?').run(id, this.spaceId);
    this.logAudit('recurring.delete', 'recurring', id, `Hapus transaksi rutin #${id}`, null, null);
  }

  evaluateDueRecurring(): number {
    const now = new Date();
    const ym = currentYearMonth(now);
    const todayDay = now.getDate();
    const rows = this.listRecurring().filter(
      (r) => r.active && todayDay >= r.dayOfMonth && r.lastRunMonth !== ym,
    );
    let count = 0;
    for (const rule of rows) {
      this.createTransaction({
        type: rule.type,
        amount: rule.amount,
        categoryId: rule.categoryId,
        walletId: rule.walletId,
        note: `[Rutin] ${rule.note || rule.categoryName}`,
      });
      this.db
        .prepare('UPDATE recurring_transactions SET last_run_month = ? WHERE id = ? AND space_id = ?')
        .run(ym, rule.id, this.spaceId);
      count++;
    }
    return count;
  }

  // ---------- Daily Logging Streak ----------
  getDailyStreak(): number {
    const rows = this.db
      .prepare(
        `SELECT DISTINCT substr(occurred_at, 1, 10) AS d
         FROM transactions
         WHERE space_id = ? AND deleted_at IS NULL
         ORDER BY d DESC
         LIMIT 60`,
      )
      .all(this.spaceId) as Array<{ d: string }>;
    if (rows.length === 0) return 0;

    const dateSet = new Set(rows.map((r) => r.d));
    const cursor = new Date();
    const todayStr = toIsoDate(cursor);
    if (!dateSet.has(todayStr)) {
      cursor.setDate(cursor.getDate() - 1);
      if (!dateSet.has(toIsoDate(cursor))) return 0;
    }

    let streak = 0;
    while (dateSet.has(toIsoDate(cursor))) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  // ---------- FR-42: Permanent User Data Wipe (/hapus-data) ----------
  wipeAllData(): void {
    this.db.prepare('DELETE FROM transactions WHERE space_id = ?').run(this.spaceId);
    this.db.prepare('DELETE FROM transfers WHERE space_id = ?').run(this.spaceId);
    this.db.prepare('DELETE FROM savings_goals WHERE space_id = ?').run(this.spaceId);
    this.db.prepare('DELETE FROM debts WHERE space_id = ?').run(this.spaceId);
    this.db.prepare('DELETE FROM recurring_transactions WHERE space_id = ?').run(this.spaceId);
    this.db.prepare('DELETE FROM notification_logs WHERE space_id = ?').run(this.spaceId);
    this.db.prepare('DELETE FROM budgets WHERE space_id = ?').run(this.spaceId);
    this.db.prepare('DELETE FROM reminders WHERE space_id = ?').run(this.spaceId);
    this.db.prepare('DELETE FROM notifications WHERE space_id = ?').run(this.spaceId);
    this.db.prepare('DELETE FROM audit_logs WHERE space_id = ?').run(this.spaceId);
    this.db.prepare('DELETE FROM wallets WHERE space_id = ?').run(this.spaceId);
    this.db.prepare('DELETE FROM categories WHERE space_id = ?').run(this.spaceId);

    const nowIso = new Date().toISOString();
    this.db
      .prepare('INSERT INTO wallets (space_id, name, type, initial_balance, archived, created_at) VALUES (?, ?, ?, 0, 0, ?)')
      .run(this.spaceId, 'Tunai', 'cash', nowIso);
    seedDefaultCategories(this.db, this.spaceId);
    this.logAudit('privacy.wipe', 'space', this.spaceId, 'Seluruh data pengguna dihapus permanen (/hapus-data)', null, null);
  }
}

import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express, type Request } from 'express';
import { z } from 'zod';
import { APP_RELEASE } from '../shared/appVersion.js';
import { currentYearMonth } from '../shared/format.js';
import type { DashboardBootstrap, PeriodKey } from '../shared/types.js';
import { createDashboardAuth } from './auth.js';
import { seedDemoFinanceData } from './db.js';
import type { FinanceService } from './financeService.js';
import { parseFreeTextTransaction } from './parser.js';

const periodSchema = z.enum(['today', 'week', 'month', 'all']).default('month');

export function createApp(
  finance: FinanceService,
  options?: { dashboardPassword?: string },
): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  const auth = createDashboardAuth(finance, options?.dashboardPassword);
  app.use('/api', auth.middleware);

  const scoped = (req: Request): FinanceService => {
    if (req.duitContext) {
      return finance.forContext(req.duitContext.userId, req.duitContext.spaceId);
    }
    return finance;
  };

  app.get('/api/auth/status', auth.handleStatus);
  app.post('/api/auth/register', auth.handleRegister);
  app.post('/api/auth/login', auth.handleLogin);
  app.post('/api/auth/logout', auth.handleLogout);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'MeoWallet' });
  });

  // In-App APK Update Metadata & Direct APK Download
  const apkFilePath = path.resolve(process.cwd(), 'data', 'downloads', 'MeoWallet.apk');

  app.get('/api/app/version', (_req, res) => {
    const apkAvailable = fs.existsSync(apkFilePath);
    const stat = apkAvailable ? fs.statSync(apkFilePath) : null;
    res.json({
      versionCode: APP_RELEASE.versionCode,
      versionName: APP_RELEASE.versionName,
      downloadUrl: APP_RELEASE.downloadPath,
      releaseNotes: APP_RELEASE.releaseNotes,
      apkAvailable,
      sizeBytes: stat?.size ?? 0,
      updatedAt: stat ? stat.mtime.toISOString() : null,
    });
  });

  app.get('/downloads/MeoWallet.apk', (_req, res) => {
    if (!fs.existsSync(apkFilePath)) {
      return res.status(404).json({ error: 'APK belum tersedia di server.' });
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="MeoWallet.apk"');
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(apkFilePath);
  });

  // Auto-Capture Bank & E-Wallet Notification Webhook (authenticated per user via personal webhook_token)
  app.post('/api/integrations/notification', (req, res) => {
    const authHeader = req.headers.authorization;
    const token =
      (authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '') ||
      (typeof req.headers['x-webhook-token'] === 'string' ? req.headers['x-webhook-token'].trim() : '') ||
      (typeof req.body?.token === 'string' ? req.body.token.trim() : '');

    if (!token) {
      return res.status(401).json({ error: 'Missing personal webhook token.' });
    }
    const ctx = finance.findContextByWebhookToken(token);
    if (!ctx) {
      return res.status(401).json({ error: 'Invalid webhook token.' });
    }

    const schema = z.object({
      packageName: z.string().max(120).optional(),
      appName: z.string().max(120).optional(),
      title: z.string().max(240).optional(),
      text: z.string().max(1000).optional(),
      postTime: z.number().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid notification payload.' });
    }

    const result = finance.forContext(ctx.userId, ctx.spaceId).ingestBankNotification(parsed.data);
    return res.status(result.recorded ? 201 : 200).json(result);
  });

  app.get('/api/integrations/summary', (req, res) => {
    const authHeader = req.headers.authorization;
    const token =
      (authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '') ||
      (typeof req.headers['x-webhook-token'] === 'string' ? req.headers['x-webhook-token'].trim() : '');
    if (!token) return res.status(401).json({ error: 'Missing token.' });
    const ctx = finance.findContextByWebhookToken(token);
    if (!ctx) return res.status(401).json({ error: 'Invalid token.' });

    const f = finance.forContext(ctx.userId, ctx.spaceId);
    const space = f.getSpace();
    const period = periodSchema.parse(req.query.period ?? 'month') as PeriodKey;
    const summary = f.getSummary(period);
    const totalBalance = f.listWallets().reduce((sum, w) => sum + w.balance, 0);
    return res.json({
      totalBalance,
      totalIncome: summary.totalIncome,
      totalExpense: summary.totalExpense,
      currency: space.currency,
      period,
      periodLabel: summary.periodLabel,
      spaceName: space.name,
    });
  });

  app.get('/api/integrations/config', (req, res) => {
    const f = scoped(req);
    res.json({
      webhookToken: f.getWebhookToken(),
      supportedProviders: ['BCA', 'Mandiri', 'BRI', 'BNI', 'Bank Jago', 'SeaBank', 'GoPay', 'OVO', 'DANA', 'ShopeePay', 'LinkAja'],
    });
  });

  app.post('/api/integrations/token/rotate', (req, res) => {
    const token = scoped(req).rotateWebhookToken();
    res.json({ webhookToken: token });
  });

  app.post('/api/integrations/test', (req, res) => {
    const schema = z.object({
      packageName: z.string().max(120).optional(),
      appName: z.string().max(120).optional(),
      title: z.string().max(240).optional(),
      text: z.string().max(1000).optional(),
      postTime: z.number().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid test payload.' });
    res.json(scoped(req).ingestBankNotification(parsed.data));
  });

  app.get('/api/integrations/logs', (req, res) => {
    res.json(scoped(req).listBankNotificationLogs(30));
  });

  app.get('/api/bootstrap', (req, res) => {
    const f = scoped(req);
    f.evaluateDueRecurring();
    const period = periodSchema.parse(req.query.period ?? 'month') as PeriodKey;
    const payload: DashboardBootstrap = {
      user: f.getUser(),
      space: f.getSpace(),
      wallets: f.listWallets(),
      categories: f.listCategories(),
      summary: f.getSummary(period),
      budgets: f.listBudgets(currentYearMonth()),
      reminders: f.listReminders(),
      recentTransactions: f.listTransactions({ period, limit: 50 }),
      notifications: f.listNotifications(30),
      transfers: f.listTransfers(30),
      goals: f.listGoals(),
      debts: f.listDebts(),
      recurring: f.listRecurring(),
      dailyStreak: f.getDailyStreak(),
      undoAvailable: f.getUndoCandidate(),
    };
    res.json(payload);
  });

  // Transactions
  app.get('/api/transactions', (req, res) => {
    const f = scoped(req);
    const period = periodSchema.parse(req.query.period ?? 'month') as PeriodKey;
    const type = req.query.type === 'income' || req.query.type === 'expense' ? req.query.type : undefined;
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : undefined;
    const walletId = req.query.walletId ? Number(req.query.walletId) : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    res.json(f.listTransactions({ period, type, categoryId, walletId, search }));
  });

  app.post('/api/transactions/parse', (req, res) => {
    const f = scoped(req);
    const body = z.object({ text: z.string() }).safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: 'Invalid input' });
    const draft = parseFreeTextTransaction(body.data.text, f.listCategories(), f.listWallets());
    res.json({ draft });
  });

  app.post('/api/transactions', (req, res) => {
    const f = scoped(req);
    const schema = z.object({
      type: z.enum(['expense', 'income']),
      amount: z.number().positive(),
      categoryId: z.number().int().positive(),
      walletId: z.number().int().positive(),
      note: z.string().max(240).default(''),
      occurredAt: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid transaction' });
    try {
      const result = f.createTransaction(parsed.data);
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/transactions/:id', (req, res) => {
    const f = scoped(req);
    const id = Number(req.params.id);
    const schema = z.object({
      type: z.enum(['expense', 'income']).optional(),
      amount: z.number().positive().optional(),
      categoryId: z.number().int().positive().optional(),
      walletId: z.number().int().positive().optional(),
      note: z.string().max(240).optional(),
      occurredAt: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid update payload' });
    try {
      res.json(f.updateTransaction(id, parsed.data));
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/transactions/:id', (req, res) => {
    const f = scoped(req);
    try {
      const deleted = f.deleteTransaction(Number(req.params.id));
      res.json({ deleted });
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  });

  app.post('/api/transactions/undo', (req, res) => {
    res.json(scoped(req).undoLastAction());
  });

  // Budgets
  app.get('/api/budgets', (req, res) => {
    const f = scoped(req);
    const period =
      typeof req.query.period === 'string' && /^\d{4}-\d{2}$/.test(req.query.period)
        ? req.query.period
        : currentYearMonth();
    res.json(f.listBudgets(period));
  });

  app.post('/api/budgets', (req, res) => {
    const f = scoped(req);
    const schema = z.object({
      categoryId: z.number().int().positive().nullable(),
      limitAmount: z.number().positive(),
      period: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid budget payload' });
    try {
      res.status(201).json(f.upsertBudget(parsed.data));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/budgets/:id', (req, res) => {
    scoped(req).deleteBudget(Number(req.params.id));
    res.json({ ok: true });
  });

  // Categories
  app.get('/api/categories', (req, res) => {
    res.json(scoped(req).listCategories(true));
  });

  app.post('/api/categories', (req, res) => {
    const f = scoped(req);
    const schema = z.object({
      name: z.string().min(1).max(60),
      type: z.enum(['expense', 'income']),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid category payload' });
    res.status(201).json(f.createCategory(parsed.data));
  });

  app.patch('/api/categories/:id', (req, res) => {
    const f = scoped(req);
    const schema = z.object({
      name: z.string().min(1).max(60).optional(),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      archived: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid category update' });
    try {
      res.json(f.updateCategory(Number(req.params.id), parsed.data));
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  });

  // Wallets
  app.get('/api/wallets', (req, res) => {
    res.json(scoped(req).listWallets(false));
  });

  app.post('/api/wallets', (req, res) => {
    const f = scoped(req);
    const schema = z.object({
      name: z.string().min(1).max(60),
      type: z.enum(['cash', 'ewallet', 'bank']),
      initialBalance: z.number().default(0),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid wallet payload' });
    res.status(201).json(f.createWallet(parsed.data));
  });

  app.delete('/api/wallets/:id', (req, res) => {
    try {
      scoped(req).archiveWallet(Number(req.params.id));
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Reminders (Bills)
  app.get('/api/reminders', (req, res) => {
    res.json(scoped(req).listReminders());
  });

  app.post('/api/reminders', (req, res) => {
    const f = scoped(req);
    const schema = z.object({
      name: z.string().min(1).max(80),
      amount: z.number().min(0).default(0),
      dueDay: z.number().int().min(1).max(31),
      recurrence: z.enum(['monthly', 'weekly', 'once']).default('monthly'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid reminder payload' });
    res.status(201).json(f.createReminder(parsed.data));
  });

  app.post('/api/reminders/:id/pay', (req, res) => {
    const recordTx = Boolean(req.body?.recordTransaction ?? true);
    try {
      res.json(scoped(req).markReminderPaid(Number(req.params.id), recordTx));
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/reminders/:id', (req, res) => {
    scoped(req).deleteReminder(Number(req.params.id));
    res.json({ ok: true });
  });

  // Wallet Transfers
  app.post('/api/transfers', (req, res) => {
    const schema = z.object({
      fromWalletId: z.number().int().positive(),
      toWalletId: z.number().int().positive(),
      amount: z.number().positive(),
      note: z.string().max(180).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid transfer payload' });
    try {
      res.status(201).json(scoped(req).createTransfer(parsed.data));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/transfers/:id', (req, res) => {
    scoped(req).deleteTransfer(Number(req.params.id));
    res.json({ ok: true });
  });

  // Savings Goals (Celengan Meo)
  app.post('/api/goals', (req, res) => {
    const schema = z.object({
      name: z.string().min(1).max(80),
      targetAmount: z.number().positive(),
      currentAmount: z.number().min(0).optional(),
      color: z.string().max(24).optional(),
      deadline: z.string().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid goal payload' });
    try {
      res.status(201).json(scoped(req).createGoal(parsed.data));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/goals/:id/contribute', (req, res) => {
    const schema = z.object({ amount: z.number() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid amount' });
    try {
      res.json(scoped(req).contributeGoal(Number(req.params.id), parsed.data.amount));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/goals/:id', (req, res) => {
    scoped(req).deleteGoal(Number(req.params.id));
    res.json({ ok: true });
  });

  // Debts (Kasbon / Split Bill)
  app.post('/api/debts', (req, res) => {
    const schema = z.object({
      personName: z.string().min(1).max(80),
      direction: z.enum(['owed_to_me', 'i_owe']),
      amount: z.number().positive(),
      note: z.string().max(180).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid debt payload' });
    try {
      res.status(201).json(scoped(req).createDebt(parsed.data));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/debts/:id/settle', (req, res) => {
    const schema = z.object({ walletId: z.number().int().positive().optional() });
    const parsed = schema.safeParse(req.body ?? {});
    try {
      res.json(scoped(req).settleDebt(Number(req.params.id), parsed.success ? parsed.data.walletId : undefined));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/debts/:id', (req, res) => {
    scoped(req).deleteDebt(Number(req.params.id));
    res.json({ ok: true });
  });

  // Auto-Recurring Transactions
  app.post('/api/recurring', (req, res) => {
    const schema = z.object({
      type: z.enum(['expense', 'income']),
      amount: z.number().positive(),
      categoryId: z.number().int().positive(),
      walletId: z.number().int().positive(),
      note: z.string().max(180).default(''),
      dayOfMonth: z.number().int().min(1).max(28),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid recurring payload' });
    try {
      res.status(201).json(scoped(req).createRecurring(parsed.data));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/recurring/:id', (req, res) => {
    const active = Boolean(req.body?.active);
    scoped(req).toggleRecurring(Number(req.params.id), active);
    res.json({ ok: true });
  });

  app.delete('/api/recurring/:id', (req, res) => {
    scoped(req).deleteRecurring(Number(req.params.id));
    res.json({ ok: true });
  });

  // Export CSV (FR-33)
  app.get('/api/export/csv', (req, res) => {
    const period = periodSchema.parse(req.query.period ?? 'month') as PeriodKey;
    const csv = scoped(req).exportCsv(period);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${csv.filename}"`);
    res.send(csv.content);
  });

  // Admin-Only User Count & Overview (strictly restricted to owner/admin account)
  app.get('/api/admin/users', (req, res) => {
    const current = scoped(req).getUser();
    if (current.username !== 'admin' && current.id !== 1) {
      return res.status(403).json({ error: 'Hanya akun admin yang dapat melihat daftar pengguna.' });
    }
    return res.json(finance.getAdminUsersOverview());
  });

  // Notifications & Audit
  app.get('/api/audit', (req, res) => {
    res.json(scoped(req).listAuditLogs(80));
  });

  app.post('/api/notifications/read', (req, res) => {
    scoped(req).markNotificationsRead();
    res.json({ ok: true });
  });

  // Settings, Password & Privacy (FR-03, FR-06, FR-42)
  app.patch('/api/settings', (req, res) => {
    const schema = z.object({
      displayName: z.string().min(1).max(60).optional(),
      discordUserId: z.string().max(64).optional(),
      language: z.enum(['id', 'en']).optional(),
      timezone: z.string().min(2).max(60).optional(),
      dmMode: z.boolean().optional(),
      currency: z.enum(['IDR', 'USD', 'SGD']).optional(),
      discordChannelId: z.string().max(60).optional(),
      spaceName: z.string().min(1).max(60).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid settings payload' });
    try {
      res.json(scoped(req).updateSettings(parsed.data));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/settings/password', (req, res) => {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(6),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
    try {
      scoped(req).changePassword(parsed.data.currentPassword, parsed.data.newPassword);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/privacy/wipe', (req, res) => {
    if (String(req.body?.confirm || '').toUpperCase() !== 'KONFIRMASI') {
      return res.status(400).json({ error: 'Ketik KONFIRMASI untuk menghapus seluruh data.' });
    }
    scoped(req).wipeAllData();
    res.json({ ok: true });
  });

  app.post('/api/demo/reseed', (req, res) => {
    const f = scoped(req);
    f.wipeAllData();
    const { spaceId, userId } = f.getContextIds();
    f.db.prepare('DELETE FROM wallets WHERE space_id = ?').run(spaceId);
    seedDemoFinanceData(f.db, spaceId, userId);
    res.json({ ok: true });
  });

  // Serve built frontend in production
  const webDist = path.resolve(process.cwd(), 'dist', 'web');
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  return app;
}

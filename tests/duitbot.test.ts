import { describe, expect, it } from 'vitest';
import { createSessionToken, verifyPassword, verifySessionToken } from '../src/server/auth.js';
import { CommandEngine } from '../src/server/commandEngine.js';
import { openDatabase } from '../src/server/db.js';
import { FinanceService } from '../src/server/financeService.js';
import { parseAmountToken, parseFreeTextTransaction } from '../src/server/parser.js';
import { containsDiscordToken, redactSecrets } from '../src/server/security.js';
import { parseQrisPayload } from '../src/shared/qrisParser.js';

function createFixture(seedDemo = false) {
  const db = openDatabase(':memory:');
  const finance = new FinanceService(db, { seedDemo });
  const engine = new CommandEngine(finance);
  return { db, finance, engine };
}

describe('DuitBot PRD Verification Suite', () => {
  it('parses Indonesian & English shorthand amounts (FR-11)', () => {
    expect(parseAmountToken('25rb')).toBe(25_000);
    expect(parseAmountToken('25k')).toBe(25_000);
    expect(parseAmountToken('1.5jt')).toBe(1_500_000);
    expect(parseAmountToken('1,5 juta')).toBe(1_500_000);
    expect(parseAmountToken('Rp 35.000')).toBe(35_000);
    expect(parseAmountToken('25000')).toBe(25_000);
    expect(parseAmountToken('abc')).toBeNull();
  });

  it('parses free-text transactions with auto category, wallet, and type (FR-11)', () => {
    const { finance } = createFixture(true);
    const categories = finance.listCategories();
    const wallets = finance.listWallets();

    const lunch = parseFreeTextTransaction('makan siang 25rb gopay', categories, wallets);
    expect(lunch).not.toBeNull();
    expect(lunch!.type).toBe('expense');
    expect(lunch!.amount).toBe(25_000);
    expect(lunch!.categoryName).toBe('Makan & Minum');
    expect(lunch!.walletName).toBe('GoPay');

    const salary = parseFreeTextTransaction('gaji bulanan 6.5jt bca', categories, wallets);
    expect(salary).not.toBeNull();
    expect(salary!.type).toBe('income');
    expect(salary!.amount).toBe(6_500_000);
    expect(salary!.walletName).toBe('BCA Utama');
  });

  it('records transactions via !catat, calculates wallet balance, logs audit, and supports 60s !batal undo (FR-10, FR-12, FR-14)', () => {
    const { finance, engine } = createFixture(false);
    const walletBefore = finance.listWallets()[0];
    expect(walletBefore.balance).toBe(0);

    const inc = engine.execute('!catat +1000000 gaji freelance');
    expect(inc.ok).toBe(true);

    const exp = engine.execute('!catat 25000 makan siang');
    expect(exp.ok).toBe(true);
    expect(finance.listWallets()[0].balance).toBe(975_000);

    const undo = engine.execute('!batal');
    expect(undo.ok).toBe(true);
    expect(finance.listWallets()[0].balance).toBe(1_000_000);

    const audits = finance.listAuditLogs();
    expect(audits.some((a) => a.action === 'transaction.undo')).toBe(true);
  });

  it('fires 80% and 100% budget alerts exactly once per threshold per period (FR-21, FR-22)', () => {
    const { finance, engine } = createFixture(false);
    const setRes = engine.execute('!anggaran atur hiburan 100rb');
    expect(setRes.ok).toBe(true);

    const r1 = engine.execute('!catat 50000 nonton bioskop');
    expect(r1.alerts?.length ?? 0).toBe(0);

    const r2 = engine.execute('!catat 35000 top up game');
    expect(r2.alerts?.some((a) => a.kind === 'budget_80')).toBe(true);

    // Next transaction at 90% must NOT duplicate 80% alert
    const r3 = engine.execute('!catat 5000 spotify');
    expect(r3.alerts?.length ?? 0).toBe(0);

    // Crossing 100% triggers budget_100 once
    const r4 = engine.execute('!catat 20000 netflix');
    expect(r4.alerts?.some((a) => a.kind === 'budget_100')).toBe(true);

    // Further spending does not duplicate 100% alert
    const r5 = engine.execute('!catat 10000 karaoke');
    expect(r5.alerts?.length ?? 0).toBe(0);
    expect(finance.listNotifications().filter((n) => n.kind === 'budget_80')).toHaveLength(1);
    expect(finance.listNotifications().filter((n) => n.kind === 'budget_100')).toHaveLength(1);
  });

  it('detects and blocks pasted Discord tokens without storing them (FR-02, Section 7.1)', () => {
    const fakeToken = ['MTIzNDU2Nzg5MDEyMzQ1Njc4', 'GhIjKl', 'abcdefghijklmnopqrstuvwxyz1234567890'].join('.');
    expect(containsDiscordToken(fakeToken)).toBe(true);
    expect(redactSecrets(`token=${fakeToken}`)).toBe('token=[REDACTED_DISCORD_TOKEN]');

    const { finance, engine } = createFixture(false);
    const res = engine.execute(`!catat 25000 ${fakeToken}`);
    expect(res.ok).toBe(false);
    expect(res.text).toContain('Discord Developer Portal');
    expect(finance.listTransactions()).toHaveLength(0);
  });

  it('supports Indonesian and English switching, CSV export, bill settlement, and permanent /hapus-data wipe (FR-06, FR-32, FR-33, FR-42)', () => {
    const { finance, engine } = createFixture(true);

    const enRes = engine.execute('!bahasa en');
    expect(enRes.ok).toBe(true);
    expect(finance.getUser().language).toBe('en');

    const csvRes = engine.execute('!ekspor bulan-ini');
    expect(csvRes.ok).toBe(true);
    expect(csvRes.csvExport?.rowCount).toBeGreaterThan(0);
    expect(csvRes.csvExport?.content).toContain('ID,Tanggal,Jenis,Jumlah,Kategori,Dompet,Catatan');

    const bill = finance.listReminders().find((r) => r.status === 'pending')!;
    const payRes = engine.execute(`!tagihan lunas ${bill.id}`);
    expect(payRes.ok).toBe(true);

    // Wipe requires KONFIRMASI
    const denyWipe = engine.execute('!hapus-data');
    expect(denyWipe.ok).toBe(false);
    expect(finance.listTransactions().length).toBeGreaterThan(0);

    const confirmWipe = engine.execute('!hapus-data KONFIRMASI');
    expect(confirmWipe.ok).toBe(true);
    expect(finance.listTransactions()).toHaveLength(0);
    expect(finance.listBudgets()).toHaveLength(0);
    expect(finance.listReminders()).toHaveLength(0);
  });

  it('protects public VPS dashboard sessions with HMAC token & timing-safe password check', () => {
    expect(verifyPassword('rahasia123', 'rahasia123')).toBe(true);
    expect(verifyPassword('salah', 'rahasia123')).toBe(false);

    const token = createSessionToken('rahasia123');
    expect(verifySessionToken(token, 'rahasia123')).toBe(true);
    expect(verifySessionToken(token, 'password-lain')).toBe(false);
    expect(verifySessionToken(`${token}tampered`, 'rahasia123')).toBe(false);
    expect(verifySessionToken(token, 'rahasia123', Date.now() + 31 * 86_400_000)).toBe(false);
  });

  it('isolates data completely between multiple registered user accounts (FR-04)', () => {
    const { finance } = createFixture(false);

    // Owner records a transaction
    const ownerEngine = new CommandEngine(finance);
    ownerEngine.execute('!catat 50000 makan siang owner');
    expect(finance.listTransactions()).toHaveLength(1);

    // Friend registers a brand-new account
    const friend = finance.registerUser({
      username: 'budi99',
      displayName: 'Budi',
      password: 'passwordBudi123',
      discordUserId: '999888777666',
    });
    expect(friend.username).toBe('budi99');

    // Duplicate username rejected
    expect(() =>
      finance.registerUser({ username: 'budi99', displayName: 'Budi 2', password: 'passwordLain' }),
    ).toThrow();

    // Friend authenticates cleanly
    const authOk = finance.authenticateUser('budi99', 'passwordBudi123');
    expect(authOk?.userId).toBe(friend.userId);
    expect(finance.authenticateUser('budi99', 'salah')).toBeNull();

    // Friend's space has 0 of owner's transactions
    const friendFinance = finance.forContext(friend.userId, friend.spaceId);
    expect(friendFinance.listTransactions()).toHaveLength(0);

    // Friend records own transaction -> owner still sees only 1
    const friendEngine = new CommandEngine(friendFinance);
    friendEngine.execute('!catat 25000 kopi budi');
    expect(friendFinance.listTransactions()).toHaveLength(1);
    expect(finance.listTransactions()).toHaveLength(1);
    expect(finance.listTransactions()[0].note).toContain('owner');

    // Discord lookup resolves friend's own space
    const discordCtx = finance.findContextByDiscordUserId('999888777666');
    expect(discordCtx?.userId).toBe(friend.userId);

    // Friend wiping data does NOT touch owner's data
    friendFinance.wipeAllData();
    expect(friendFinance.listTransactions()).toHaveLength(0);
    expect(finance.listTransactions()).toHaveLength(1);
  });

  it('auto-captures bank & e-wallet notifications, filters OTP/promo spam, and blocks duplicates', () => {
    const { finance } = createFixture(false);

    // 1. GoPay QRIS expense auto-creates GoPay wallet and records expense
    const qris = finance.ingestBankNotification({
      packageName: 'com.gojek.gopay',
      title: 'Pembayaran QRIS Berhasil',
      text: 'Pembayaran QRIS Rp 25.000 di Kopi Kenangan berhasil.',
      postTime: 1700000001000,
    });
    expect(qris.recorded).toBe(true);
    expect(qris.transaction?.type).toBe('expense');
    expect(qris.transaction?.amount).toBe(25_000);
    expect(qris.transaction?.walletName).toBe('GoPay');

    // 2. Re-delivery of exact same unread notification (same postTime) is ignored
    const dup = finance.ingestBankNotification({
      packageName: 'com.gojek.gopay',
      title: 'Pembayaran QRIS Berhasil',
      text: 'Pembayaran QRIS Rp 25.000 di Kopi Kenangan berhasil.',
      postTime: 1700000001000,
    });
    expect(dup.recorded).toBe(false);
    expect(dup.duplicate).toBe(true);

    // 2b. Brand-new transaction 5s later with SAME amount (even if old notif wasn't cleared!) IS captured
    const secondSameAmt = finance.ingestBankNotification({
      packageName: 'com.gojek.gopay',
      title: 'Pembayaran QRIS Berhasil',
      text: 'Pembayaran QRIS Rp 25.000 di Kopi Kenangan berhasil.',
      postTime: 1700000006000,
    });
    expect(secondSameAmt.recorded).toBe(true);

    // 3. BCA incoming transfer records income
    const inc = finance.ingestBankNotification({
      packageName: 'com.bca.mybca.omni.android',
      title: 'Transfer Masuk',
      text: 'Uang masuk Rp 1.500.000 dari Klien berhasil diterima.',
    });
    expect(inc.recorded).toBe(true);
    expect(inc.transaction?.type).toBe('income');
    expect(inc.transaction?.amount).toBe(1_500_000);
    expect(inc.transaction?.walletName).toBe('BCA');

    // 3b. GoPay Merchant / English QRIS payment received MUST be income (not expense!)
    const qrisIncome = finance.ingestBankNotification({
      packageName: 'com.gojek.gopay',
      title: 'QRIS Payment Received',
      text: 'QRIS payment of Rp 1.000 at MELLA KUMALASARI, Fashion has been received.',
      postTime: 1700000012000,
    });
    expect(qrisIncome.recorded).toBe(true);
    expect(qrisIncome.transaction?.type).toBe('income');
    expect(qrisIncome.transaction?.amount).toBe(1_000);
    expect(qrisIncome.transaction?.walletName).toBe('GoPay');

    // 3c. BRImo incoming notification without "Rp" prefix (e.g. "Hai Sobat BRI 200.000 sudah masuk ke rekening kamu")
    const briIncome = finance.ingestBankNotification({
      packageName: 'id.co.bri.brimo',
      title: 'BRImo',
      text: 'Hai Sobat BRI 200.000 sudah masuk ke rekening kamu',
      postTime: 1700000015000,
    });
    expect(briIncome.recorded).toBe(true);
    expect(briIncome.transaction?.type).toBe('income');
    expect(briIncome.transaction?.amount).toBe(200_000);
    expect(briIncome.transaction?.walletName).toBe('BRI');

    // 3d. BRImo micro-amount incoming transfer (e.g. Rp100) MUST also be captured
    const briMicro = finance.ingestBankNotification({
      packageName: 'id.co.bri.brimo',
      title: 'BRImo',
      text: 'Sobat BRI! Dana Rp100 masuk ke rekening 010001114928500 pada 14/12/2026 10:22:56 KET.:WD624763711 TKPD',
      postTime: 1700000018000,
    });
    expect(briMicro.recorded).toBe(true);
    expect(briMicro.transaction?.type).toBe('income');
    expect(briMicro.transaction?.amount).toBe(100);
    expect(briMicro.transaction?.walletName).toBe('BRI');

    // 4. Promo & OTP notifications are safely ignored
    const promo = finance.ingestBankNotification({
      packageName: 'id.dana',
      title: 'Promo Cashback 50%',
      text: 'Klaim voucher diskon s/d Rp 50.000 sekarang!',
    });
    expect(promo.recorded).toBe(false);
    expect(promo.ignored).toBe(true);

    const otp = finance.ingestBankNotification({
      packageName: 'com.bca',
      title: 'Kode OTP Rahasia',
      text: 'Kode verifikasi OTP Anda 482910. Jangan berikan ke siapa pun.',
    });
    expect(otp.recorded).toBe(false);
    expect(otp.ignored).toBe(true);
  });

  it('decodes Indonesian EMVCo QRIS payloads (merchant name, city, dynamic amount)', () => {
    const sample =
      '00020101021226370014ID.CO.QRIS.WWW0215ID10200300400505204581253033605405250005802ID5913KOPI KENANGAN6007JAKARTA6304ABCD';
    const parsed = parseQrisPayload(sample);
    expect(parsed).not.toBeNull();
    expect(parsed!.merchantName).toBe('KOPI KENANGAN');
    expect(parsed!.merchantCity).toBe('JAKARTA');
    expect(parsed!.amount).toBe(25_000);
    expect(parsed!.isDynamic).toBe(true);
    expect(parseQrisPayload('https://example.com')).toBeNull();
  });

  it('supports neutral wallet transfers, savings goals, kasbon debts, auto-recurring, notif logs, and daily streak', () => {
    const { finance } = createFixture(false);
    const w1 = finance.listWallets()[0];
    const w2 = finance.createWallet({ name: 'GoPay', type: 'ewallet', initialBalance: 0 });
    const cats = finance.listCategories();

    // Seed w1 with income
    finance.createTransaction({
      type: 'income',
      amount: 500_000,
      categoryId: cats.find((c) => c.type === 'income')!.id,
      walletId: w1.id,
      note: 'Gaji awal',
    });

    // 1. Transfer moves balance without changing income/expense totals
    finance.createTransfer({ fromWalletId: w1.id, toWalletId: w2.id, amount: 200_000, note: 'Top up GoPay' });
    const walletsAfter = finance.listWallets();
    expect(walletsAfter.find((w) => w.id === w1.id)!.balance).toBe(300_000);
    expect(walletsAfter.find((w) => w.id === w2.id)!.balance).toBe(200_000);
    const summaryAfterTr = finance.getSummary('month');
    expect(summaryAfterTr.totalIncome).toBe(500_000);
    expect(summaryAfterTr.totalExpense).toBe(0);

    // 2. Savings Goal (Celengan Meo)
    const goal = finance.createGoal({ name: 'Dana Darurat', targetAmount: 1_000_000, currentAmount: 250_000 });
    expect(goal.percentComplete).toBe(25);
    const topped = finance.contributeGoal(goal.id, 750_000);
    expect(topped.percentComplete).toBe(100);

    // 3. Kasbon / Debt settlement records into wallet
    const debt = finance.createDebt({ personName: 'Andi', direction: 'owed_to_me', amount: 50_000, note: 'Patungan kopi' });
    expect(debt.status).toBe('open');
    const settled = finance.settleDebt(debt.id, w2.id);
    expect(settled.status).toBe('settled');
    expect(finance.listWallets().find((w) => w.id === w2.id)!.balance).toBe(250_000);

    // 4. Auto-Recurring rule runs once for current month
    finance.createRecurring({
      type: 'expense',
      amount: 55_000,
      categoryId: cats.find((c) => c.type === 'expense')!.id,
      walletId: w2.id,
      note: 'Spotify',
      dayOfMonth: 1,
    });
    expect(finance.evaluateDueRecurring()).toBe(1);
    expect(finance.evaluateDueRecurring()).toBe(0); // idempotent in same month

    // 5. Daily streak & Bank Notification Logs
    expect(finance.getDailyStreak()).toBeGreaterThanOrEqual(1);
    finance.ingestBankNotification({ packageName: 'id.dana', title: 'Promo', text: 'Promo diskon 50%' });
    const logs = finance.listBankNotificationLogs();
    expect(logs.length).toBeGreaterThanOrEqual(1);
    expect(logs[0].status).toBe('ignored');
  });
});

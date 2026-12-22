import type { Category, TransactionType, Wallet, WalletType } from '../shared/types.js';
import { parseFreeTextTransaction } from './parser.js';

export interface IncomingNotificationPayload {
  packageName?: string;
  appName?: string;
  title?: string;
  text?: string;
  postTime?: number;
}

export interface BankProviderMatch {
  providerName: string;
  walletType: WalletType;
}

export interface ParsedBankNotification {
  providerName: string;
  walletType: WalletType;
  type: TransactionType;
  amount: number;
  note: string;
  categoryId: number;
  categoryName: string;
  walletId: number | null;
  walletName: string;
}

const PACKAGE_PROVIDERS: Record<string, BankProviderMatch> = {
  'com.bca': { providerName: 'BCA', walletType: 'bank' },
  'com.bca.mybca.omni.android': { providerName: 'BCA', walletType: 'bank' },
  'id.bmri.livin': { providerName: 'Mandiri', walletType: 'bank' },
  'id.co.bri.brimo': { providerName: 'BRI', walletType: 'bank' },
  'src.com.bni': { providerName: 'BNI', walletType: 'bank' },
  'id.bni.wondr': { providerName: 'BNI', walletType: 'bank' },
  'com.jago.digitalbanking': { providerName: 'Bank Jago', walletType: 'bank' },
  'id.co.bankbkemobile.digitalbank': { providerName: 'SeaBank', walletType: 'bank' },
  'com.gojek.gopay': { providerName: 'GoPay', walletType: 'ewallet' },
  'com.gojek.app': { providerName: 'GoPay', walletType: 'ewallet' },
  'com.gojek.gobiz': { providerName: 'GoPay', walletType: 'ewallet' },
  'com.gojek.gopay.merchant': { providerName: 'GoPay', walletType: 'ewallet' },
  'ovo.id': { providerName: 'OVO', walletType: 'ewallet' },
  'id.dana': { providerName: 'DANA', walletType: 'ewallet' },
  'com.shopee.id': { providerName: 'ShopeePay', walletType: 'ewallet' },
  'com.shopeepay.id': { providerName: 'ShopeePay', walletType: 'ewallet' },
  'com.telkom.mwallet': { providerName: 'LinkAja', walletType: 'ewallet' },
};

const NAME_PROVIDERS: Array<{ pattern: RegExp; match: BankProviderMatch }> = [
  { pattern: /\b(bca|mybca|blu)\b/i, match: { providerName: 'BCA', walletType: 'bank' } },
  { pattern: /\b(mandiri|livin)\b/i, match: { providerName: 'Mandiri', walletType: 'bank' } },
  { pattern: /\b(bri|brimo)\b/i, match: { providerName: 'BRI', walletType: 'bank' } },
  { pattern: /\b(bni|wondr)\b/i, match: { providerName: 'BNI', walletType: 'bank' } },
  { pattern: /\b(jago)\b/i, match: { providerName: 'Bank Jago', walletType: 'bank' } },
  { pattern: /\b(seabank)\b/i, match: { providerName: 'SeaBank', walletType: 'bank' } },
  { pattern: /\b(gopay|gojek)\b/i, match: { providerName: 'GoPay', walletType: 'ewallet' } },
  { pattern: /\b(ovo)\b/i, match: { providerName: 'OVO', walletType: 'ewallet' } },
  { pattern: /\b(dana)\b/i, match: { providerName: 'DANA', walletType: 'ewallet' } },
  { pattern: /\b(shopeepay|shopee)\b/i, match: { providerName: 'ShopeePay', walletType: 'ewallet' } },
  { pattern: /\b(linkaja)\b/i, match: { providerName: 'LinkAja', walletType: 'ewallet' } },
];

// Ignore OTPs, promos, login notices, and non-transaction notifications
const IGNORE_PATTERNS = [
  /\b(otp|kode verifikasi|verification code|jangan berikan|do not share|rahasia)\b/i,
  /\b(promo|diskon|discount|voucher|klaim sekarang|cashback s\/d|menangkan|undian|flash sale|gratis ongkir|spesial untukmu)\b/i,
  /\b(berhasil login|login baru|perangkat baru|ganti password|pin berhasil diubah)\b/i,
];

const INCOME_PATTERNS = [
  /\b(uang masuk|dana masuk|transfer masuk|pembayaran masuk|transaksi masuk|trx masuk|sudah masuk|telah masuk|berhasil masuk|masuk ke rekening|masuk ke saldo|terima dana|menerima|berhasil diterima|telah diterima|pembayaran diterima|uang diterima|dana diterima|diterima dari|masuk sebesar|saldo bertambah|kredit|dikreditkan|pengkreditan|mutasi kredit|credited|has been received|payment received|received|incoming|pengembalian dana|refund|cashback diterima|top ?up berhasil|isi saldo berhasil|settlement|payout)\b/i,
  /\(\s*cr\s*\)/i,
  /\+\s*rp\.?\s*\d/i,
];

const STRONG_INCOME_TIEBREAKER =
  /\b(masuk|terima|diterima|menerima|dikreditkan|pengkreditan|received|credited|incoming|refund|pengembalian|top ?up|isi saldo|saldo bertambah|settlement|payout)\b|\(\s*cr\s*\)|\+\s*rp/i;

const EXPENSE_PATTERNS = [
  /\b(pembayaran|berhasil dibayar|bayar|qris|transfer berhasil|transfer ke|kirim uang|debit|debited|pembelian|transaksi berhasil|keluar|paid|sent|tagihan|potongan|tarik tunai)\b/i,
  /-\s*rp\.?\s*\d/i,
];

export function detectProvider(payload: IncomingNotificationPayload): BankProviderMatch | null {
  const pkg = (payload.packageName || '').trim().toLowerCase();
  if (pkg && PACKAGE_PROVIDERS[pkg]) {
    return PACKAGE_PROVIDERS[pkg];
  }
  const combined = `${payload.appName || ''} ${payload.title || ''} ${payload.text || ''}`;
  for (const item of NAME_PROVIDERS) {
    if (item.pattern.test(combined)) {
      return item.match;
    }
  }
  return null;
}

export function extractRupiahAmount(text: string): number | null {
  // 1. Primary: explicit Rp / IDR prefix (e.g. Rp100, Rp 25.000, Rp25.000,00, IDR 150,000.00, Rp 1.500.000)
  const explicitRegex = /(?:rp\.?|idr)\s*(\d{1,3}(?:[.,]\d{3})+|\d+)(?:[.,](\d{2}))?(?!\d)/i;
  const m = text.match(explicitRegex);
  if (m) {
    const rawInt = m[1].replace(/[.,]/g, '');
    const amount = Number(rawInt);
    if (Number.isFinite(amount) && amount >= 1) {
      return Math.round(amount);
    }
  }

  // 2. Fallback for banks like BRImo that omit "Rp" (e.g. "Hai Sobat BRI 200.000 sudah masuk ke rekening kamu")
  // Requires thousand-grouping (.000 or ,000) so plain OTPs, dates, and account numbers are never matched.
  const groupedRegex = /(?<![\d.,/\-])(\d{1,3}(?:[.,]\d{3})+)(?:[.,](\d{2}))?(?![\d.,/\-])/;
  const g = text.match(groupedRegex);
  if (!g) return null;
  const rawInt = g[1].replace(/[.,]/g, '');
  const amount = Number(rawInt);
  if (!Number.isFinite(amount) || amount < 500) return null;
  return Math.round(amount);
}

export function parseBankNotification(
  payload: IncomingNotificationPayload,
  categories: Category[],
  wallets: Wallet[],
): { ok: true; parsed: ParsedBankNotification } | { ok: false; reason: string } {
  const title = (payload.title || '').trim();
  const text = (payload.text || '').trim();
  const combined = `${title} ${text}`.trim();

  if (!combined) {
    return { ok: false, reason: 'Notifikasi kosong.' };
  }

  for (const pat of IGNORE_PATTERNS) {
    if (pat.test(combined)) {
      return { ok: false, reason: 'Diabaikan (OTP / promo / keamanan).' };
    }
  }

  const provider = detectProvider(payload);
  if (!provider) {
    return { ok: false, reason: 'Aplikasi bukan bank/e-wallet yang dikenali.' };
  }

  const amount = extractRupiahAmount(combined);
  if (!amount) {
    return { ok: false, reason: 'Nominal transaksi (Rp/IDR) tidak ditemukan.' };
  }

  const isIncome = INCOME_PATTERNS.some((p) => p.test(combined));
  const isExpense = EXPENSE_PATTERNS.some((p) => p.test(combined));
  if (!isIncome && !isExpense) {
    return { ok: false, reason: 'Bukan notifikasi transaksi masuk/keluar.' };
  }
  const type: TransactionType =
    isIncome && !isExpense
      ? 'income'
      : isIncome && STRONG_INCOME_TIEBREAKER.test(combined)
        ? 'income'
        : 'expense';

  // Match existing wallet or leave walletId null so FinanceService auto-creates it
  const matchedWallet = wallets.find(
    (w) =>
      w.name.toLowerCase() === provider.providerName.toLowerCase() ||
      w.name.toLowerCase().includes(provider.providerName.toLowerCase()),
  );

  // Use our existing free-text parser to infer best category from merchant/note text
  const hintDraft = parseFreeTextTransaction(`${type === 'income' ? '+' : ''}${amount} ${combined}`, categories, wallets);
  const scopedCats = categories.filter((c) => !c.archived && c.type === type);
  const category =
    (hintDraft ? scopedCats.find((c) => c.id === hintDraft.categoryId) : null) ??
    scopedCats.find((c) => /lain|other/i.test(c.name)) ??
    scopedCats[0] ??
    categories[0];

  // Build concise human-readable note (strip redundant Rp amount if long)
  const cleanNote = (text || title).replace(/\s+/g, ' ').trim().slice(0, 140);

  return {
    ok: true,
    parsed: {
      providerName: provider.providerName,
      walletType: provider.walletType,
      type,
      amount,
      note: `[Auto ${provider.providerName}] ${cleanNote}`,
      categoryId: category.id,
      categoryName: category.name,
      walletId: matchedWallet ? matchedWallet.id : null,
      walletName: matchedWallet ? matchedWallet.name : provider.providerName,
    },
  };
}

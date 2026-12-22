import type { Category, ParsedTransactionDraft, TransactionType, Wallet } from '../shared/types.js';

const INCOME_KEYWORDS = [
  'gaji',
  'salary',
  'bonus',
  'freelance',
  'honor',
  'masuk',
  'terima',
  'income',
  'pemasukan',
  'uang saku',
  'transfer masuk',
  'refund',
  'cashback',
  'dividen',
  'jual',
  'komisi',
  'thr',
];

const CATEGORY_HINTS: Array<{ match: RegExp; categoryPattern: RegExp }> = [
  {
    match: /\b(makan|minum|kopi|coffee|sarapan|siang|malam|lunch|dinner|breakfast|jajan|snack|boba|teh|warteg|padang|bakso|mie|ayam|sushi|cafe|resto|gofood|grabfood|shopeefood)\b/i,
    categoryPattern: /makan|minum|food/i,
  },
  {
    match: /\b(gojek|grab|ojol|bensin|pertamax|pertalite|parkir|tol|kereta|krl|mrt|tj|transjakarta|bus|taxi|taksi|uber|transport|tiket|flight)\b/i,
    categoryPattern: /transport/i,
  },
  {
    match: /\b(listrik|pln|air|pdam|wifi|internet|indihome|kos|kost|sewa|rent|pulsa|kuota|cicilan|tagihan|bill|iuran|asuransi|bpjs)\b/i,
    categoryPattern: /tagihan|util|bill/i,
  },
  {
    match: /\b(nonton|bioskop|film|cinema|netflix|spotify|youtube|game|steam|valorant|mlbb|topup|top up|nitro|discord|karaoke|konser|hiburan|jalan|liburan)\b/i,
    categoryPattern: /hiburan|entertain/i,
  },
  {
    match: /\b(belanja|baju|sepatu|tokopedia|shopee|lazada|minimarket|indomaret|alfamart|supermarket|skincare|sabun|shampoo|shopping|beli)\b/i,
    categoryPattern: /belanja|shop/i,
  },
  {
    match: /\b(obat|apotek|dokter|klinik|rs|rumah sakit|vitamin|gym|olahraga|kesehatan|health|medical)\b/i,
    categoryPattern: /kesehatan|health/i,
  },
  {
    match: /\b(gaji|salary|thr|bonus)\b/i,
    categoryPattern: /gaji|salary/i,
  },
  {
    match: /\b(freelance|proyek|project|klien|client|desain|coding|jasa)\b/i,
    categoryPattern: /freelance/i,
  },
  {
    match: /\b(uang saku|jajan bulanan|allowance|ortu|orang tua)\b/i,
    categoryPattern: /saku|allowance/i,
  },
];

/**
 * Parse shorthand Indonesian/English money strings:
 * "25rb", "25k", "1.5jt", "1,5 juta", "Rp 35.000", "25000"
 */
export function parseAmountToken(raw: string): number | null {
  const cleaned = raw.trim().toLowerCase().replace(/^rp\.?\s*/i, '');
  const m = cleaned.match(/^(\d+(?:[.,]\d+)?)\s*(jt|juta|m|rb|ribu|k)?$/i);
  if (!m) {
    // Try thousand-separated integer like 25.000 or 1.250.000
    const sep = cleaned.match(/^(\d{1,3}(?:[.,]\d{3})+)$/);
    if (sep) {
      const n = Number(sep[1].replace(/[.,]/g, ''));
      return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
    }
    return null;
  }

  let numStr = m[1];
  const unit = (m[2] || '').toLowerCase();

  if (!unit) {
    // Handle 25.000 vs 25.5
    if (/^\d{1,3}(\.\d{3})+$/.test(numStr) || /^\d{1,3}(,\d{3})+$/.test(numStr)) {
      const n = Number(numStr.replace(/[.,]/g, ''));
      return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
    }
    numStr = numStr.replace(',', '.');
    const n = Number(numStr);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  }

  numStr = numStr.replace(',', '.');
  const base = Number(numStr);
  if (!Number.isFinite(base) || base <= 0) return null;

  if (unit === 'rb' || unit === 'ribu' || unit === 'k') {
    return Math.round(base * 1_000);
  }
  if (unit === 'jt' || unit === 'juta' || unit === 'm') {
    return Math.round(base * 1_000_000);
  }
  return Math.round(base);
}

export function parseFreeTextTransaction(
  rawInput: string,
  categories: Category[],
  wallets: Wallet[],
): ParsedTransactionDraft | null {
  const text = rawInput.trim();
  if (!text) return null;

  // Match money expressions inside free text (e.g., "+1000000", "Rp 25.000", "25rb", "1.5jt", "25k", "50000")
  const amountRegex =
    /(?:^|\s)[+-]?(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(jt|juta|m|rb|ribu|k)?(?=\s|$|[.,!?])/gi;

  let matchedAmount: number | null = null;
  let matchedSpan = '';

  let match: RegExpExecArray | null;
  while ((match = amountRegex.exec(text)) !== null) {
    const token = `${match[1]}${match[2] ?? ''}`;
    const parsed = parseAmountToken(token);
    if (parsed !== null && parsed >= 100) {
      matchedAmount = parsed;
      matchedSpan = match[0];
      break;
    }
  }

  if (matchedAmount === null) return null;

  const lower = text.toLowerCase();
  const isIncome =
    text.trim().startsWith('+') ||
    INCOME_KEYWORDS.some((kw) => new RegExp(`\\b${kw.replace(/\s+/g, '\\s+')}\\b`, 'i').test(lower));
  const type: TransactionType = isIncome ? 'income' : 'expense';

  // Detect wallet mention
  let selectedWallet = wallets[0];
  let matchedWalletToken = '';
  for (const w of wallets) {
    const wWords = w.name.toLowerCase().split(/\s+/).filter((p) => p.length >= 3);
    if (lower.includes(w.name.toLowerCase())) {
      selectedWallet = w;
      matchedWalletToken = w.name;
      break;
    }
    const partial = wWords.find((word) => new RegExp(`\\b${word}\\b`, 'i').test(lower));
    if (partial) {
      selectedWallet = w;
      matchedWalletToken = partial;
      break;
    }
  }

  // Detect category
  const scopedCategories = categories.filter((c) => !c.archived && c.type === type);
  let selectedCategory =
    scopedCategories.find((c) => lower.includes(c.name.toLowerCase())) ?? null;

  if (!selectedCategory) {
    for (const hint of CATEGORY_HINTS) {
      if (hint.match.test(lower)) {
        const found = scopedCategories.find((c) => hint.categoryPattern.test(c.name));
        if (found) {
          selectedCategory = found;
          break;
        }
      }
    }
  }

  if (!selectedCategory) {
    selectedCategory =
      scopedCategories.find((c) => /lain|other/i.test(c.name)) ??
      scopedCategories[0] ??
      categories[0];
  }

  // Build clean note by stripping amount token and optional wallet preposition
  let note = text.replace(matchedSpan, ' ').replace(/^\s*[+-]\s*/, '');
  if (matchedWalletToken) {
    note = note.replace(new RegExp(`\\b(?:pakai|via|dari|ke|di)?\\s*${matchedWalletToken}\\b`, 'i'), ' ');
  }
  note = note.replace(/\s+/g, ' ').trim();
  if (!note) {
    note = selectedCategory.name;
  }

  return {
    type,
    amount: matchedAmount,
    categoryId: selectedCategory.id,
    categoryName: selectedCategory.name,
    walletId: selectedWallet.id,
    walletName: selectedWallet.name,
    note,
    occurredAt: new Date().toISOString(),
    confidence: note !== selectedCategory.name ? 'high' : 'medium',
  };
}

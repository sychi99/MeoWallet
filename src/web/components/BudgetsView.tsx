import { Archive, BellRing, PiggyBank, Plus, Repeat, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { currentYearMonth, formatMoney } from '../../shared/format';
import { t } from '../../shared/i18n';
import type {
  BudgetItem,
  Category,
  Currency,
  Language,
  RecurringTransaction,
  SavingsGoal,
  TransactionType,
  Wallet,
} from '../../shared/types';
import { api } from '../api';
import { KawaiiCatEmptyState, KawaiiPawIcon } from './KawaiiArt';

interface Props {
  budgets: BudgetItem[];
  categories: Category[];
  wallets: Wallet[];
  goals: SavingsGoal[];
  recurring: RecurringTransaction[];
  currency: Currency;
  lang: Language;
  onChanged: (toast?: string) => void;
}

const COLOR_SWATCHES = ['#FF6B8B', '#2DBE8D', '#FFA94D', '#A67CFF', '#5BB5FF', '#F472B6', '#F5B942', '#9E7B73'];

type SubTab = 'budgets' | 'goals' | 'recurring';

export function BudgetsView({ budgets, categories, wallets, goals, recurring, currency, lang, onChanged }: Props) {
  const dict = t(lang);
  const [subTab, setSubTab] = useState<SubTab>('budgets');

  // Budgets & Categories state
  const [targetCat, setTargetCat] = useState<string>('total');
  const [limitAmount, setLimitAmount] = useState('');
  const [allCategories, setAllCategories] = useState<Category[]>(categories);
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<TransactionType>('expense');
  const [catColor, setCatColor] = useState(COLOR_SWATCHES[0]);

  // Savings Goals state (Celengan Meo)
  const [gName, setGName] = useState('');
  const [gTarget, setGTarget] = useState('');
  const [gInit, setGInit] = useState('');
  const [gColor, setGColor] = useState(COLOR_SWATCHES[0]);
  const [contribAmounts, setContribAmounts] = useState<Record<number, string>>({});

  // Auto-Recurring state
  const [rType, setRType] = useState<TransactionType>('expense');
  const [rAmount, setRAmount] = useState('');
  const [rNote, setRNote] = useState('');
  const [rDay, setRDay] = useState('1');
  const [rCatId, setRCatId] = useState<number>(
    categories.find((c) => c.type === 'expense')?.id ?? categories[0]?.id ?? 1,
  );
  const [rWalletId, setRWalletId] = useState<number>(wallets[0]?.id ?? 1);

  async function refreshAllCategories() {
    setAllCategories(await api.listAllCategories());
  }

  useEffect(() => {
    void refreshAllCategories();
  }, [categories.length]);

  async function handleSaveBudget(e: React.FormEvent) {
    e.preventDefault();
    const limit = Number(limitAmount.replace(/[^\d]/g, ''));
    if (!limit || limit <= 0) return;
    await api.upsertBudget({
      categoryId: targetCat === 'total' ? null : Number(targetCat),
      limitAmount: limit,
      period: currentYearMonth(),
    });
    setLimitAmount('');
    onChanged(lang === 'id' ? 'Anggaran bulanan berhasil disimpan.' : 'Monthly budget saved.');
  }

  async function handleDeleteBudget(id: number) {
    await api.deleteBudget(id);
    onChanged(lang === 'id' ? 'Anggaran dihapus.' : 'Budget removed.');
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!catName.trim()) return;
    await api.createCategory({ name: catName.trim(), type: catType, color: catColor });
    setCatName('');
    await refreshAllCategories();
    onChanged(lang === 'id' ? 'Kategori baru ditambahkan.' : 'Category created.');
  }

  async function toggleArchiveCategory(c: Category) {
    await api.updateCategory(c.id, { archived: !c.archived });
    await refreshAllCategories();
    onChanged(
      c.archived
        ? lang === 'id'
          ? `Kategori "${c.name}" diaktifkan kembali.`
          : `Category "${c.name}" restored.`
        : lang === 'id'
          ? `Kategori "${c.name}" diarsipkan.`
          : `Category "${c.name}" archived.`,
    );
  }

  async function handleCreateGoal(e: React.FormEvent) {
    e.preventDefault();
    const targetAmount = Number(gTarget.replace(/[^\d]/g, ''));
    const currentAmount = Number(gInit.replace(/[^\d]/g, '')) || 0;
    if (!gName.trim() || !targetAmount || targetAmount <= 0) return;
    await api.createGoal({ name: gName.trim(), targetAmount, currentAmount, color: gColor });
    setGName('');
    setGTarget('');
    setGInit('');
    onChanged(lang === 'id' ? 'Celengan Meo baru dibuat!' : 'New savings goal created!');
  }

  async function handleContribute(id: number) {
    const raw = contribAmounts[id] || '';
    const amount = Number(raw.replace(/[^\d]/g, ''));
    if (!amount || amount <= 0) return;
    await api.contributeGoal(id, amount);
    setContribAmounts((prev) => ({ ...prev, [id]: '' }));
    onChanged(lang === 'id' ? 'Yeay! Celengan Meo bertambah~' : 'Savings goal topped up!');
  }

  async function handleCreateRecurring(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(rAmount.replace(/[^\d]/g, ''));
    if (!amount || amount <= 0) return;
    await api.createRecurring({
      type: rType,
      amount,
      categoryId: rCatId,
      walletId: rWalletId,
      note: rNote.trim() || (rType === 'income' ? 'Pemasukan Rutin' : 'Langganan Rutin'),
      dayOfMonth: Math.min(28, Math.max(1, Number(rDay) || 1)),
    });
    setRAmount('');
    setRNote('');
    onChanged(lang === 'id' ? 'Transaksi rutin otomatis ditambahkan!' : 'Auto-recurring rule added!');
  }

  const expenseCategories = categories.filter((c) => c.type === 'expense');
  const recurringScopedCats = categories.filter((c) => c.type === rType);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight flex items-center gap-2 font-kawaii">
          <span
            className="h-8 w-8 rounded-2xl inline-flex items-center justify-center"
            style={{ backgroundColor: 'var(--accent-red-soft)', color: 'var(--accent-primary)' }}
          >
            <KawaiiPawIcon className="h-4 w-4" />
          </span>
          <span>
            {dict.nav.budgets} — <span className="font-mono-num">{currentYearMonth()}</span>
          </span>
        </h1>

        {/* Sub-Tabs */}
        <div
          className="inline-flex flex-wrap rounded-full p-1 gap-1"
          style={{ background: 'var(--bg-subtle)', border: '2px solid var(--border-hairline)' }}
        >
          {(
            [
              { key: 'budgets', label: lang === 'id' ? 'Anggaran' : 'Budgets' },
              { key: 'goals', label: `${lang === 'id' ? 'Celengan Meo' : 'Goals'} (${goals.length})` },
              { key: 'recurring', label: `${lang === 'id' ? 'Rutin Otomatis' : 'Recurring'} (${recurring.length})` },
            ] as Array<{ key: SubTab; label: string }>
          ).map((tItem) => (
            <button
              key={tItem.key}
              type="button"
              onClick={() => setSubTab(tItem.key)}
              className="px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all cursor-pointer"
              style={{
                background: subTab === tItem.key ? 'var(--bg-surface-solid)' : 'transparent',
                color: subTab === tItem.key ? 'var(--accent-primary)' : 'var(--text-muted)',
                boxShadow: subTab === tItem.key ? '0 3px 10px rgba(154, 88, 74, 0.10)' : 'none',
              }}
            >
              {tItem.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: BUDGETS & CATEGORIES */}
      {subTab === 'budgets' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-7 space-y-5">
            <form onSubmit={handleSaveBudget} className="surface-panel p-5">
              <h2 className="text-sm font-semibold mb-3">
                {lang === 'id' ? 'Atur Batas Anggaran Bulanan' : 'Set Monthly Budget Limit'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-5">
                  <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                    {lang === 'id' ? 'Cakupan' : 'Scope'}
                  </label>
                  <select
                    value={targetCat}
                    onChange={(e) => setTargetCat(e.target.value)}
                    className="input-field w-full px-3 py-2 text-sm"
                  >
                    <option value="total">{lang === 'id' ? 'Total Bulanan (Semua Kategori)' : 'Monthly Total (All Categories)'}</option>
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                    {lang === 'id' ? 'Batas Maksimum' : 'Limit'} ({currency})
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={limitAmount}
                    onChange={(e) => setLimitAmount(e.target.value)}
                    placeholder="500000"
                    className="input-field w-full px-3 py-2 text-sm font-mono-num"
                    required
                  />
                </div>
                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    className="btn-primary w-full py-2 px-3 text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    {dict.common.save}
                  </button>
                </div>
              </div>
            </form>

            <section className="surface-panel divide-y divide-[var(--border-hairline)] overflow-hidden">
              {budgets.length === 0 ? (
                <KawaiiCatEmptyState
                  title={lang === 'id' ? 'Belum ada batas anggaran~' : 'No monthly budgets yet~'}
                  subtitle={
                    lang === 'id'
                      ? 'Atur batas pengeluaran di atas biar Meo bisa bantu ingetin!'
                      : 'Set a spending cap above so Meo can help keep watch!'
                  }
                />
              ) : (
                budgets.map((b) => {
                  const barColor =
                    b.status === 'exceeded'
                      ? 'var(--accent-red)'
                      : b.status === 'warning'
                        ? 'var(--accent-amber)'
                        : 'var(--accent-emerald)';
                  const softBg =
                    b.status === 'exceeded'
                      ? 'var(--accent-red-soft)'
                      : b.status === 'warning'
                        ? 'var(--accent-amber-soft)'
                        : 'var(--accent-emerald-soft)';
                  return (
                    <div key={b.id} className="p-5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="h-3 w-3 rounded-full"
                            style={{ backgroundColor: b.categoryColor ?? 'var(--accent-discord)' }}
                          />
                          <span className="font-semibold text-sm">
                            {b.categoryName ?? (lang === 'id' ? 'Total Bulanan' : 'Monthly Total')}
                          </span>
                          <span
                            className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                            style={{ backgroundColor: softBg, color: barColor }}
                          >
                            {b.status === 'exceeded'
                              ? dict.common.exceeded
                              : b.status === 'warning'
                                ? dict.common.warning
                                : dict.common.safe}
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-sm font-mono-num">
                            <strong>{formatMoney(b.spentAmount, currency, lang)}</strong>{' '}
                            <span style={{ color: 'var(--text-muted)' }}>/ {formatMoney(b.limitAmount, currency, lang)}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleDeleteBudget(b.id)}
                            className="p-1.5 rounded hover:bg-[var(--accent-red-soft)] cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="relative h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${Math.min(100, b.percentUsed)}%`, backgroundColor: barColor }}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-px"
                          style={{ left: '80%', backgroundColor: 'var(--text-primary)', opacity: 0.45 }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                        <span className="font-mono-num">
                          {lang === 'id' ? 'Sisa:' : 'Remaining:'}{' '}
                          <strong style={{ color: b.remainingAmount < 0 ? 'var(--accent-red)' : 'var(--text-secondary)' }}>
                            {formatMoney(b.remainingAmount, currency, lang)}
                          </strong>{' '}
                          ({b.percentUsed}%)
                        </span>
                        <div className="flex items-center gap-2">
                          {b.alert80SentAt && (
                            <span className="inline-flex items-center gap-1" style={{ color: 'var(--accent-amber)' }}>
                              <BellRing className="h-3 w-3" />
                              {lang === 'id' ? 'Notifikasi 80% terkirim' : '80% alert sent'}
                            </span>
                          )}
                          {b.alert100SentAt && (
                            <span className="inline-flex items-center gap-1" style={{ color: 'var(--accent-red)' }}>
                              <BellRing className="h-3 w-3" />
                              {lang === 'id' ? 'Notifikasi 100% terkirim' : '100% alert sent'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </section>
          </div>

          <div className="xl:col-span-5 space-y-5">
            <form onSubmit={handleCreateCategory} className="surface-panel p-5 space-y-3">
              <h2 className="text-sm font-semibold">
                {lang === 'id' ? 'Tambah Kategori Kustom' : 'Add Custom Category'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder={lang === 'id' ? 'Contoh: Kopi & Nongkrong' : 'e.g. Subscriptions'}
                  className="input-field px-3 py-2 text-sm"
                  required
                />
                <select
                  value={catType}
                  onChange={(e) => setCatType(e.target.value as TransactionType)}
                  className="input-field px-3 py-2 text-sm"
                >
                  <option value="expense">{dict.common.expense}</option>
                  <option value="income">{dict.common.income}</option>
                </select>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setCatColor(hex)}
                      className="h-6 w-6 rounded-full cursor-pointer transition-transform"
                      style={{
                        backgroundColor: hex,
                        transform: catColor === hex ? 'scale(1.18)' : 'scale(1)',
                        outline: catColor === hex ? '2px solid var(--text-primary)' : 'none',
                        outlineOffset: '2px',
                      }}
                      aria-label={`Color ${hex}`}
                    />
                  ))}
                </div>
                <button type="submit" className="btn-primary px-3.5 py-1.5 text-xs cursor-pointer">
                  {lang === 'id' ? 'Tambah' : 'Add'}
                </button>
              </div>
            </form>

            <section className="surface-panel overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-hairline)] text-sm font-semibold">
                {lang === 'id' ? 'Daftar Kategori' : 'All Categories'} ({allCategories.length})
              </div>
              <div className="divide-y divide-[var(--border-hairline)] max-h-[420px] overflow-y-auto">
                {allCategories.map((c) => (
                  <div key={c.id} className="px-4 py-2.5 flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                      <span className={c.archived ? 'line-through opacity-55' : 'font-medium'}>{c.name}</span>
                      <span
                        className="text-[11px] px-1.5 py-0.5 rounded"
                        style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                      >
                        {c.type === 'income' ? dict.common.income : dict.common.expense}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void toggleArchiveCategory(c)}
                      title={c.archived ? 'Restore' : 'Archive'}
                      className="p-1.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {c.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: CELENGAN MEO (SAVINGS GOALS) */}
      {subTab === 'goals' && (
        <div className="space-y-5">
          <form onSubmit={handleCreateGoal} className="surface-panel p-5 space-y-3">
            <div className="flex items-center gap-2">
              <PiggyBank className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} />
              <h2 className="text-sm font-bold">{lang === 'id' ? 'Buat Celengan Target Tabungan Meo' : 'Create Savings Goal'}</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-4">
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  {lang === 'id' ? 'Nama Target' : 'Goal Name'}
                </label>
                <input
                  type="text"
                  value={gName}
                  onChange={(e) => setGName(e.target.value)}
                  placeholder={lang === 'id' ? 'Contoh: Dana Darurat, Beli HP' : 'e.g. Emergency Fund'}
                  className="input-field w-full px-3 py-2 text-sm"
                  required
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  {lang === 'id' ? 'Target Nominal' : 'Target'} ({currency})
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={gTarget}
                  onChange={(e) => setGTarget(e.target.value)}
                  placeholder="5000000"
                  className="input-field w-full px-3 py-2 text-sm font-mono-num"
                  required
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  {lang === 'id' ? 'Sudah Terkumpul' : 'Saved So Far'}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={gInit}
                  onChange={(e) => setGInit(e.target.value)}
                  placeholder="0"
                  className="input-field w-full px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div className="sm:col-span-2">
                <button type="submit" className="btn-primary w-full py-2 px-3 text-xs inline-flex items-center justify-center gap-1 cursor-pointer">
                  <Plus className="h-4 w-4" />
                  {lang === 'id' ? 'Buat' : 'Create'}
                </button>
              </div>
            </div>
            <div className="flex items-center gap-1.5 pt-1">
              {COLOR_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setGColor(hex)}
                  className="h-5 w-5 rounded-full cursor-pointer transition-transform"
                  style={{
                    backgroundColor: hex,
                    transform: gColor === hex ? 'scale(1.2)' : 'scale(1)',
                    outline: gColor === hex ? '2px solid var(--text-primary)' : 'none',
                    outlineOffset: '2px',
                  }}
                />
              ))}
            </div>
          </form>

          {goals.length === 0 ? (
            <section className="surface-panel">
              <KawaiiCatEmptyState
                title={lang === 'id' ? 'Belum ada Celengan Meo~' : 'No savings goals yet~'}
                subtitle={
                  lang === 'id'
                    ? 'Buat target tabungan impianmu di atas, lalu isi sedikit demi sedikit bareng Meo!'
                    : 'Create your first savings goal above and watch it grow with Meo!'
                }
              />
            </section>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {goals.map((g) => (
                <section key={g.id} className="surface-panel p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-9 w-9 rounded-2xl flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: g.color }}
                      >
                        {g.percentComplete >= 100 ? <Sparkles className="h-4 w-4" /> : <PiggyBank className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold truncate">{g.name}</div>
                        <div className="text-xs font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                          <strong>{formatMoney(g.currentAmount, currency, lang)}</strong> / {formatMoney(g.targetAmount, currency, lang)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className="rounded-full px-2.5 py-0.5 text-xs font-extrabold font-mono-num"
                        style={{
                          backgroundColor: g.percentComplete >= 100 ? 'var(--accent-emerald-soft)' : 'var(--bg-subtle)',
                          color: g.percentComplete >= 100 ? 'var(--accent-emerald)' : g.color,
                        }}
                      >
                        {g.percentComplete}%
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteGoal(g.id);
                          onChanged(lang === 'id' ? 'Celengan dihapus.' : 'Goal deleted.');
                        }}
                        className="p-1.5 rounded-xl hover:bg-[var(--accent-red-soft)] cursor-pointer"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="h-3 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, g.percentComplete)}%`, backgroundColor: g.color }}
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={contribAmounts[g.id] || ''}
                      onChange={(e) => setContribAmounts((prev) => ({ ...prev, [g.id]: e.target.value }))}
                      placeholder={lang === 'id' ? 'Isi nominal, mis. 50000' : 'Top up amount...'}
                      className="input-field flex-1 px-3 py-1.5 text-xs font-mono-num"
                    />
                    <button
                      type="button"
                      onClick={() => void handleContribute(g.id)}
                      className="btn-primary px-3.5 py-1.5 text-xs cursor-pointer shrink-0"
                    >
                      + {lang === 'id' ? 'Isi Celengan' : 'Add'}
                    </button>
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: AUTO-RECURRING TRANSACTIONS */}
      {subTab === 'recurring' && (
        <div className="space-y-5">
          <form onSubmit={handleCreateRecurring} className="surface-panel p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Repeat className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} />
              <h2 className="text-sm font-bold">
                {lang === 'id' ? 'Tambah Transaksi Rutin Otomatis Bulanan' : 'Add Monthly Auto-Recurring Transaction'}
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-2">
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  {lang === 'id' ? 'Jenis' : 'Type'}
                </label>
                <select
                  value={rType}
                  onChange={(e) => {
                    const next = e.target.value as TransactionType;
                    setRType(next);
                    const match = categories.find((c) => c.type === next);
                    if (match) setRCatId(match.id);
                  }}
                  className="input-field w-full px-3 py-2 text-sm"
                >
                  <option value="expense">{dict.common.expense}</option>
                  <option value="income">{dict.common.income}</option>
                </select>
              </div>
              <div className="lg:col-span-2">
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  {lang === 'id' ? 'Nominal' : 'Amount'}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={rAmount}
                  onChange={(e) => setRAmount(e.target.value)}
                  placeholder="150000"
                  className="input-field w-full px-3 py-2 text-sm font-mono-num"
                  required
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  {lang === 'id' ? 'Kategori' : 'Category'}
                </label>
                <select
                  value={rCatId}
                  onChange={(e) => setRCatId(Number(e.target.value))}
                  className="input-field w-full px-3 py-2 text-sm"
                >
                  {recurringScopedCats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-2">
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  {lang === 'id' ? 'Dompet' : 'Wallet'}
                </label>
                <select
                  value={rWalletId}
                  onChange={(e) => setRWalletId(Number(e.target.value))}
                  className="input-field w-full px-3 py-2 text-sm"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-2">
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  {lang === 'id' ? 'Catatan' : 'Note'}
                </label>
                <input
                  type="text"
                  value={rNote}
                  onChange={(e) => setRNote(e.target.value)}
                  placeholder="Spotify / Gaji..."
                  className="input-field w-full px-3 py-2 text-sm"
                />
              </div>
              <div className="lg:col-span-1">
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  {lang === 'id' ? 'Tgl (1-28)' : 'Day'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={28}
                  value={rDay}
                  onChange={(e) => setRDay(e.target.value)}
                  className="input-field w-full px-2.5 py-2 text-sm font-mono-num"
                />
              </div>
              <div className="lg:col-span-1">
                <button type="submit" className="btn-primary w-full py-2 px-3 text-xs cursor-pointer">
                  + {lang === 'id' ? 'Atur' : 'Add'}
                </button>
              </div>
            </div>
          </form>

          <section className="surface-panel divide-y divide-[var(--border-hairline)] overflow-hidden">
            {recurring.length === 0 ? (
              <KawaiiCatEmptyState
                title={lang === 'id' ? 'Belum ada transaksi rutin~' : 'No auto-recurring rules yet~'}
                subtitle={
                  lang === 'id'
                    ? 'Atur gaji bulanan, uang kos, atau langganan agar Meo mencatatnya otomatis setiap bulan!'
                    : 'Set up salary, rent, or subscriptions so Meo logs them automatically each month!'
                }
              />
            ) : (
              recurring.map((r) => (
                <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold flex items-center gap-2">
                      <span className={r.active ? '' : 'line-through opacity-50'}>{r.note}</span>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-extrabold font-mono-num"
                        style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
                      >
                        {lang === 'id' ? `Tiap tgl ${r.dayOfMonth}` : `Day ${r.dayOfMonth}`}
                      </span>
                    </div>
                    <div className="text-xs font-semibold mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {r.categoryName} · {r.walletName}
                      {r.lastRunMonth ? ` · ${lang === 'id' ? 'Terakhir jalan' : 'Last run'}: ${r.lastRunMonth}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span
                      className="text-sm font-extrabold font-mono-num"
                      style={{ color: r.type === 'income' ? 'var(--accent-emerald)' : 'var(--accent-red)' }}
                    >
                      {r.type === 'income' ? '+' : '-'}
                      {formatMoney(r.amount, currency, lang)}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.toggleRecurring(r.id, !r.active);
                        onChanged(r.active ? 'Aturan rutin dijeda.' : 'Aturan rutin diaktifkan.');
                      }}
                      className="btn-secondary px-2.5 py-1 text-[11px] cursor-pointer"
                    >
                      {r.active ? (lang === 'id' ? 'Aktif' : 'Active') : lang === 'id' ? 'Jeda' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteRecurring(r.id);
                        onChanged(lang === 'id' ? 'Transaksi rutin dihapus.' : 'Recurring rule deleted.');
                      }}
                      className="p-1.5 rounded-xl hover:bg-[var(--accent-red-soft)] cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>
        </div>
      )}
    </div>
  );
}

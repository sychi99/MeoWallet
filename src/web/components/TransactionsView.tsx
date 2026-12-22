import { Check, Download, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatMoney, formatShortDate } from '../../shared/format';
import { t } from '../../shared/i18n';
import type { Category, Currency, Language, PeriodKey, Transaction, TransactionType, Wallet } from '../../shared/types';
import { api } from '../api';
import { KawaiiCatEmptyState, KawaiiPawIcon } from './KawaiiArt';

interface Props {
  period: PeriodKey;
  currency: Currency;
  lang: Language;
  categories: Category[];
  wallets: Wallet[];
  onChanged: (toast?: string) => void;
  onExportCsv: () => void;
}

export function TransactionsView({ period, currency, lang, categories, wallets, onChanged, onExportCsv }: Props) {
  const dict = t(lang);
  const [items, setItems] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'' | TransactionType>('');
  const [filterWallet, setFilterWallet] = useState<string>('');
  const [filterCategory, setFilterCategory] = useState<string>('');

  // Inline create form
  const [newType, setNewType] = useState<TransactionType>('expense');
  const [newAmount, setNewAmount] = useState('');
  const [newCategoryId, setNewCategoryId] = useState<number>(
    categories.find((c) => c.type === 'expense')?.id ?? categories[0]?.id ?? 1,
  );
  const [newWalletId, setNewWalletId] = useState<number>(wallets[0]?.id ?? 1);
  const [newNote, setNewNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Inline row edit
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editType, setEditType] = useState<TransactionType>('expense');
  const [editAmount, setEditAmount] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editCategoryId, setEditCategoryId] = useState<number>(1);
  const [editWalletId, setEditWalletId] = useState<number>(1);

  async function load() {
    setLoading(true);
    try {
      const list = await api.listTransactions({
        period,
        type: filterType || undefined,
        walletId: filterWallet ? Number(filterWallet) : undefined,
        categoryId: filterCategory ? Number(filterCategory) : undefined,
        search,
      });
      setItems(list);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [period, filterType, filterWallet, filterCategory, search]);

  const scopedCategories = categories.filter((c) => c.type === newType);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(newAmount.replace(/[^\d]/g, ''));
    if (!amt || amt <= 0) return;
    setSubmitting(true);
    try {
      await api.createTransaction({
        type: newType,
        amount: amt,
        categoryId: newCategoryId,
        walletId: newWalletId,
        note: newNote.trim() || scopedCategories.find((c) => c.id === newCategoryId)?.name || '-',
      });
      setNewAmount('');
      setNewNote('');
      await load();
      onChanged(lang === 'id' ? 'Transaksi berhasil dicatat.' : 'Transaction recorded.');
    } finally {
      setSubmitting(false);
    }
  }

  function startEdit(tx: Transaction) {
    setEditingId(tx.id);
    setEditType(tx.type);
    setEditAmount(String(tx.amount));
    setEditNote(tx.note);
    setEditCategoryId(tx.categoryId);
    setEditWalletId(tx.walletId);
  }

  async function saveEdit(id: number) {
    const amt = Number(editAmount.replace(/[^\d]/g, ''));
    if (!amt || amt <= 0) return;
    await api.updateTransaction(id, {
      type: editType,
      amount: amt,
      note: editNote,
      categoryId: editCategoryId,
      walletId: editWalletId,
    });
    setEditingId(null);
    await load();
    onChanged(lang === 'id' ? `Transaksi #${id} diperbarui.` : `Transaction #${id} updated.`);
  }

  async function handleDelete(id: number) {
    await api.deleteTransaction(id);
    await load();
    onChanged(lang === 'id' ? `Transaksi #${id} dihapus (bisa dibatalkan dalam 60 detik).` : `Transaction #${id} deleted.`);
  }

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
          <span>{dict.nav.transactions}</span>
        </h1>
        <button
          type="button"
          onClick={onExportCsv}
          className="btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" style={{ color: 'var(--accent-primary)' }} />
          {dict.common.exportCsv} ({dict.periods[period]})
        </button>
      </div>

      {/* Inline Manual Entry Panel */}
      <form onSubmit={handleCreate} className="surface-panel p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              {lang === 'id' ? 'Jenis' : 'Type'}
            </label>
            <div className="grid grid-cols-2 rounded-2xl overflow-hidden border-2 border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => {
                  setNewType('expense');
                  const first = categories.find((c) => c.type === 'expense');
                  if (first) setNewCategoryId(first.id);
                }}
                className="py-2 text-xs font-semibold cursor-pointer transition-colors"
                style={{
                  backgroundColor: newType === 'expense' ? 'var(--accent-red-soft)' : 'var(--bg-subtle)',
                  color: newType === 'expense' ? 'var(--accent-red)' : 'var(--text-secondary)',
                }}
              >
                {lang === 'id' ? 'Keluar' : 'Expense'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewType('income');
                  const first = categories.find((c) => c.type === 'income');
                  if (first) setNewCategoryId(first.id);
                }}
                className="py-2 text-xs font-semibold cursor-pointer transition-colors"
                style={{
                  backgroundColor: newType === 'income' ? 'var(--accent-emerald-soft)' : 'var(--bg-subtle)',
                  color: newType === 'income' ? 'var(--accent-emerald)' : 'var(--text-secondary)',
                }}
              >
                {lang === 'id' ? 'Masuk' : 'Income'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              {lang === 'id' ? 'Jumlah' : 'Amount'} ({currency})
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={newAmount}
              onChange={(e) => setNewAmount(e.target.value)}
              placeholder="25000"
              className="input-field w-full px-3 py-2 text-sm font-mono-num"
              required
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              {lang === 'id' ? 'Kategori' : 'Category'}
            </label>
            <select
              value={newCategoryId}
              onChange={(e) => setNewCategoryId(Number(e.target.value))}
              className="input-field w-full px-3 py-2 text-sm"
            >
              {scopedCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              {lang === 'id' ? 'Dompet' : 'Wallet'}
            </label>
            <select
              value={newWalletId}
              onChange={(e) => setNewWalletId(Number(e.target.value))}
              className="input-field w-full px-3 py-2 text-sm"
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              {lang === 'id' ? 'Catatan' : 'Note'}
            </label>
            <input
              type="text"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder={lang === 'id' ? 'Makan siang warteg...' : 'Lunch, coffee...'}
              className="input-field w-full px-3 py-2 text-sm"
            />
          </div>

          <div className="lg:col-span-1">
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full py-2 px-3 text-sm inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {dict.common.recordNow}
            </button>
          </div>
        </div>
      </form>

      {/* Filters + Table */}
      <section className="surface-panel overflow-hidden">
        <div className="p-4 border-b border-[var(--border-hairline)] flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={dict.common.searchPlaceholder}
              className="input-field w-full pl-9 pr-3 py-2 text-sm"
            />
          </div>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as '' | TransactionType)}
            className="input-field px-3 py-2 text-xs"
          >
            <option value="">{lang === 'id' ? 'Semua Jenis' : 'All Types'}</option>
            <option value="expense">{dict.common.expense}</option>
            <option value="income">{dict.common.income}</option>
          </select>

          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="input-field px-3 py-2 text-xs"
          >
            <option value="">{lang === 'id' ? 'Semua Kategori' : 'All Categories'}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={filterWallet}
            onChange={(e) => setFilterWallet(e.target.value)}
            className="input-field px-3 py-2 text-xs"
          >
            <option value="">{lang === 'id' ? 'Semua Dompet' : 'All Wallets'}</option>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr
                className="text-xs border-b border-[var(--border-hairline)]"
                style={{ color: 'var(--text-muted)', backgroundColor: 'var(--bg-subtle)' }}
              >
                <th className="py-2.5 px-4 font-medium">ID</th>
                <th className="py-2.5 px-4 font-medium">{lang === 'id' ? 'Tanggal' : 'Date'}</th>
                <th className="py-2.5 px-4 font-medium">{lang === 'id' ? 'Catatan' : 'Note'}</th>
                <th className="py-2.5 px-4 font-medium">{lang === 'id' ? 'Kategori' : 'Category'}</th>
                <th className="py-2.5 px-4 font-medium">{lang === 'id' ? 'Dompet' : 'Wallet'}</th>
                <th className="py-2.5 px-4 font-medium text-right">{lang === 'id' ? 'Nominal' : 'Amount'}</th>
                <th className="py-2.5 px-4 font-medium text-right">{lang === 'id' ? 'Aksi' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)] text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                    {lang === 'id' ? 'Memuat transaksi...' : 'Loading transactions...'}
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <KawaiiCatEmptyState
                      title={lang === 'id' ? 'Belum ada transaksi di filter ini~' : 'No transactions match this filter~'}
                      subtitle={
                        lang === 'id'
                          ? 'Coba tambahkan transaksi baru di atas atau ubah filternya ya!'
                          : 'Add a new transaction above or try clearing your filters!'
                      }
                    />
                  </td>
                </tr>
              ) : (
                items.map((tx) => {
                  const isEditing = editingId === tx.id;
                  return (
                    <tr key={tx.id} className="hover:bg-[var(--bg-subtle)] transition-colors">
                      <td className="py-3 px-4 font-mono-num text-xs" style={{ color: 'var(--text-muted)' }}>
                        #{tx.id}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                        {formatShortDate(tx.occurredAt, lang)}
                      </td>
                      <td className="py-3 px-4">
                        {isEditing ? (
                          <input
                            value={editNote}
                            onChange={(e) => setEditNote(e.target.value)}
                            className="input-field px-2.5 py-1 text-xs w-full"
                          />
                        ) : (
                          <span className="font-medium">{tx.note}</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {isEditing ? (
                          <select
                            value={editCategoryId}
                            onChange={(e) => setEditCategoryId(Number(e.target.value))}
                            className="input-field px-2 py-1 text-xs"
                          >
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs">
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tx.categoryColor }} />
                            {tx.categoryName}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {isEditing ? (
                          <select
                            value={editWalletId}
                            onChange={(e) => setEditWalletId(Number(e.target.value))}
                            className="input-field px-2 py-1 text-xs"
                          >
                            {wallets.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          tx.walletName
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const nextType: TransactionType = editType === 'expense' ? 'income' : 'expense';
                                setEditType(nextType);
                                const matchCat = categories.find((c) => c.type === nextType);
                                if (matchCat) setEditCategoryId(matchCat.id);
                              }}
                              title={lang === 'id' ? 'Klik untuk ubah Masuk / Keluar' : 'Toggle Income / Expense'}
                              className="rounded-full px-2 py-1 text-[11px] font-extrabold cursor-pointer"
                              style={{
                                backgroundColor: editType === 'income' ? 'var(--accent-emerald-soft)' : 'var(--accent-red-soft)',
                                color: editType === 'income' ? 'var(--accent-emerald)' : 'var(--accent-red)',
                              }}
                            >
                              {editType === 'income' ? (lang === 'id' ? '+ Masuk' : '+ In') : lang === 'id' ? '- Keluar' : '- Out'}
                            </button>
                            <input
                              value={editAmount}
                              onChange={(e) => setEditAmount(e.target.value)}
                              className="input-field px-2.5 py-1 text-xs w-24 text-right font-mono-num"
                            />
                          </div>
                        ) : (
                          <span style={{ color: tx.type === 'income' ? 'var(--accent-emerald)' : 'var(--text-primary)' }}>
                            {tx.type === 'income' ? '+' : '-'}
                            {formatMoney(tx.amount, currency, lang)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void saveEdit(tx.id)}
                              className="p-1.5 rounded hover:bg-[var(--accent-emerald-soft)] cursor-pointer"
                              style={{ color: 'var(--accent-emerald)' }}
                            >
                              <Check className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="p-1.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(tx)}
                              title={dict.common.edit}
                              className="p-1.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(tx.id)}
                              title={dict.common.delete}
                              className="p-1.5 rounded hover:bg-[var(--accent-red-soft)] cursor-pointer"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

import {
  ArrowRightLeft,
  Banknote,
  CalendarClock,
  CheckCircle2,
  Handshake,
  Landmark,
  Plus,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { formatMoney, formatShortDate } from '../../shared/format';
import { t } from '../../shared/i18n';
import type {
  Currency,
  DebtDirection,
  DebtItem,
  Language,
  Reminder,
  ReminderRecurrence,
  Wallet,
  WalletTransfer,
  WalletType,
} from '../../shared/types';
import { api } from '../api';
import { KawaiiCatEmptyState, KawaiiPawIcon } from './KawaiiArt';

interface Props {
  wallets: Wallet[];
  reminders: Reminder[];
  transfers: WalletTransfer[];
  debts: DebtItem[];
  currency: Currency;
  lang: Language;
  privacyMode?: boolean;
  onChanged: (toast?: string) => void;
}

type SubTab = 'wallets' | 'bills' | 'debts';

export function WalletsBillsView({
  wallets,
  reminders,
  transfers,
  debts,
  currency,
  lang,
  privacyMode = false,
  onChanged,
}: Props) {
  const dict = t(lang);
  const [subTab, setSubTab] = useState<SubTab>('wallets');
  const mask = (val: number) => (privacyMode ? 'Rp ••••••' : formatMoney(val, currency, lang));

  // New wallet form
  const [wName, setWName] = useState('');
  const [wType, setWType] = useState<WalletType>('ewallet');
  const [wInit, setWInit] = useState('');

  // Transfer between wallets form
  const [trFrom, setTrFrom] = useState<number>(wallets[0]?.id ?? 1);
  const [trTo, setTrTo] = useState<number>(wallets[1]?.id ?? wallets[0]?.id ?? 1);
  const [trAmount, setTrAmount] = useState('');
  const [trNote, setTrNote] = useState('');

  // New bill form
  const [bName, setBName] = useState('');
  const [bAmount, setBAmount] = useState('');
  const [bDay, setBDay] = useState('20');
  const [bRecur, setBRecur] = useState<ReminderRecurrence>('monthly');

  // New debt / kasbon form
  const [dPerson, setDPerson] = useState('');
  const [dDir, setDDir] = useState<DebtDirection>('owed_to_me');
  const [dAmount, setDAmount] = useState('');
  const [dNote, setDNote] = useState('');
  const [settleWalletId, setSettleWalletId] = useState<number>(wallets[0]?.id ?? 1);

  async function handleAddWallet(e: React.FormEvent) {
    e.preventDefault();
    if (!wName.trim()) return;
    await api.createWallet({
      name: wName.trim(),
      type: wType,
      initialBalance: Number(wInit.replace(/[^\d]/g, '')) || 0,
    });
    setWName('');
    setWInit('');
    onChanged(lang === 'id' ? 'Dompet baru ditambahkan.' : 'Wallet added.');
  }

  async function handleArchiveWallet(id: number) {
    try {
      await api.archiveWallet(id);
      onChanged(lang === 'id' ? 'Dompet diarsipkan.' : 'Wallet archived.');
    } catch (err) {
      onChanged((err as Error).message);
    }
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(trAmount.replace(/[^\d]/g, ''));
    if (!amount || amount <= 0 || trFrom === trTo) return;
    try {
      await api.createTransfer({ fromWalletId: trFrom, toWalletId: trTo, amount, note: trNote.trim() });
      setTrAmount('');
      setTrNote('');
      onChanged(lang === 'id' ? 'Transfer antar dompet berhasil dicatat!' : 'Wallet transfer recorded!');
    } catch (err) {
      onChanged((err as Error).message);
    }
  }

  async function handleAddBill(e: React.FormEvent) {
    e.preventDefault();
    if (!bName.trim()) return;
    await api.createReminder({
      name: bName.trim(),
      amount: Number(bAmount.replace(/[^\d]/g, '')) || 0,
      dueDay: Math.min(31, Math.max(1, Number(bDay) || 1)),
      recurrence: bRecur,
    });
    setBName('');
    setBAmount('');
    onChanged(lang === 'id' ? 'Pengingat tagihan ditambahkan.' : 'Bill reminder added.');
  }

  async function handleMarkPaid(id: number) {
    await api.markReminderPaid(id, true);
    onChanged(lang === 'id' ? 'Tagihan ditandai lunas & pengeluaran tercatat.' : 'Bill marked paid & expense recorded.');
  }

  async function handleDeleteBill(id: number) {
    await api.deleteReminder(id);
    onChanged(lang === 'id' ? 'Pengingat tagihan dihapus.' : 'Bill reminder deleted.');
  }

  async function handleAddDebt(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(dAmount.replace(/[^\d]/g, ''));
    if (!dPerson.trim() || !amount || amount <= 0) return;
    await api.createDebt({ personName: dPerson.trim(), direction: dDir, amount, note: dNote.trim() });
    setDPerson('');
    setDAmount('');
    setDNote('');
    onChanged(lang === 'id' ? 'Catatan kasbon ditambahkan!' : 'Debt record added!');
  }

  const totalBalance = wallets.reduce((acc, w) => acc + w.balance, 0);
  const openDebts = debts.filter((d) => d.status === 'open');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight flex items-center gap-2 font-kawaii">
          <span
            className="h-8 w-8 rounded-2xl inline-flex items-center justify-center"
            style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
          >
            <KawaiiPawIcon className="h-4 w-4" />
          </span>
          <span>{dict.nav.wallets}</span>
        </h1>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className="text-xs font-mono-num rounded-full px-3.5 py-1.5"
            style={{
              background: 'var(--bg-surface-solid)',
              border: '2px solid var(--border-hairline)',
              color: 'var(--text-secondary)',
            }}
          >
            {dict.common.totalBalance}: <strong style={{ color: 'var(--accent-emerald)' }}>{mask(totalBalance)}</strong>
          </div>

          <div
            className="inline-flex flex-wrap rounded-full p-1 gap-1"
            style={{ background: 'var(--bg-subtle)', border: '2px solid var(--border-hairline)' }}
          >
            {(
              [
                { key: 'wallets', label: lang === 'id' ? 'Dompet & Transfer' : 'Wallets & Transfer' },
                { key: 'bills', label: `${lang === 'id' ? 'Tagihan' : 'Bills'} (${reminders.length})` },
                { key: 'debts', label: `${lang === 'id' ? 'Kasbon' : 'Split / Debts'} (${openDebts.length})` },
              ] as Array<{ key: SubTab; label: string }>
            ).map((tItem) => (
              <button
                key={tItem.key}
                type="button"
                onClick={() => setSubTab(tItem.key)}
                className="px-3 py-1.5 rounded-full text-xs font-extrabold transition-all cursor-pointer"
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
      </div>

      {/* TAB 1: WALLETS + INTER-WALLET TRANSFERS */}
      {subTab === 'wallets' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-6 space-y-5">
            <form onSubmit={handleAddWallet} className="surface-panel p-5 space-y-3">
              <h2 className="text-sm font-semibold">{lang === 'id' ? 'Tambah Dompet / Akun' : 'Add Wallet / Account'}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <input
                  type="text"
                  value={wName}
                  onChange={(e) => setWName(e.target.value)}
                  placeholder={lang === 'id' ? 'Contoh: OVO, Mandiri, Tunai' : 'e.g. OVO, Cash, Bank'}
                  className="input-field sm:col-span-5 px-3 py-2 text-sm"
                  required
                />
                <select
                  value={wType}
                  onChange={(e) => setWType(e.target.value as WalletType)}
                  className="input-field sm:col-span-3 px-2.5 py-2 text-sm"
                >
                  <option value="ewallet">E-Wallet</option>
                  <option value="bank">Bank</option>
                  <option value="cash">{lang === 'id' ? 'Tunai' : 'Cash'}</option>
                </select>
                <input
                  type="text"
                  inputMode="numeric"
                  value={wInit}
                  onChange={(e) => setWInit(e.target.value)}
                  placeholder={lang === 'id' ? 'Saldo awal' : 'Initial bal'}
                  className="input-field sm:col-span-4 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div className="flex justify-end">
                <button type="submit" className="btn-primary px-3.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer">
                  <Plus className="h-3.5 w-3.5" />
                  {lang === 'id' ? 'Tambah Dompet' : 'Add Wallet'}
                </button>
              </div>
            </form>

            <section className="surface-panel divide-y divide-[var(--border-hairline)] overflow-hidden">
              {wallets.map((w) => {
                const Icon = w.type === 'bank' ? Landmark : w.type === 'ewallet' ? Smartphone : Banknote;
                return (
                  <div key={w.id} className="p-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0"
                        style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold flex items-center gap-2">
                          <span>{w.name}</span>
                          <span
                            className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded-full font-bold"
                            style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                          >
                            {w.type}
                          </span>
                        </div>
                        <div className="text-xs font-mono-num mt-0.5 flex flex-wrap gap-x-2.5" style={{ color: 'var(--text-muted)' }}>
                          <span>{lang === 'id' ? 'Awal' : 'Init'}: {mask(w.initialBalance)}</span>
                          <span style={{ color: 'var(--accent-emerald)' }}>+{mask(w.totalIncome)}</span>
                          <span style={{ color: 'var(--accent-red)' }}>-{mask(w.totalExpense)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="text-base font-extrabold font-mono-num">{mask(w.balance)}</span>
                      {wallets.length > 1 && (
                        <button
                          type="button"
                          onClick={() => void handleArchiveWallet(w.id)}
                          title={lang === 'id' ? 'Arsipkan dompet' : 'Archive wallet'}
                          className="p-1.5 rounded-xl hover:bg-[var(--accent-red-soft)] cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          </div>

          {/* Transfer Antar Dompet */}
          <div className="xl:col-span-6 space-y-5">
            <form onSubmit={handleTransfer} className="surface-panel p-5 space-y-3">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="h-4 w-4" style={{ color: 'var(--accent-aqua)' }} />
                <h2 className="text-sm font-bold">
                  {lang === 'id' ? 'Transfer / Pindah Saldo Antar Dompet' : 'Transfer Between Wallets'}
                </h2>
              </div>
              <p className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                {lang === 'id'
                  ? 'Top up e-wallet atau pindah saldo tanpa terhitung sebagai pengeluaran/pemasukan.'
                  : 'Move balance between wallets without affecting income or expense totals.'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--text-secondary)' }}>
                    {lang === 'id' ? 'Dari Dompet' : 'From Wallet'}
                  </label>
                  <select
                    value={trFrom}
                    onChange={(e) => setTrFrom(Number(e.target.value))}
                    className="input-field w-full px-3 py-2 text-sm"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--text-secondary)' }}>
                    {lang === 'id' ? 'Ke Dompet' : 'To Wallet'}
                  </label>
                  <select
                    value={trTo}
                    onChange={(e) => setTrTo(Number(e.target.value))}
                    className="input-field w-full px-3 py-2 text-sm"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  inputMode="numeric"
                  value={trAmount}
                  onChange={(e) => setTrAmount(e.target.value)}
                  placeholder={lang === 'id' ? 'Nominal, mis. 200000' : 'Amount'}
                  className="input-field px-3 py-2 text-sm font-mono-num"
                  required
                />
                <input
                  type="text"
                  value={trNote}
                  onChange={(e) => setTrNote(e.target.value)}
                  placeholder={lang === 'id' ? 'Catatan (opsional, mis. Top up GoPay)' : 'Note (optional)'}
                  className="input-field px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={wallets.length < 2 || trFrom === trTo}
                  className="btn-aqua px-4 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  {lang === 'id' ? 'Pindahkan Saldo' : 'Transfer Now'}
                </button>
              </div>
            </form>

            <section className="surface-panel divide-y divide-[var(--border-hairline)] overflow-hidden">
              <div className="px-4 py-3 text-xs font-extrabold" style={{ color: 'var(--text-secondary)' }}>
                {lang === 'id' ? 'Riwayat Transfer Dompet' : 'Recent Transfers'} ({transfers.length})
              </div>
              {transfers.length === 0 ? (
                <KawaiiCatEmptyState
                  title={lang === 'id' ? 'Belum ada transfer dompet~' : 'No wallet transfers yet~'}
                  subtitle={
                    lang === 'id'
                      ? 'Gunakan form di atas saat top up GoPay/DANA/OVO dari rekening bank!'
                      : 'Use the form above when topping up e-wallets from your bank!'
                  }
                />
              ) : (
                transfers.map((tr) => (
                  <div key={tr.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-extrabold truncate">
                        {tr.fromWalletName} → {tr.toWalletName}
                      </div>
                      <div style={{ color: 'var(--text-muted)' }}>
                        {formatShortDate(tr.createdAt, lang)}
                        {tr.note ? ` · ${tr.note}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-num font-extrabold" style={{ color: 'var(--accent-aqua)' }}>
                        {mask(tr.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteTransfer(tr.id);
                          onChanged(lang === 'id' ? 'Transfer dihapus.' : 'Transfer deleted.');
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
        </div>
      )}

      {/* TAB 2: BILL REMINDERS */}
      {subTab === 'bills' && (
        <div className="space-y-5 max-w-3xl">
          <form onSubmit={handleAddBill} className="surface-panel p-5 space-y-3">
            <h2 className="text-sm font-semibold">
              {lang === 'id' ? 'Tambah Pengingat Tagihan (H-3 & Hari H)' : 'Add Bill Reminder (3d & Due Day)'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                value={bName}
                onChange={(e) => setBName(e.target.value)}
                placeholder={lang === 'id' ? 'Contoh: Listrik PLN, Kos' : 'e.g. Electricity, Rent'}
                className="input-field sm:col-span-5 px-3 py-2 text-sm"
                required
              />
              <input
                type="text"
                inputMode="numeric"
                value={bAmount}
                onChange={(e) => setBAmount(e.target.value)}
                placeholder={lang === 'id' ? 'Nominal' : 'Amount'}
                className="input-field sm:col-span-3 px-3 py-2 text-sm font-mono-num"
              />
              <input
                type="number"
                min={1}
                max={31}
                value={bDay}
                onChange={(e) => setBDay(e.target.value)}
                title={lang === 'id' ? 'Tanggal jatuh tempo (1-31)' : 'Due day (1-31)'}
                className="input-field sm:col-span-2 px-2.5 py-2 text-sm font-mono-num"
              />
              <select
                value={bRecur}
                onChange={(e) => setBRecur(e.target.value as ReminderRecurrence)}
                className="input-field sm:col-span-2 px-2 py-2 text-xs"
              >
                <option value="monthly">{lang === 'id' ? 'Bulanan' : 'Monthly'}</option>
                <option value="weekly">{lang === 'id' ? 'Mingguan' : 'Weekly'}</option>
                <option value="once">{lang === 'id' ? 'Sekali' : 'Once'}</option>
              </select>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="btn-primary px-3.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer">
                <Plus className="h-3.5 w-3.5" />
                {lang === 'id' ? 'Tambah Tagihan' : 'Add Bill'}
              </button>
            </div>
          </form>

          <section className="surface-panel divide-y divide-[var(--border-hairline)] overflow-hidden">
            {reminders.length === 0 ? (
              <KawaiiCatEmptyState
                title={lang === 'id' ? 'Belum ada pengingat tagihan~' : 'No bill reminders yet~'}
                subtitle={
                  lang === 'id'
                    ? 'Tambahkan tagihan rutinmu agar Meo bisa mengingatkan H-3!'
                    : 'Add recurring bills so Meo can meow a reminder 3 days early!'
                }
              />
            ) : (
              reminders.map((r) => {
                const statusColor =
                  r.status === 'paid'
                    ? 'var(--accent-emerald)'
                    : r.urgency === 'overdue' || r.urgency === 'due-today'
                      ? 'var(--accent-red)'
                      : r.urgency === 'due-soon'
                        ? 'var(--accent-amber)'
                        : 'var(--text-secondary)';
                return (
                  <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold flex items-center gap-2">
                        <span>{r.name}</span>
                        <span className="text-xs font-mono-num" style={{ color: 'var(--text-muted)' }}>
                          #{r.id}
                        </span>
                      </div>
                      <div className="text-xs mt-0.5 flex items-center gap-2" style={{ color: 'var(--text-muted)' }}>
                        <CalendarClock className="h-3.5 w-3.5" style={{ color: statusColor }} />
                        <span style={{ color: statusColor }} className="font-medium font-mono-num">
                          {r.status === 'paid'
                            ? dict.common.paid
                            : r.daysUntilDue < 0
                              ? `${lang === 'id' ? 'Terlambat' : 'Overdue'} ${Math.abs(r.daysUntilDue)}h`
                              : r.daysUntilDue === 0
                                ? lang === 'id'
                                  ? 'Jatuh tempo hari ini'
                                  : 'Due today'
                                : `H-${r.daysUntilDue}`}
                        </span>
                        <span>· {r.nextDueDate}</span>
                        <span>· {r.recurrence}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="text-sm font-semibold font-mono-num">{mask(r.amount)}</span>
                      {r.status === 'pending' ? (
                        <button
                          type="button"
                          onClick={() => void handleMarkPaid(r.id)}
                          className="btn-primary px-2.5 py-1 text-xs inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {dict.common.markPaid}
                        </button>
                      ) : (
                        <span
                          className="text-xs px-2 py-1 rounded-full font-bold"
                          style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
                        >
                          {dict.common.paid}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeleteBill(r.id)}
                        className="p-1.5 rounded-xl hover:bg-[var(--accent-red-soft)] cursor-pointer"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </section>
        </div>
      )}

      {/* TAB 3: KASBON / UTANG & PIUTANG (SPLIT BILL) */}
      {subTab === 'debts' && (
        <div className="space-y-5 max-w-3xl">
          <form onSubmit={handleAddDebt} className="surface-panel p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Handshake className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} />
              <h2 className="text-sm font-bold">
                {lang === 'id' ? 'Catat Utang / Piutang / Split Bill' : 'Record Debt / Split Bill'}
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                value={dPerson}
                onChange={(e) => setDPerson(e.target.value)}
                placeholder={lang === 'id' ? 'Nama teman (mis. Andi)' : 'Person name'}
                className="input-field sm:col-span-3 px-3 py-2 text-sm"
                required
              />
              <select
                value={dDir}
                onChange={(e) => setDDir(e.target.value as DebtDirection)}
                className="input-field sm:col-span-4 px-3 py-2 text-sm"
              >
                <option value="owed_to_me">{lang === 'id' ? 'Dia berutang ke saya (Piutang)' : 'Owes me'}</option>
                <option value="i_owe">{lang === 'id' ? 'Saya berutang ke dia (Utang)' : 'I owe them'}</option>
              </select>
              <input
                type="text"
                inputMode="numeric"
                value={dAmount}
                onChange={(e) => setDAmount(e.target.value)}
                placeholder="50000"
                className="input-field sm:col-span-2 px-3 py-2 text-sm font-mono-num"
                required
              />
              <input
                type="text"
                value={dNote}
                onChange={(e) => setDNote(e.target.value)}
                placeholder={lang === 'id' ? 'Catatan (mis. Patungan kopi)' : 'Note'}
                className="input-field sm:col-span-3 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                <span>{lang === 'id' ? 'Dompet saat pelunasan:' : 'Settle into wallet:'}</span>
                <select
                  value={settleWalletId}
                  onChange={(e) => setSettleWalletId(Number(e.target.value))}
                  className="input-field px-2.5 py-1 text-xs"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" className="btn-primary px-4 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer">
                <Plus className="h-3.5 w-3.5" />
                {lang === 'id' ? 'Catat Kasbon' : 'Add Record'}
              </button>
            </div>
          </form>

          <section className="surface-panel divide-y divide-[var(--border-hairline)] overflow-hidden">
            {debts.length === 0 ? (
              <KawaiiCatEmptyState
                title={lang === 'id' ? 'Tidak ada kasbon aktif~' : 'No debts or split bills~'}
                subtitle={
                  lang === 'id'
                    ? 'Catat patungan nongkrong atau pinjaman di atas, lalu klik Lunas saat sudah dibayar!'
                    : 'Track split bills or IOUs above, and tap Settle once paid back!'
                }
              />
            ) : (
              debts.map((d) => (
                <div key={d.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold flex items-center gap-2">
                      <span className={d.status === 'settled' ? 'line-through opacity-55' : ''}>{d.personName}</span>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-extrabold"
                        style={{
                          backgroundColor: d.direction === 'owed_to_me' ? 'var(--accent-emerald-soft)' : 'var(--accent-red-soft)',
                          color: d.direction === 'owed_to_me' ? 'var(--accent-emerald)' : 'var(--accent-red)',
                        }}
                      >
                        {d.direction === 'owed_to_me'
                          ? lang === 'id'
                            ? 'Piutang'
                            : 'Owes me'
                          : lang === 'id'
                            ? 'Utang'
                            : 'I owe'}
                      </span>
                    </div>
                    <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {formatShortDate(d.createdAt, lang)}
                      {d.note ? ` · ${d.note}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-extrabold font-mono-num">{mask(d.amount)}</span>
                    {d.status === 'open' ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.settleDebt(d.id, settleWalletId);
                          onChanged(lang === 'id' ? `Kasbon ${d.personName} lunas & tercatat ke dompet!` : 'Debt settled!');
                        }}
                        className="btn-primary px-3 py-1 text-xs inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {lang === 'id' ? 'Lunas' : 'Settle'}
                      </button>
                    ) : (
                      <span
                        className="rounded-full px-2.5 py-0.5 text-xs font-bold"
                        style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
                      >
                        {lang === 'id' ? 'Lunas' : 'Settled'}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteDebt(d.id);
                        onChanged(lang === 'id' ? 'Catatan kasbon dihapus.' : 'Debt deleted.');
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

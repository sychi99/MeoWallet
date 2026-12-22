import {
  CalendarClock,
  Car,
  CheckCircle2,
  Download,
  Gamepad2,
  Heart,
  Receipt,
  ShoppingBag,
  Sparkles,
  Trash2,
  Utensils,
  Wallet as WalletIcon,
} from 'lucide-react';
import { formatMoney } from '../../shared/format';
import { t } from '../../shared/i18n';
import type { DashboardBootstrap, Transaction } from '../../shared/types';
import { CashflowChart } from './CashflowChart';
import {
  type CatMood,
  getPastelRowStyle,
  KawaiiCatEmptyState,
  KawaiiMoodCat,
  KawaiiPawIcon,
  KawaiiSleepingCat,
  PastelDonutChart,
} from './KawaiiArt';

interface Props {
  data: DashboardBootstrap;
  isDark: boolean;
  privacyMode?: boolean;
  onDeleteTx: (id: number) => void;
  onMarkBillPaid: (id: number) => void;
  onNavigate: (tab: 'transactions' | 'budgets' | 'wallets') => void;
  onExportCsv: () => void;
}

function getCategoryIcon(name: string) {
  const n = name.toLowerCase();
  if (/makan|minum|kopi|food/.test(n)) return Utensils;
  if (/transport|ojol|bensin|car/.test(n)) return Car;
  if (/tagihan|listrik|kos|bill|util/.test(n)) return Receipt;
  if (/hiburan|game|nonton|entertain/.test(n)) return Gamepad2;
  if (/belanja|shop/.test(n)) return ShoppingBag;
  if (/kesehatan|health/.test(n)) return Heart;
  return Sparkles;
}

function groupByDate(txs: Transaction[]) {
  const map = new Map<string, { dateKey: string; income: number; expense: number; items: Transaction[] }>();
  for (const tx of txs) {
    const key = tx.occurredAt.slice(0, 10);
    const bucket = map.get(key) ?? { dateKey: key, income: 0, expense: 0, items: [] };
    if (tx.type === 'income') bucket.income += tx.amount;
    else bucket.expense += tx.amount;
    bucket.items.push(tx);
    map.set(key, bucket);
  }
  return Array.from(map.values());
}

export function OverviewView({ data, isDark, privacyMode = false, onDeleteTx, onMarkBillPaid, onNavigate, onExportCsv }: Props) {
  const { summary, wallets, budgets, reminders, recentTransactions, space, user, goals = [], dailyStreak = 0 } = data;
  const lang = user.language;
  const dict = t(lang);
  const totalBalance = wallets.reduce((sum, w) => sum + w.balance, 0);
  const mask = (val: number) => (privacyMode ? 'Rp ••••••' : formatMoney(val, space.currency, lang));
  const pendingBills = reminders.filter((r) => r.status === 'pending');
  const groupedDays = groupByDate(recentTransactions.slice(0, 12));
  const hasExceededBudget = budgets.some((b) => b.status === 'exceeded');
  const catMood: CatMood =
    summary.netCashflow < 0 || hasExceededBudget
      ? 'worried'
      : summary.netCashflow > 0
        ? 'happy'
        : 'cozy';
  const topCat = summary.topCategories[0];
  const deltaPct = summary.expenseDeltaPercent;

  return (
    <div className="space-y-6 pt-3">
      {/* Kawaii Cat Hero Balance Card */}
      <div className="relative">
        {/* Cute sleeping cat resting on the top-right edge */}
        <div className="pointer-events-none absolute -top-9 right-5 sm:right-8 z-10">
          <KawaiiSleepingCat className="h-14 w-24 sm:h-16 sm:w-28 drop-shadow-sm" />
        </div>

        <section className="glass-hero relative overflow-hidden">
          <div className="px-5 py-6 sm:px-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="surface-subtle inline-flex items-center gap-2 !rounded-full px-3.5 py-1.5 text-xs font-extrabold">
                <span style={{ color: 'var(--accent-primary)' }}>
                  <KawaiiPawIcon className="h-3.5 w-3.5" />
                </span>
                <span>{space.name}</span>
                <span style={{ color: 'var(--text-muted)' }}>·</span>
                <span className="font-mono-num font-extrabold" style={{ color: 'var(--accent-emerald)' }}>
                  {mask(totalBalance)}
                </span>
              </div>

              <button
                type="button"
                onClick={onExportCsv}
                className="btn-secondary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" style={{ color: 'var(--accent-primary)' }} />
                <span>{dict.common.exportCsv}</span>
              </button>
            </div>

            {/* Interactive Meo Companion */}
            <KawaiiMoodCat mood={catMood} lang={lang} streak={dailyStreak} />

            {/* Monthly Meo Insight Banner */}
            {(deltaPct !== null || topCat) && (
              <div
                className="rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold"
                style={{
                  background: 'var(--bg-surface-solid)',
                  border: '1.5px dashed var(--border-strong)',
                  color: 'var(--text-secondary)',
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="h-4 w-4 shrink-0" style={{ color: 'var(--accent-aqua)' }} />
                  <span>
                    {deltaPct !== null
                      ? deltaPct <= 0
                        ? lang === 'id'
                          ? `Pengeluaran turun ${Math.abs(deltaPct)}% dibanding periode sebelumnya!`
                          : `Spending is down ${Math.abs(deltaPct)}% vs previous period!`
                        : lang === 'id'
                          ? `Pengeluaran naik ${deltaPct}% dibanding periode sebelumnya.`
                          : `Spending is up ${deltaPct}% vs previous period.`
                      : lang === 'id'
                        ? `Kategori terbesar saat ini: ${topCat?.categoryName} (${topCat?.sharePercent}%).`
                        : `Top category right now: ${topCat?.categoryName} (${topCat?.sharePercent}%).`}
                  </span>
                </div>
                {topCat && deltaPct !== null && (
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-extrabold"
                    style={{ background: 'var(--accent-red-soft)', color: 'var(--accent-primary)' }}
                  >
                    Top: {topCat.categoryName} ({topCat.sharePercent}%)
                  </span>
                )}
              </div>
            )}

            {/* Plump Pastel Stat Tiles */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div
                className="rounded-2xl p-4 min-w-0"
                style={{
                  background: 'var(--bg-surface-solid)',
                  border: '2px solid var(--border-hairline)',
                }}
              >
                <div className="text-xs font-extrabold flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: 'var(--accent-red)' }}
                  />
                  <span>{dict.common.expense}</span>
                </div>
                <div className="text-lg xl:text-2xl font-extrabold font-mono-num tracking-tight mt-1.5 truncate" style={{ color: 'var(--accent-red)' }}>
                  {mask(summary.totalExpense)}
                </div>
                <div className="text-[11px] font-bold mt-1 truncate" style={{ color: 'var(--text-muted)' }}>
                  {summary.periodLabel} · {summary.transactionCount} {lang === 'id' ? 'catatan' : 'items'}
                </div>
              </div>

              <div
                className="rounded-2xl p-4 min-w-0"
                style={{
                  background: 'var(--bg-surface-solid)',
                  border: '2px solid var(--border-hairline)',
                }}
              >
                <div className="text-xs font-extrabold flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: 'var(--accent-emerald)' }}
                  />
                  <span>{dict.common.income}</span>
                </div>
                <div className="text-lg xl:text-2xl font-extrabold font-mono-num tracking-tight mt-1.5 truncate" style={{ color: 'var(--accent-emerald)' }}>
                  {mask(summary.totalIncome)}
                </div>
                <div
                  className="text-[11px] font-extrabold mt-1 truncate"
                  style={{ color: summary.netCashflow >= 0 ? 'var(--accent-emerald)' : 'var(--accent-red)' }}
                >
                  {summary.netCashflow >= 0 ? 'Surplus ' : 'Defisit '}
                  {mask(summary.netCashflow)}
                </div>
              </div>

              <div
                className="rounded-2xl p-4 min-w-0 flex flex-col justify-between gap-2"
                style={{
                  background: 'var(--bg-surface-solid)',
                  border: '2px solid var(--border-hairline)',
                }}
              >
                <div className="text-xs font-extrabold flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                  <WalletIcon className="h-3.5 w-3.5" style={{ color: 'var(--accent-aqua)' }} />
                  <span>{lang === 'id' ? 'Dompet Aktif' : 'Active Wallets'}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {wallets.slice(0, 3).map((w) => (
                    <span
                      key={w.id}
                      className="surface-subtle !rounded-full px-2.5 py-0.5 text-[11px] font-bold font-mono-num"
                    >
                      {w.name}: {mask(w.balance)}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Compact Celengan Meo Progress Strip if user has goals */}
            {goals.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {goals.slice(0, 3).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onNavigate('budgets')}
                    className="surface-subtle !rounded-full px-3 py-1 text-[11px] font-extrabold inline-flex items-center gap-2 cursor-pointer hover:bg-[var(--bg-hover)]"
                  >
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: g.color }} />
                    <span>{g.name}</span>
                    <span className="font-mono-num" style={{ color: 'var(--accent-primary)' }}>
                      {g.percentComplete}%
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Main Content Grid: Date-Grouped Pastel Pills + Pastel Donut & Budgets */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left Column: Pastel Donut Chart + Category Progress Bars + Daily Cashflow */}
        <div className="xl:col-span-6 space-y-5">
          <section className="surface-panel p-5 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold tracking-tight flex items-center gap-1.5">
                <span>{lang === 'id' ? 'Pengeluaran per Kategori' : 'Expenses Breakdown'}</span>
                <span style={{ color: 'var(--accent-red)' }}>▾</span>
              </h2>
              <span
                className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
              >
                {summary.periodLabel}
              </span>
            </div>

            <PastelDonutChart
              items={summary.topCategories}
              total={summary.totalExpense}
              currency={space.currency}
              lang={lang}
            />

            {/* Category Progress Rows (Reference Left Screen Style) */}
            {summary.topCategories.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-[var(--border-hairline)]">
                {summary.topCategories.slice(0, 5).map((cat, idx) => {
                  const Icon = getCategoryIcon(cat.categoryName);
                  const pastel = getPastelRowStyle(idx, isDark);
                  return (
                    <div key={cat.categoryId} className="flex items-center gap-3">
                      <div
                        className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0"
                        style={{ backgroundColor: pastel.bg }}
                      >
                        <Icon className="h-4 w-4" style={{ color: 'var(--text-primary)' }} />
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-extrabold truncate">{cat.categoryName}</span>
                          <span className="font-mono-num font-extrabold">
                            {formatMoney(cat.total, space.currency, lang)}{' '}
                            <span className="font-bold" style={{ color: 'var(--text-muted)' }}>
                              ({cat.sharePercent}%)
                            </span>
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-subtle)' }}>
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${Math.max(4, cat.sharePercent)}%`,
                              backgroundColor: pastel.accent,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Daily Cashflow Bar Chart */}
          <section className="surface-panel p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-extrabold tracking-tight">
                {lang === 'id' ? 'Grafik Arus Kas Harian' : 'Daily Cashflow'}
              </h2>
              <span className="text-xs font-mono-num font-bold" style={{ color: 'var(--text-muted)' }}>
                {summary.startDate}
              </span>
            </div>
            <CashflowChart series={summary.dailySeries} currency={space.currency} lang={lang} />
          </section>
        </div>

        {/* Right Column: Date-Grouped Pastel Transaction Pills (Reference Right Screen!) + Budgets & Bills */}
        <div className="xl:col-span-6 space-y-5">
          <section className="surface-panel p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold tracking-tight">
                {lang === 'id' ? 'Catatan Transaksi' : 'Recent Records'}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('transactions')}
                className="text-xs font-extrabold hover:underline cursor-pointer"
                style={{ color: 'var(--accent-red)' }}
              >
                {lang === 'id' ? 'Lihat semua' : 'See all'} ({summary.transactionCount})
              </button>
            </div>

            {groupedDays.length === 0 ? (
              <KawaiiCatEmptyState
                title={lang === 'id' ? 'Belum ada catatan nih~' : 'No records yet~'}
                subtitle={
                  lang === 'id'
                    ? 'Ketik "makan siang 25rb gopay" di kotak catat cepat di atas!'
                    : 'Type "lunch 25k gopay" in the quick entry bar above!'
                }
              />
            ) : (
              <div className="space-y-4">
                {groupedDays.map((group) => {
                  const dt = new Date(`${group.dateKey}T00:00:00`);
                  const dayNum = new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
                    day: '2-digit',
                    month: 'short',
                  }).format(dt);
                  const weekday = new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
                    weekday: 'short',
                  }).format(dt);

                  return (
                    <div key={group.dateKey} className="space-y-2">
                      {/* Luminous Glass Date Pill Header */}
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="rounded-full px-3 py-0.5 font-extrabold text-[11px] text-white"
                            style={{
                              background: 'linear-gradient(135deg, var(--accent-primary) 0%, var(--accent-primary-end) 100%)',
                            }}
                          >
                            {dayNum}
                          </span>
                          <span
                            className="rounded-full px-2.5 py-0.5 font-semibold text-[11px]"
                            style={{ background: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
                          >
                            {weekday}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-mono-num text-[11px] font-extrabold">
                          {group.income > 0 && (
                            <span style={{ color: 'var(--accent-emerald)' }}>
                              +{formatMoney(group.income, space.currency, lang)}
                            </span>
                          )}
                          {group.expense > 0 && (
                            <span style={{ color: 'var(--accent-red)' }}>
                              -{formatMoney(group.expense, space.currency, lang)}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Pastel Pill Transaction Cards */}
                      <div className="space-y-2">
                        {group.items.map((tx) => {
                          const Icon = getCategoryIcon(tx.categoryName);
                          const pastel = getPastelRowStyle(tx.categoryId, isDark);
                          const timeStr = new Date(tx.occurredAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          });

                          return (
                            <div
                              key={tx.id}
                              className="rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.99]"
                              style={{
                                background: pastel.bg,
                                border: '1.5px solid var(--border-hairline)',
                              }}
                            >
                              <div className="flex items-center gap-3 flex-1 min-w-0">
                                <div
                                  className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0"
                                  style={{ background: pastel.badge }}
                                >
                                  <Icon className="h-4 w-4" style={{ color: pastel.accent }} />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-sm font-extrabold truncate">{tx.note}</div>
                                  <div className="text-[11px] font-bold truncate" style={{ color: 'var(--text-secondary)' }}>
                                    {timeStr} · {tx.categoryName} · {tx.walletName}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className="text-sm font-black font-mono-num"
                                  style={{
                                    color: tx.type === 'income' ? 'var(--accent-emerald)' : 'var(--accent-red)',
                                  }}
                                >
                                  {tx.type === 'income' ? '+' : '-'}
                                  {formatMoney(tx.amount, space.currency, lang)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onDeleteTx(tx.id)}
                                  title={dict.common.delete}
                                  className="p-1.5 rounded-xl hover:bg-black/5 cursor-pointer"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Compact Budget Watch + Upcoming Bills */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <section className="surface-panel p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold">{lang === 'id' ? 'Pantauan Anggaran' : 'Budgets'}</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('budgets')}
                  className="text-xs font-extrabold cursor-pointer"
                  style={{ color: 'var(--accent-red)' }}
                >
                  {lang === 'id' ? 'Atur' : 'Edit'}
                </button>
              </div>
              {budgets.length === 0 ? (
                <p className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  {dict.common.noData}
                </p>
              ) : (
                <div className="space-y-3">
                  {budgets.slice(0, 4).map((b) => {
                    const barColor =
                      b.status === 'exceeded'
                        ? 'var(--accent-red)'
                        : b.status === 'warning'
                          ? 'var(--accent-amber)'
                          : 'var(--accent-emerald)';
                    return (
                      <div key={b.id} className="space-y-1">
                        <div className="flex justify-between text-xs font-bold">
                          <span className="truncate">{b.categoryName ?? 'Total Bulanan'}</span>
                          <span className="font-mono-num" style={{ color: barColor }}>
                            {b.percentUsed}%
                          </span>
                        </div>
                        <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${Math.min(100, b.percentUsed)}%`, backgroundColor: barColor }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="surface-panel p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold">{lang === 'id' ? 'Tagihan Dekat' : 'Upcoming Bills'}</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('wallets')}
                  className="text-xs font-extrabold cursor-pointer"
                  style={{ color: 'var(--accent-red)' }}
                >
                  {lang === 'id' ? 'Kelola' : 'Manage'}
                </button>
              </div>
              {pendingBills.length === 0 ? (
                <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: 'var(--accent-emerald)' }}>
                  <CheckCircle2 className="h-4 w-4" />
                  {lang === 'id' ? 'Semua tagihan lunas!' : 'All bills paid!'}
                </div>
              ) : (
                <div className="space-y-2">
                  {pendingBills.slice(0, 3).map((bill) => (
                    <div
                      key={bill.id}
                      className="surface-subtle px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold truncate">{bill.name}</div>
                        <div className="text-[11px] font-bold flex items-center gap-1" style={{ color: 'var(--accent-red)' }}>
                          <CalendarClock className="h-3 w-3" />
                          <span>{bill.daysUntilDue <= 0 ? 'Hari ini' : `H-${bill.daysUntilDue}`}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onMarkBillPaid(bill.id)}
                        className="btn-primary px-2.5 py-1 text-[11px] cursor-pointer shrink-0"
                      >
                        Lunas
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

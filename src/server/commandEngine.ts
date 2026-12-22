import { currentYearMonth, formatMoney } from '../shared/format.js';
import { t } from '../shared/i18n.js';
import type { CommandResult, Currency, Language, PeriodKey, WalletType } from '../shared/types.js';
import type { FinanceService } from './financeService.js';
import { parseAmountToken, parseFreeTextTransaction } from './parser.js';
import { containsDiscordToken } from './security.js';

function resolvePeriod(arg?: string): PeriodKey {
  const s = (arg || 'bulan-ini').toLowerCase().trim();
  if (['hari-ini', 'hari', 'today', 'day'].includes(s)) return 'today';
  if (['minggu-ini', 'minggu', 'week', 'this-week'].includes(s)) return 'week';
  if (['semua', 'all', 'all-time'].includes(s)) return 'all';
  return 'month';
}

export class CommandEngine {
  constructor(private readonly finance: FinanceService) {}

  execute(rawInput: string, options: { autoCommitFreeText?: boolean } = {}): CommandResult {
    const input = rawInput.trim();
    const user = this.finance.getUser();
    const space = this.finance.getSpace();
    const lang = user.language;
    const dict = t(lang);

    if (!input) {
      return { ok: false, text: dict.bot.invalidAmount, ephemeral: true };
    }

    // Security Guard (Section 7.1): never store or echo pasted Discord tokens
    if (containsDiscordToken(input)) {
      this.finance.createNotification(
        'security',
        lang === 'id' ? 'Deteksi Token Discord di Chat' : 'Discord Token Detected in Chat',
        dict.bot.tokenLeakWarning,
      );
      return {
        ok: false,
        text: dict.bot.tokenLeakWarning,
        ephemeral: true,
        embed: {
          title: lang === 'id' ? 'Peringatan Keamanan Token' : 'Token Security Warning',
          description: dict.bot.tokenLeakWarning,
          color: 'red',
          footer: 'DuitBot Security Guard • Token tidak disimpan',
        },
      };
    }

    // Normalize leading slash or exclamation mark
    const isCommand = input.startsWith('!') || input.startsWith('/');
    if (!isCommand) {
      return this.handleFreeText(input, Boolean(options.autoCommitFreeText));
    }

    const body = input.slice(1).trim();
    const parts = body.split(/\s+/);
    const cmd = (parts[0] || '').toLowerCase();
    const args = parts.slice(1);

    switch (cmd) {
      case 'setup':
        return this.handleSetup(args);
      case 'catat':
      case 'record':
      case 'add':
        return this.handleCatat(args);
      case 'ringkasan':
      case 'laporan':
      case 'summary':
        return this.handleRingkasan(args);
      case 'anggaran':
      case 'budget':
        return this.handleAnggaran(args);
      case 'dompet':
      case 'wallet':
        return this.handleDompet(args);
      case 'tagihan':
      case 'bill':
        return this.handleTagihan(args);
      case 'ekspor':
      case 'export':
        return this.handleEkspor(args);
      case 'bahasa':
      case 'lang':
      case 'language':
        return this.handleBahasa(args);
      case 'batal':
      case 'undo':
        return this.handleBatal();
      case 'hapus-data':
      case 'delete-data':
        return this.handleHapusData(args);
      case 'bantuan':
      case 'help':
        return this.handleBantuan();
      default:
        return {
          ok: false,
          ephemeral: true,
          text:
            lang === 'id'
              ? `Perintah \`!${cmd}\` tidak dikenal. Ketik \`!bantuan\` untuk melihat daftar perintah.`
              : `Unknown command \`!${cmd}\`. Type \`!bantuan\` to see all commands.`,
        };
    }
  }

  private handleFreeText(input: string, autoCommit: boolean): CommandResult {
    const user = this.finance.getUser();
    const space = this.finance.getSpace();
    const lang = user.language;
    const dict = t(lang);
    const draft = parseFreeTextTransaction(input, this.finance.listCategories(), this.finance.listWallets());

    if (!draft) {
      return {
        ok: false,
        ephemeral: true,
        text: dict.bot.invalidAmount,
      };
    }

    if (autoCommit) {
      return this.commitTransaction(draft.type, draft.amount, draft.categoryId, draft.walletId, draft.note);
    }

    const sign = draft.type === 'income' ? '+' : '-';
    return {
      ok: true,
      ephemeral: true,
      draft,
      text:
        lang === 'id'
          ? `Terdeteksi ${draft.type === 'income' ? 'pemasukan' : 'pengeluaran'} ${formatMoney(draft.amount, space.currency)} (${draft.categoryName} • ${draft.walletName}) — "${draft.note}". Tekan Simpan untuk mencatat.`
          : `Detected ${draft.type} ${formatMoney(draft.amount, space.currency)} (${draft.categoryName} • ${draft.walletName}) — "${draft.note}". Click Save to record.`,
      embed: {
        title: dict.bot.draftTitle,
        description: `${sign}**${formatMoney(draft.amount, space.currency)}** — ${draft.note}`,
        color: 'indigo',
        fields: [
          { name: lang === 'id' ? 'Kategori' : 'Category', value: draft.categoryName, inline: true },
          { name: lang === 'id' ? 'Dompet' : 'Wallet', value: draft.walletName, inline: true },
          {
            name: lang === 'id' ? 'Jenis' : 'Type',
            value: draft.type === 'income' ? dict.common.income : dict.common.expense,
            inline: true,
          },
        ],
        footer: lang === 'id' ? 'FR-11 Parsing Pesan Bebas • Konfirmasi sebelum disimpan' : 'FR-11 Free-text Parser • Confirm before saving',
      },
      buttons: [
        {
          id: 'confirm_draft',
          label: dict.common.save,
          style: 'success',
          command: `!catat ${draft.type === 'income' ? '+' : ''}${draft.amount} ${draft.note} ${draft.walletName}`,
        },
        {
          id: 'cancel_draft',
          label: dict.common.cancel,
          style: 'secondary',
          command: '!bantuan',
        },
      ],
    };
  }

  private handleCatat(args: string[]): CommandResult {
    const lang = this.finance.getUser().language;
    const dict = t(lang);
    if (args.length === 0) {
      return { ok: false, ephemeral: true, text: dict.bot.invalidAmount };
    }

    const joined = args.join(' ');
    const draft = parseFreeTextTransaction(joined, this.finance.listCategories(), this.finance.listWallets());
    if (!draft) {
      return { ok: false, ephemeral: true, text: dict.bot.invalidAmount };
    }

    return this.commitTransaction(draft.type, draft.amount, draft.categoryId, draft.walletId, draft.note);
  }

  private commitTransaction(
    type: 'expense' | 'income',
    amount: number,
    categoryId: number,
    walletId: number,
    note: string,
  ): CommandResult {
    const lang = this.finance.getUser().language;
    const space = this.finance.getSpace();
    const dict = t(lang);
    const { transaction, alerts } = this.finance.createTransaction({
      type,
      amount,
      categoryId,
      walletId,
      note,
    });

    // Check remaining budget for this category if expense
    const budgets = this.finance.listBudgets(currentYearMonth());
    const catBudget = budgets.find((b) => b.categoryId === categoryId);
    const budgetText = catBudget
      ? `${formatMoney(catBudget.remainingAmount, space.currency)} (${catBudget.percentUsed}% ${lang === 'id' ? 'terpakai' : 'used'})`
      : lang === 'id'
        ? 'Belum diatur'
        : 'Not set';

    const wallet = this.finance.listWallets().find((w) => w.id === walletId);
    const sign = type === 'income' ? '+' : '-';
    const alertLine = alerts.length > 0 ? `\n\n⚠️ ${alerts.map((a) => a.body).join('\n')}` : '';

    return {
      ok: true,
      ephemeral: true,
      alerts,
      text: `${dict.bot.recordedTitle} (#${transaction.id}): ${sign}${formatMoney(transaction.amount, space.currency)} • ${transaction.categoryName} • ${transaction.note}${alertLine}`,
      embed: {
        title: `${dict.bot.recordedTitle} #${transaction.id}`,
        description: `**${sign}${formatMoney(transaction.amount, space.currency)}** — ${transaction.note}${alertLine}`,
        color: alerts.some((a) => a.kind === 'budget_100')
          ? 'red'
          : alerts.some((a) => a.kind === 'budget_80')
            ? 'amber'
            : 'emerald',
        fields: [
          { name: lang === 'id' ? 'Kategori' : 'Category', value: transaction.categoryName, inline: true },
          {
            name: lang === 'id' ? 'Dompet' : 'Wallet',
            value: `${transaction.walletName} (${formatMoney(wallet?.balance ?? 0, space.currency)})`,
            inline: true,
          },
          { name: lang === 'id' ? 'Sisa Anggaran' : 'Remaining Budget', value: budgetText, inline: true },
        ],
        footer:
          lang === 'id'
            ? 'Ketik !batal dalam 60 detik untuk membatalkan'
            : 'Type !batal within 60 seconds to undo',
        timestamp: transaction.occurredAt,
      },
      buttons: [
        {
          id: `undo_${transaction.id}`,
          label: `${dict.common.cancel} (60d)`,
          style: 'danger',
          command: '!batal',
        },
        {
          id: 'view_summary',
          label: lang === 'id' ? 'Lihat Ringkasan' : 'View Summary',
          style: 'secondary',
          command: '!ringkasan bulan-ini',
        },
      ],
    };
  }

  private handleSetup(args: string[]): CommandResult {
    const lang = this.finance.getUser().language;
    const dict = t(lang);
    const channel = args[0] || '#keuangan';
    const rawCurrency = (args[1] || 'IDR').toUpperCase();
    const currency: Currency = ['IDR', 'USD', 'SGD'].includes(rawCurrency) ? (rawCurrency as Currency) : 'IDR';
    const timezone = args[2] || 'Asia/Jakarta';
    const nextLang: Language = args[3]?.toLowerCase() === 'en' ? 'en' : 'id';

    const { user, space } = this.finance.updateSettings({
      discordChannelId: channel,
      currency,
      timezone,
      language: nextLang,
    });

    return {
      ok: true,
      ephemeral: true,
      text: dict.bot.setupSaved,
      embed: {
        title: nextLang === 'id' ? 'Konfigurasi MeoWallet Disimpan' : 'MeoWallet Configuration Saved',
        color: 'emerald',
        fields: [
          { name: 'Channel', value: space.discordChannelId || '#keuangan', inline: true },
          { name: nextLang === 'id' ? 'Mata Uang' : 'Currency', value: space.currency, inline: true },
          { name: nextLang === 'id' ? 'Zona Waktu' : 'Timezone', value: user.timezone, inline: true },
          { name: nextLang === 'id' ? 'Bahasa' : 'Language', value: user.language.toUpperCase(), inline: true },
        ],
      },
    };
  }

  private handleRingkasan(args: string[]): CommandResult {
    const lang = this.finance.getUser().language;
    const space = this.finance.getSpace();
    const dict = t(lang);
    const period = resolvePeriod(args[0]);
    const report = this.finance.getSummary(period);

    const topLines =
      report.topCategories.slice(0, 3).map((c, idx) => `${idx + 1}. **${c.categoryName}** — ${formatMoney(c.total, space.currency)} (${c.sharePercent}%)`)
        .join('\n') || (lang === 'id' ? 'Belum ada pengeluaran pada periode ini.' : 'No expenses in this period.');

    const deltaText =
      report.expenseDeltaPercent === null
        ? '-'
        : `${report.expenseDeltaPercent > 0 ? '+' : ''}${report.expenseDeltaPercent}% vs ${lang === 'id' ? 'periode lalu' : 'prev period'}`;

    return {
      ok: true,
      ephemeral: true,
      text: `${dict.bot.summaryTitle} (${report.periodLabel}): +${formatMoney(report.totalIncome, space.currency)} / -${formatMoney(report.totalExpense, space.currency)}`,
      embed: {
        title: `${dict.bot.summaryTitle} — ${report.periodLabel}`,
        description: `${report.startDate} → ${report.endDate} • ${report.transactionCount} ${lang === 'id' ? 'transaksi' : 'transactions'}`,
        color: report.netCashflow >= 0 ? 'emerald' : 'amber',
        fields: [
          { name: dict.common.income, value: formatMoney(report.totalIncome, space.currency), inline: true },
          { name: dict.common.expense, value: formatMoney(report.totalExpense, space.currency), inline: true },
          { name: dict.common.netCashflow, value: formatMoney(report.netCashflow, space.currency), inline: true },
          {
            name: lang === 'id' ? '3 Kategori Pengeluaran Teratas' : 'Top 3 Expense Categories',
            value: topLines,
            inline: false,
          },
          {
            name: lang === 'id' ? 'Perbandingan Pengeluaran' : 'Expense Comparison',
            value: deltaText,
            inline: true,
          },
        ],
      },
      buttons: [
        {
          id: 'export_csv',
          label: dict.common.exportCsv,
          style: 'primary',
          command: `!ekspor ${args[0] || 'bulan-ini'}`,
        },
        {
          id: 'view_budgets',
          label: lang === 'id' ? 'Cek Anggaran' : 'Check Budgets',
          style: 'secondary',
          command: '!anggaran',
        },
      ],
    };
  }

  private handleAnggaran(args: string[]): CommandResult {
    const lang = this.finance.getUser().language;
    const space = this.finance.getSpace();
    const dict = t(lang);

    if (args[0] && ['atur', 'set'].includes(args[0].toLowerCase())) {
      const targetName = args[1];
      const rawLimit = args[2];
      const limit = rawLimit ? parseAmountToken(rawLimit) : null;
      if (!targetName || !limit) {
        return {
          ok: false,
          ephemeral: true,
          text:
            lang === 'id'
              ? 'Format: `!anggaran atur <kategori|total> <batas>`, contoh: `!anggaran atur hiburan 500rb`'
              : 'Usage: `!anggaran atur <category|total> <limit>`, e.g. `!anggaran atur hiburan 500k`',
        };
      }

      let categoryId: number | null = null;
      if (!['total', 'semua', 'all'].includes(targetName.toLowerCase())) {
        const match = this.finance
          .listCategories()
          .find((c) => c.type === 'expense' && c.name.toLowerCase().includes(targetName.toLowerCase()));
        if (!match) {
          return {
            ok: false,
            ephemeral: true,
            text:
              lang === 'id'
                ? `Kategori "${targetName}" tidak ditemukan.`
                : `Category "${targetName}" not found.`,
          };
        }
        categoryId = match.id;
      }

      const { budget, alerts } = this.finance.upsertBudget({ categoryId, limitAmount: limit });
      return {
        ok: true,
        ephemeral: true,
        alerts,
        text: `${lang === 'id' ? 'Anggaran diperbarui' : 'Budget updated'}: ${budget.categoryName ?? 'Total'} = ${formatMoney(budget.limitAmount, space.currency)}`,
        embed: {
          title: lang === 'id' ? 'Anggaran Bulanan Diperbarui' : 'Monthly Budget Updated',
          description: `**${budget.categoryName ?? (lang === 'id' ? 'Total Bulanan' : 'Monthly Total')}** (${budget.period})`,
          color: budget.status === 'exceeded' ? 'red' : budget.status === 'warning' ? 'amber' : 'emerald',
          fields: [
            { name: lang === 'id' ? 'Batas' : 'Limit', value: formatMoney(budget.limitAmount, space.currency), inline: true },
            { name: lang === 'id' ? 'Terpakai' : 'Spent', value: `${formatMoney(budget.spentAmount, space.currency)} (${budget.percentUsed}%)`, inline: true },
            { name: lang === 'id' ? 'Sisa' : 'Remaining', value: formatMoney(budget.remainingAmount, space.currency), inline: true },
          ],
        },
      };
    }

    const budgets = this.finance.listBudgets(currentYearMonth());
    const fields = budgets.map((b) => {
      const badge = b.status === 'exceeded' ? '🔴' : b.status === 'warning' ? '🟡' : '🟢';
      return {
        name: `${badge} ${b.categoryName ?? (lang === 'id' ? 'Total Bulanan' : 'Monthly Total')}`,
        value: `${formatMoney(b.spentAmount, space.currency)} / ${formatMoney(b.limitAmount, space.currency)} (**${b.percentUsed}%**) • ${lang === 'id' ? 'Sisa' : 'Left'}: ${formatMoney(b.remainingAmount, space.currency)}`,
        inline: false,
      };
    });

    const worstColor = budgets.some((b) => b.status === 'exceeded')
      ? 'red'
      : budgets.some((b) => b.status === 'warning')
        ? 'amber'
        : 'emerald';

    return {
      ok: true,
      ephemeral: true,
      text: `${dict.bot.budgetTitle} (${currentYearMonth()})`,
      embed: {
        title: `${dict.bot.budgetTitle} — ${currentYearMonth()}`,
        description:
          budgets.length === 0
            ? lang === 'id'
              ? 'Belum ada anggaran. Gunakan `!anggaran atur hiburan 500000`.'
              : 'No budgets yet. Run `!anggaran atur hiburan 500000`.'
            : lang === 'id'
              ? '🟢 Aman (<80%) • 🟡 Peringatan (≥80%) • 🔴 Terlampaui (≥100%)'
              : '🟢 Safe (<80%) • 🟡 Warning (≥80%) • 🔴 Exceeded (≥100%)',
        color: worstColor,
        fields,
      },
    };
  }

  private handleDompet(args: string[]): CommandResult {
    const lang = this.finance.getUser().language;
    const space = this.finance.getSpace();
    const dict = t(lang);

    if (args[0] && ['tambah', 'add'].includes(args[0].toLowerCase())) {
      const name = args[1];
      if (!name) {
        return {
          ok: false,
          ephemeral: true,
          text: lang === 'id' ? 'Format: `!dompet tambah <Nama> [tunai|ewallet|bank] [saldo_awal]`' : 'Usage: `!dompet tambah <Name> [cash|ewallet|bank] [initial_balance]`',
        };
      }
      const rawType = (args[2] || 'ewallet').toLowerCase();
      const type: WalletType =
        rawType === 'bank' ? 'bank' : rawType === 'tunai' || rawType === 'cash' ? 'cash' : 'ewallet';
      const initial = args[3] ? parseAmountToken(args[3]) ?? 0 : 0;
      const created = this.finance.createWallet({ name, type, initialBalance: initial });
      return {
        ok: true,
        ephemeral: true,
        text: `${lang === 'id' ? 'Dompet ditambahkan' : 'Wallet created'}: ${created.name} (${formatMoney(created.balance, space.currency)})`,
        embed: {
          title: lang === 'id' ? 'Dompet Baru Ditambahkan' : 'New Wallet Added',
          color: 'emerald',
          fields: [
            { name: lang === 'id' ? 'Nama' : 'Name', value: created.name, inline: true },
            { name: lang === 'id' ? 'Jenis' : 'Type', value: created.type.toUpperCase(), inline: true },
            { name: lang === 'id' ? 'Saldo Awal' : 'Initial Balance', value: formatMoney(created.initialBalance, space.currency), inline: true },
          ],
        },
      };
    }

    const wallets = this.finance.listWallets();
    const total = wallets.reduce((acc, w) => acc + w.balance, 0);
    return {
      ok: true,
      ephemeral: true,
      text: `${dict.bot.walletTitle}: ${formatMoney(total, space.currency)}`,
      embed: {
        title: dict.bot.walletTitle,
        description: `${dict.common.totalBalance}: **${formatMoney(total, space.currency)}**`,
        color: 'indigo',
        fields: wallets.map((w) => ({
          name: `${w.name} (${w.type.toUpperCase()})`,
          value: `**${formatMoney(w.balance, space.currency)}** • +${formatMoney(w.totalIncome, space.currency)} / -${formatMoney(w.totalExpense, space.currency)}`,
          inline: false,
        })),
      },
    };
  }

  private handleTagihan(args: string[]): CommandResult {
    const lang = this.finance.getUser().language;
    const space = this.finance.getSpace();
    const dict = t(lang);

    if (args[0] && ['lunas', 'paid', 'pay'].includes(args[0].toLowerCase())) {
      const id = Number(args[1]);
      if (!Number.isFinite(id)) {
        return { ok: false, ephemeral: true, text: 'Format: `!tagihan lunas <id>`' };
      }
      const { reminder } = this.finance.markReminderPaid(id, true);
      return {
        ok: true,
        ephemeral: true,
        text: `${lang === 'id' ? 'Tagihan ditandai lunas' : 'Bill marked paid'}: ${reminder.name}`,
        embed: {
          title: lang === 'id' ? 'Tagihan Lunas' : 'Bill Settled',
          description: `**${reminder.name}** — ${lang === 'id' ? 'Jatuh tempo berikutnya' : 'Next due'}: ${reminder.nextDueDate}`,
          color: 'emerald',
        },
      };
    }

    if (args[0] && ['tambah', 'add'].includes(args[0].toLowerCase())) {
      const name = args[1];
      const dueDay = Number(args[2]);
      const amount = args[3] ? parseAmountToken(args[3]) ?? 0 : 0;
      if (!name || !Number.isFinite(dueDay) || dueDay < 1 || dueDay > 31) {
        return {
          ok: false,
          ephemeral: true,
          text:
            lang === 'id'
              ? 'Format: `!tagihan tambah <nama> <tanggal 1-31> [jumlah]`, contoh: `!tagihan tambah listrik 20 250rb`'
              : 'Usage: `!tagihan tambah <name> <day 1-31> [amount]`, e.g. `!tagihan tambah listrik 20 250k`',
        };
      }
      const created = this.finance.createReminder({ name, dueDay, amount, recurrence: 'monthly' });
      return {
        ok: true,
        ephemeral: true,
        text: `${lang === 'id' ? 'Pengingat tagihan dibuat' : 'Bill reminder created'}: ${created.name} (${created.nextDueDate})`,
        embed: {
          title: lang === 'id' ? 'Pengingat Tagihan Ditambahkan' : 'Bill Reminder Added',
          color: 'emerald',
          fields: [
            { name: lang === 'id' ? 'Tagihan' : 'Bill', value: created.name, inline: true },
            { name: lang === 'id' ? 'Jatuh Tempo' : 'Next Due', value: created.nextDueDate, inline: true },
            { name: lang === 'id' ? 'Nominal' : 'Amount', value: formatMoney(created.amount, space.currency), inline: true },
          ],
        },
      };
    }

    const reminders = this.finance.listReminders();
    const pendingFirst = reminders.find((r) => r.status === 'pending');
    return {
      ok: true,
      ephemeral: true,
      text: `${dict.bot.billTitle} (${reminders.length})`,
      embed: {
        title: dict.bot.billTitle,
        color: reminders.some((r) => r.urgency === 'overdue' || r.urgency === 'due-today')
          ? 'red'
          : reminders.some((r) => r.urgency === 'due-soon')
            ? 'amber'
            : 'indigo',
        fields:
          reminders.length > 0
            ? reminders.map((r) => ({
                name: `#${r.id} ${r.name} — ${r.status === 'paid' ? dict.common.paid : r.nextDueDate}`,
                value: `${formatMoney(r.amount, space.currency)} • ${r.recurrence}`,
                inline: false,
              }))
            : [{ name: '-', value: dict.common.noData }],
      },
      buttons: pendingFirst
        ? [
            {
              id: `pay_${pendingFirst.id}`,
              label: `${dict.common.markPaid}: ${pendingFirst.name}`,
              style: 'success',
              command: `!tagihan lunas ${pendingFirst.id}`,
            },
          ]
        : undefined,
    };
  }

  private handleEkspor(args: string[]): CommandResult {
    const lang = this.finance.getUser().language;
    const period = resolvePeriod(args[0]);
    const csv = this.finance.exportCsv(period);
    return {
      ok: true,
      ephemeral: true,
      csvExport: csv,
      text:
        lang === 'id'
          ? `Ekspor CSV siap: \`${csv.filename}\` (${csv.rowCount} transaksi).`
          : `CSV export ready: \`${csv.filename}\` (${csv.rowCount} transactions).`,
      embed: {
        title: lang === 'id' ? 'Ekspor CSV Siap Diunduh' : 'CSV Export Ready',
        description: `\`${csv.filename}\` — **${csv.rowCount}** ${lang === 'id' ? 'baris transaksi' : 'transaction rows'}`,
        color: 'emerald',
      },
    };
  }

  private handleBahasa(args: string[]): CommandResult {
    const target = (args[0] || '').toLowerCase();
    if (target !== 'id' && target !== 'en') {
      return { ok: false, ephemeral: true, text: 'Gunakan `!bahasa id` atau `!bahasa en`.' };
    }
    this.finance.updateSettings({ language: target });
    const dict = t(target);
    return {
      ok: true,
      ephemeral: true,
      text: dict.bot.languageChanged,
      embed: {
        title: target === 'id' ? 'Bahasa Diperbarui' : 'Language Updated',
        description: dict.bot.languageChanged,
        color: 'emerald',
      },
    };
  }

  private handleBatal(): CommandResult {
    const lang = this.finance.getUser().language;
    const dict = t(lang);
    const res = this.finance.undoLastAction();
    if (!res.undone) {
      return { ok: false, ephemeral: true, text: dict.bot.undoExpired };
    }
    return {
      ok: true,
      ephemeral: true,
      text: `${dict.bot.undoSuccess} (${res.summary})`,
      embed: {
        title: lang === 'id' ? 'Aksi Dibatalkan' : 'Action Undone',
        description: res.summary,
        color: 'amber',
      },
    };
  }

  private handleHapusData(args: string[]): CommandResult {
    const lang = this.finance.getUser().language;
    const dict = t(lang);
    if ((args[0] || '').toUpperCase() !== 'KONFIRMASI') {
      return {
        ok: false,
        ephemeral: true,
        text: dict.bot.wipeConfirmPrompt,
        embed: {
          title: lang === 'id' ? 'Konfirmasi Hapus Seluruh Data' : 'Confirm Permanent Data Deletion',
          description: dict.bot.wipeConfirmPrompt,
          color: 'red',
        },
        buttons: [
          {
            id: 'confirm_wipe',
            label: lang === 'id' ? 'Ya, Hapus Semua Data' : 'Yes, Wipe All Data',
            style: 'danger',
            command: '!hapus-data KONFIRMASI',
          },
        ],
      };
    }

    this.finance.wipeAllData();
    return {
      ok: true,
      ephemeral: true,
      text: dict.bot.wipedData,
      embed: {
        title: lang === 'id' ? 'Data Pribadi Dihapus' : 'Personal Data Wiped',
        description: dict.bot.wipedData,
        color: 'slate',
      },
    };
  }

  private handleBantuan(): CommandResult {
    const lang = this.finance.getUser().language;
    const dict = t(lang);
    return {
      ok: true,
      ephemeral: true,
      text: dict.bot.helpTitle,
      embed: {
        title: dict.bot.helpTitle,
        description:
          lang === 'id'
            ? 'Semua perintah dapat dijalankan dengan awalan `!` atau `/` (pada mode Bot Token resmi), atau ketik pesan bebas seperti `makan siang 25rb gopay`.'
            : 'All commands work with `!` or `/` (in official Bot Token mode), or type natural text like `lunch 25k gopay`.',
        color: 'indigo',
        fields: [
          {
            name: lang === 'id' ? 'Pencatatan Cepat' : 'Quick Recording',
            value: '`!catat 25000 makan siang` · `kopi 18rb gopay` · `!batal` (undo 60 detik)',
            inline: false,
          },
          {
            name: lang === 'id' ? 'Laporan & Anggaran' : 'Reports & Budgets',
            value: '`!ringkasan [hari-ini|minggu-ini|bulan-ini]` · `!anggaran` · `!anggaran atur hiburan 500rb` · `!ekspor bulan-ini`',
            inline: false,
          },
          {
            name: lang === 'id' ? 'Dompet, Tagihan & Pengaturan' : 'Wallets, Bills & Setup',
            value: '`!dompet` · `!dompet tambah OVO ewallet 200rb` · `!tagihan` · `!tagihan tambah listrik 20 250rb` · `!bahasa id|en` · `!setup #keuangan IDR Asia/Jakarta id`',
            inline: false,
          },
          {
            name: lang === 'id' ? 'Privasi & Keamanan (UU PDP)' : 'Privacy & Security',
            value:
              lang === 'id'
                ? 'Data disimpan lokal di SQLite milik Anda sendiri, tidak dibagikan ke pihak ketiga, tidak menyimpan kredensial bank, dan dapat diekspor (`!ekspor`) atau dihapus permanen kapan saja (`!hapus-data`).'
                : 'Data is stored locally in your own SQLite database, never shared with third parties, never stores banking credentials, and can be exported (`!ekspor`) or permanently deleted (`!hapus-data`) anytime.',
            inline: false,
          },
        ],
      },
    };
  }
}

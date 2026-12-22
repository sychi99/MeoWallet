import type { Language } from './types.js';

export const messages = {
  id: {
    appName: 'MeoWallet',
    nav: {
      overview: 'Ringkasan',
      transactions: 'Transaksi',
      budgets: 'Anggaran',
      wallets: 'Dompet & Tagihan',
      console: 'Konsol Discord',
      settings: 'Audit & Pengaturan',
    },
    periods: {
      today: 'Hari Ini',
      week: 'Minggu Ini',
      month: 'Bulan Ini',
      all: 'Semua',
    },
    common: {
      income: 'Pemasukan',
      expense: 'Pengeluaran',
      netCashflow: 'Arus Kas Bersih',
      totalBalance: 'Total Saldo',
      save: 'Simpan',
      cancel: 'Batalkan',
      edit: 'Ubah',
      delete: 'Hapus',
      undo: 'Batalkan Aksi',
      exportCsv: 'Ekspor CSV',
      markPaid: 'Tandai Lunas',
      paid: 'Lunas',
      pending: 'Belum Lunas',
      safe: 'Aman',
      warning: 'Peringatan ≥80%',
      exceeded: 'Terlampaui ≥100%',
      searchPlaceholder: 'Cari catatan, kategori, dompet...',
      quickInputPlaceholder: 'Catat cepat: "makan siang 25rb gopay" atau "gaji 5.5jt bca"...',
      recordNow: 'Catat',
      noData: 'Belum ada data',
      confirm: 'Konfirmasi',
    },
    bot: {
      tokenLeakWarning:
        'Peringatan Keamanan: Pesan Anda terdeteksi mengandung token Discord! DuitBot tidak menyimpannya. Segera reset token Anda di Discord Developer Portal.',
      invalidAmount:
        'Jumlah harus berupa angka positif, contoh: `!catat 25000 makan siang` atau `makan siang 25rb`.',
      recordedTitle: 'Transaksi Tercatat',
      draftTitle: 'Konfirmasi Transaksi Pesan Bebas',
      summaryTitle: 'Ringkasan Keuangan',
      budgetTitle: 'Status Anggaran Bulanan',
      walletTitle: 'Daftar Dompet & Saldo',
      billTitle: 'Pengingat Tagihan',
      helpTitle: 'Panduan Perintah MeoWallet & Kebijakan Privasi',
      undoSuccess: 'Aksi terakhir berhasil dibatalkan.',
      undoExpired: 'Tidak ada aksi yang dapat dibatalkan (batas waktu pembatalan 60 detik).',
      languageChanged: 'Bahasa berhasil diubah ke Bahasa Indonesia.',
      setupSaved: 'Konfigurasi ruang keuangan berhasil disimpan.',
      wipedData: 'Seluruh data transaksi, anggaran, dan tagihan pribadi Anda telah dihapus permanen.',
      wipeConfirmPrompt:
        'Penghapusan data bersifat permanen. Ketik `!hapus-data KONFIRMASI` untuk melanjutkan.',
      budgetAlert80: (cat: string, pct: number) =>
        `Peringatan Anggaran 80%: Pengeluaran kategori "${cat}" sudah mencapai ${pct}% dari batas bulan ini.`,
      budgetAlert100: (cat: string, pct: number) =>
        `Anggaran Terlampaui (${pct}%): Pengeluaran kategori "${cat}" telah melewati batas bulan ini!`,
      billReminderH3: (name: string, date: string) =>
        `Pengingat Tagihan (H-3): "${name}" jatuh tempo pada ${date}.`,
      billReminderH0: (name: string, date: string) =>
        `Tagihan Jatuh Tempo Hari Ini: "${name}" (${date}). Klik Tandai Lunas jika sudah dibayar.`,
    },
  },
  en: {
    appName: 'MeoWallet',
    nav: {
      overview: 'Overview',
      transactions: 'Transactions',
      budgets: 'Budgets',
      wallets: 'Wallets & Bills',
      console: 'Discord Console',
      settings: 'Audit & Settings',
    },
    periods: {
      today: 'Today',
      week: 'This Week',
      month: 'This Month',
      all: 'All Time',
    },
    common: {
      income: 'Income',
      expense: 'Expense',
      netCashflow: 'Net Cashflow',
      totalBalance: 'Total Balance',
      save: 'Save',
      cancel: 'Cancel',
      edit: 'Edit',
      delete: 'Delete',
      undo: 'Undo Action',
      exportCsv: 'Export CSV',
      markPaid: 'Mark Paid',
      paid: 'Paid',
      pending: 'Pending',
      safe: 'On Track',
      warning: 'Warning ≥80%',
      exceeded: 'Exceeded ≥100%',
      searchPlaceholder: 'Search notes, category, wallet...',
      quickInputPlaceholder: 'Quick entry: "lunch 25k gopay" or "salary 5.5m bca"...',
      recordNow: 'Record',
      noData: 'No data yet',
      confirm: 'Confirm',
    },
    bot: {
      tokenLeakWarning:
        'Security Warning: A Discord token was detected in your message! DuitBot did not store it. Please reset your token immediately in the Discord Developer Portal.',
      invalidAmount:
        'Amount must be a positive number, e.g. `!catat 25000 lunch` or `lunch 25k`.',
      recordedTitle: 'Transaction Recorded',
      draftTitle: 'Confirm Free-Text Transaction',
      summaryTitle: 'Financial Summary',
      budgetTitle: 'Monthly Budget Status',
      walletTitle: 'Wallets & Balances',
      billTitle: 'Bill Reminders',
      helpTitle: 'MeoWallet Command Guide & Privacy Policy',
      undoSuccess: 'Last action has been undone.',
      undoExpired: 'No recent action can be undone (60-second undo window expired).',
      languageChanged: 'Language has been switched to English.',
      setupSaved: 'Finance workspace configuration saved.',
      wipedData: 'All personal transactions, budgets, and bills have been permanently deleted.',
      wipeConfirmPrompt:
        'Deleting all data is permanent. Type `!hapus-data KONFIRMASI` to proceed.',
      budgetAlert80: (cat: string, pct: number) =>
        `80% Budget Alert: Spending in "${cat}" has reached ${pct}% of this month's limit.`,
      budgetAlert100: (cat: string, pct: number) =>
        `Budget Exceeded (${pct}%): Spending in "${cat}" has exceeded this month's limit!`,
      billReminderH3: (name: string, date: string) =>
        `Bill Reminder (3 days left): "${name}" is due on ${date}.`,
      billReminderH0: (name: string, date: string) =>
        `Bill Due Today: "${name}" (${date}). Click Mark Paid once settled.`,
    },
  },
} as const;

export function t(lang: Language) {
  return messages[lang] ?? messages.id;
}

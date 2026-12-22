export type Language = 'id' | 'en';
export type Currency = 'IDR' | 'USD' | 'SGD';
export type TransactionType = 'expense' | 'income';
export type WalletType = 'cash' | 'ewallet' | 'bank';
export type SpaceRole = 'admin' | 'member' | 'viewer';
export type PeriodKey = 'today' | 'week' | 'month' | 'all';
export type ReminderRecurrence = 'monthly' | 'weekly' | 'once';
export type ReminderStatus = 'pending' | 'paid';

export interface UserProfile {
  id: number;
  username: string;
  discordUserId: string;
  displayName: string;
  timezone: string;
  language: Language;
  dmMode: boolean;
  createdAt: string;
}

export interface FinanceSpace {
  id: number;
  type: 'personal' | 'shared';
  name: string;
  discordGuildId: string | null;
  discordChannelId: string | null;
  currency: Currency;
  createdAt: string;
}

export interface Wallet {
  id: number;
  spaceId: number;
  name: string;
  type: WalletType;
  initialBalance: number;
  totalIncome: number;
  totalExpense: number;
  balance: number;
  archived: boolean;
  createdAt: string;
}

export interface Category {
  id: number;
  spaceId: number;
  name: string;
  type: TransactionType;
  color: string;
  archived: boolean;
}

export interface Transaction {
  id: number;
  spaceId: number;
  walletId: number;
  walletName: string;
  categoryId: number;
  categoryName: string;
  categoryColor: string;
  userId: number;
  type: TransactionType;
  amount: number;
  note: string;
  occurredAt: string;
  deletedAt: string | null;
  createdAt: string;
}

export interface BudgetItem {
  id: number;
  spaceId: number;
  categoryId: number | null;
  categoryName: string | null;
  categoryColor: string | null;
  period: string; // YYYY-MM
  limitAmount: number;
  spentAmount: number;
  remainingAmount: number;
  percentUsed: number;
  status: 'safe' | 'warning' | 'exceeded';
  alert80SentAt: string | null;
  alert100SentAt: string | null;
}

export interface Reminder {
  id: number;
  spaceId: number;
  name: string;
  amount: number;
  dueDay: number;
  nextDueDate: string; // YYYY-MM-DD
  recurrence: ReminderRecurrence;
  status: ReminderStatus;
  daysUntilDue: number;
  urgency: 'overdue' | 'due-today' | 'due-soon' | 'upcoming' | 'paid';
  lastRemindedH3: string | null;
  lastRemindedH0: string | null;
  createdAt: string;
}

export interface AuditLog {
  id: number;
  spaceId: number;
  userId: number;
  action: string;
  entityType: string;
  entityId: number | null;
  summary: string;
  beforeJson: string | null;
  afterJson: string | null;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  spaceId: number;
  kind: 'budget_80' | 'budget_100' | 'bill_h3' | 'bill_h0' | 'weekly_summary' | 'security';
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export interface CategoryBreakdownItem {
  categoryId: number;
  categoryName: string;
  categoryColor: string;
  total: number;
  count: number;
  sharePercent: number;
}

export interface DailySeriesPoint {
  date: string; // YYYY-MM-DD
  label: string;
  income: number;
  expense: number;
}

export interface SummaryReport {
  period: PeriodKey;
  periodLabel: string;
  startDate: string;
  endDate: string;
  totalIncome: number;
  totalExpense: number;
  netCashflow: number;
  transactionCount: number;
  previousExpense: number;
  expenseDeltaPercent: number | null;
  topCategories: CategoryBreakdownItem[];
  dailySeries: DailySeriesPoint[];
}

export interface ParsedTransactionDraft {
  type: TransactionType;
  amount: number;
  categoryId: number;
  categoryName: string;
  walletId: number;
  walletName: string;
  note: string;
  occurredAt: string;
  confidence: 'high' | 'medium';
}

export interface DiscordActionButton {
  id: string;
  label: string;
  style: 'primary' | 'secondary' | 'success' | 'danger';
  command: string;
}

export interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface DiscordEmbedPayload {
  title: string;
  description?: string;
  color: 'emerald' | 'indigo' | 'amber' | 'red' | 'slate';
  fields?: DiscordEmbedField[];
  footer?: string;
  timestamp?: string;
}

export interface CommandResult {
  ok: boolean;
  text: string;
  embed?: DiscordEmbedPayload;
  buttons?: DiscordActionButton[];
  ephemeral?: boolean;
  alerts?: NotificationItem[];
  csvExport?: {
    filename: string;
    content: string;
    rowCount: number;
  };
  draft?: ParsedTransactionDraft;
}

export interface BotRuntimeStatus {
  connectorMode: 'bot_token' | 'sandbox_only';
  tokenConfigured: boolean;
  connected: boolean;
  botTag: string | null;
  guildId: string | null;
  channelId: string | null;
  commandsSynced: number;
  lastError: string | null;
  startedAt: string;
  uptimeSeconds: number;
  securityPosture: {
    tokenInEnvOnly: boolean;
    tokenLeakGuardEnabled: boolean;
    auditLoggingEnabled: boolean;
    ephemeralDefaultEnabled: boolean;
  };
}

export interface WalletTransfer {
  id: number;
  spaceId: number;
  fromWalletId: number;
  fromWalletName: string;
  toWalletId: number;
  toWalletName: string;
  amount: number;
  note: string;
  createdAt: string;
}

export interface SavingsGoal {
  id: number;
  spaceId: number;
  name: string;
  targetAmount: number;
  currentAmount: number;
  percentComplete: number;
  color: string;
  deadline: string | null;
  createdAt: string;
}

export type DebtDirection = 'owed_to_me' | 'i_owe';
export type DebtStatus = 'open' | 'settled';

export interface DebtItem {
  id: number;
  spaceId: number;
  personName: string;
  direction: DebtDirection;
  amount: number;
  note: string;
  status: DebtStatus;
  createdAt: string;
  settledAt: string | null;
}

export interface RecurringTransaction {
  id: number;
  spaceId: number;
  type: TransactionType;
  amount: number;
  categoryId: number;
  categoryName: string;
  walletId: number;
  walletName: string;
  note: string;
  dayOfMonth: number;
  lastRunMonth: string | null;
  active: boolean;
  createdAt: string;
}

export interface BankNotificationLog {
  id: number;
  spaceId: number;
  packageName: string;
  providerName: string;
  title: string;
  text: string;
  status: 'recorded' | 'ignored' | 'duplicate';
  reason: string;
  transactionId: number | null;
  createdAt: string;
}

export interface DashboardBootstrap {
  user: UserProfile;
  space: FinanceSpace;
  wallets: Wallet[];
  categories: Category[];
  summary: SummaryReport;
  budgets: BudgetItem[];
  reminders: Reminder[];
  recentTransactions: Transaction[];
  notifications: NotificationItem[];
  transfers: WalletTransfer[];
  goals: SavingsGoal[];
  debts: DebtItem[];
  recurring: RecurringTransaction[];
  dailyStreak: number;
  botStatus?: BotRuntimeStatus;
  undoAvailable: {
    auditId: number;
    summary: string;
    expiresAt: string;
  } | null;
}

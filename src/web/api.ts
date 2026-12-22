import type {
  AuditLog,
  BankNotificationLog,
  BudgetItem,
  Category,
  Currency,
  DashboardBootstrap,
  DebtDirection,
  DebtItem,
  Language,
  NotificationItem,
  ParsedTransactionDraft,
  PeriodKey,
  RecurringTransaction,
  Reminder,
  ReminderRecurrence,
  SavingsGoal,
  Transaction,
  TransactionType,
  Wallet,
  WalletTransfer,
  WalletType,
} from '../shared/types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) msg = data.error;
    } catch {
      // ignore json parse failure
    }
    throw new ApiError(msg, res.status);
  }
  return (await res.json()) as T;
}

export const api = {
  getAuthStatus: () =>
    request<{ enabled: boolean; authenticated: boolean; user?: { id: number; username: string; displayName: string } }>(
      '/api/auth/status',
    ),
  login: (username: string, password: string) =>
    request<{ ok: boolean }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  register: (payload: { username: string; displayName: string; password: string }) =>
    request<{ ok: boolean }>('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/api/settings/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  getBootstrap: (period: PeriodKey) => request<DashboardBootstrap>(`/api/bootstrap?period=${period}`),

  listTransactions: (params: {
    period: PeriodKey;
    type?: TransactionType;
    categoryId?: number;
    walletId?: number;
    search?: string;
  }) => {
    const q = new URLSearchParams({ period: params.period });
    if (params.type) q.set('type', params.type);
    if (params.categoryId) q.set('categoryId', String(params.categoryId));
    if (params.walletId) q.set('walletId', String(params.walletId));
    if (params.search?.trim()) q.set('search', params.search.trim());
    return request<Transaction[]>(`/api/transactions?${q.toString()}`);
  },

  parseFreeText: (text: string) =>
    request<{ draft: ParsedTransactionDraft | null }>('/api/transactions/parse', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  createTransaction: (payload: {
    type: TransactionType;
    amount: number;
    categoryId: number;
    walletId: number;
    note: string;
    occurredAt?: string;
  }) =>
    request<{ transaction: Transaction; alerts: NotificationItem[] }>('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTransaction: (
    id: number,
    payload: Partial<{
      type: TransactionType;
      amount: number;
      categoryId: number;
      walletId: number;
      note: string;
    }>,
  ) =>
    request<{ transaction: Transaction; alerts: NotificationItem[] }>(`/api/transactions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteTransaction: (id: number) =>
    request<{ deleted: Transaction }>(`/api/transactions/${id}`, { method: 'DELETE' }),

  undoLastAction: () => request<{ undone: boolean; summary: string }>('/api/transactions/undo', { method: 'POST' }),

  upsertBudget: (payload: { categoryId: number | null; limitAmount: number; period?: string }) =>
    request<{ budget: BudgetItem; alerts: NotificationItem[] }>('/api/budgets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteBudget: (id: number) => request<{ ok: boolean }>(`/api/budgets/${id}`, { method: 'DELETE' }),

  listAllCategories: () => request<Category[]>('/api/categories'),
  createCategory: (payload: { name: string; type: TransactionType; color: string }) =>
    request<Category>('/api/categories', { method: 'POST', body: JSON.stringify(payload) }),
  updateCategory: (id: number, payload: { name?: string; color?: string; archived?: boolean }) =>
    request<Category>(`/api/categories/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  createWallet: (payload: { name: string; type: WalletType; initialBalance: number }) =>
    request<Wallet>('/api/wallets', { method: 'POST', body: JSON.stringify(payload) }),
  archiveWallet: (id: number) => request<{ ok: boolean }>(`/api/wallets/${id}`, { method: 'DELETE' }),

  createReminder: (payload: { name: string; amount: number; dueDay: number; recurrence: ReminderRecurrence }) =>
    request<Reminder>('/api/reminders', { method: 'POST', body: JSON.stringify(payload) }),
  markReminderPaid: (id: number, recordTransaction = true) =>
    request<{ reminder: Reminder; alerts: NotificationItem[] }>(`/api/reminders/${id}/pay`, {
      method: 'POST',
      body: JSON.stringify({ recordTransaction }),
    }),
  deleteReminder: (id: number) => request<{ ok: boolean }>(`/api/reminders/${id}`, { method: 'DELETE' }),

  getAuditLogs: () => request<AuditLog[]>('/api/audit'),
  markNotificationsRead: () => request<{ ok: boolean }>('/api/notifications/read', { method: 'POST' }),

  updateSettings: (payload: {
    displayName?: string;
    language?: Language;
    timezone?: string;
    currency?: Currency;
    spaceName?: string;
  }) => request<{ ok: boolean }>('/api/settings', { method: 'PATCH', body: JSON.stringify(payload) }),

  wipeAllData: (confirm: string) =>
    request<{ ok: boolean }>('/api/privacy/wipe', { method: 'POST', body: JSON.stringify({ confirm }) }),

  reseedDemo: () => request<{ ok: boolean }>('/api/demo/reseed', { method: 'POST' }),

  getAdminUsers: () =>
    request<{
      totalUsers: number;
      activeLast7Days: number;
      users: Array<{
        id: number;
        username: string;
        displayName: string;
        createdAt: string;
        transactionCount: number;
        lastActivityAt: string | null;
        discordLinked: boolean;
      }>;
    }>('/api/admin/users'),

  getAppVersion: () =>
    request<{
      versionCode: number;
      versionName: string;
      downloadUrl: string;
      releaseNotes: string;
      apkAvailable: boolean;
      sizeBytes: number;
      updatedAt: string | null;
    }>('/api/app/version'),

  getIntegrationConfig: () =>
    request<{ webhookToken: string; supportedProviders: string[] }>('/api/integrations/config'),
  rotateWebhookToken: () =>
    request<{ webhookToken: string }>('/api/integrations/token/rotate', { method: 'POST' }),
  testBankNotification: (payload: { packageName?: string; appName?: string; title?: string; text?: string }) =>
    request<{ ok: boolean; recorded: boolean; duplicate?: boolean; ignored?: boolean; reason?: string; transaction?: Transaction }>(
      '/api/integrations/test',
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  getBankNotificationLogs: () => request<BankNotificationLog[]>('/api/integrations/logs'),

  createTransfer: (payload: { fromWalletId: number; toWalletId: number; amount: number; note?: string }) =>
    request<WalletTransfer>('/api/transfers', { method: 'POST', body: JSON.stringify(payload) }),
  deleteTransfer: (id: number) => request<{ ok: boolean }>(`/api/transfers/${id}`, { method: 'DELETE' }),

  createGoal: (payload: { name: string; targetAmount: number; currentAmount?: number; color?: string; deadline?: string | null }) =>
    request<SavingsGoal>('/api/goals', { method: 'POST', body: JSON.stringify(payload) }),
  contributeGoal: (id: number, amount: number) =>
    request<SavingsGoal>(`/api/goals/${id}/contribute`, { method: 'POST', body: JSON.stringify({ amount }) }),
  deleteGoal: (id: number) => request<{ ok: boolean }>(`/api/goals/${id}`, { method: 'DELETE' }),

  createDebt: (payload: { personName: string; direction: DebtDirection; amount: number; note?: string }) =>
    request<DebtItem>('/api/debts', { method: 'POST', body: JSON.stringify(payload) }),
  settleDebt: (id: number, walletId?: number) =>
    request<DebtItem>(`/api/debts/${id}/settle`, { method: 'POST', body: JSON.stringify({ walletId }) }),
  deleteDebt: (id: number) => request<{ ok: boolean }>(`/api/debts/${id}`, { method: 'DELETE' }),

  createRecurring: (payload: {
    type: TransactionType;
    amount: number;
    categoryId: number;
    walletId: number;
    note: string;
    dayOfMonth: number;
  }) => request<RecurringTransaction>('/api/recurring', { method: 'POST', body: JSON.stringify(payload) }),
  toggleRecurring: (id: number, active: boolean) =>
    request<{ ok: boolean }>(`/api/recurring/${id}`, { method: 'PATCH', body: JSON.stringify({ active }) }),
  deleteRecurring: (id: number) => request<{ ok: boolean }>(`/api/recurring/${id}`, { method: 'DELETE' }),
};

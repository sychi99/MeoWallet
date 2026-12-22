import {
  Bell,
  CornerDownLeft,
  Eye,
  EyeOff,
  Globe,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  Moon,
  PenLine,
  PieChart,
  QrCode,
  RotateCcw,
  Settings,
  Sun,
  Wallet as WalletIcon,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDateTime, formatMoney } from '../shared/format';
import { t } from '../shared/i18n';
import type { DashboardBootstrap, ParsedTransactionDraft, PeriodKey } from '../shared/types';
import { ApiError, api } from './api';
import { BudgetsView } from './components/BudgetsView';
import { KawaiiPawIcon, KawaiiSleepingCat } from './components/KawaiiArt';
import { OverviewView } from './components/OverviewView';
import { QrisScannerModal } from './components/QrisScannerModal';
import { SettingsAuditView } from './components/SettingsAuditView';
import { TransactionsView } from './components/TransactionsView';
import { WalletsBillsView } from './components/WalletsBillsView';

type TabKey = 'overview' | 'transactions' | 'budgets' | 'wallets' | 'settings';

export function App() {
  const [tab, setTab] = useState<TabKey>('overview');
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [data, setData] = useState<DashboardBootstrap | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dark, setDark] = useState(false);
  const [privacyMode, setPrivacyMode] = useState<boolean>(() => localStorage.getItem('meo_privacy') === '1');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [qrisOpen, setQrisOpen] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<{
    versionName: string;
    downloadUrl: string;
    releaseNotes: string;
  } | null>(null);
  const [updatingApk, setUpdatingApk] = useState(false);
  const quickInputRef = useRef<HTMLInputElement>(null);

  // Multi-User Auth (Login & Register for VPS / Mobile APK)
  const [authEnabled, setAuthEnabled] = useState(false);
  const [authLocked, setAuthLocked] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authUsername, setAuthUsername] = useState('');
  const [authDisplayName, setAuthDisplayName] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  // Quick natural-language entry (FR-11)
  const [quickText, setQuickText] = useState('');
  const [draft, setDraft] = useState<ParsedTransactionDraft | null>(null);
  const [quickSaving, setQuickSaving] = useState(false);

  // Popover & toast
  const [notifOpen, setNotifOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((msg?: string) => {
    if (!msg) return;
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  const refresh = useCallback(
    async (toastMsg?: string) => {
      setRefreshing(true);
      try {
        const status = await api.getAuthStatus();
        setAuthEnabled(status.enabled);
        if (status.enabled && !status.authenticated) {
          setAuthLocked(true);
          setData(null);
          setLoading(false);
          return;
        }
        setAuthLocked(false);
        const boot = await api.getBootstrap(period);
        setData(boot);
        setError(null);
        if (toastMsg) showToast(toastMsg);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setAuthEnabled(true);
          setAuthLocked(true);
          setData(null);
        } else {
          setError((err as Error).message);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [period, showToast],
  );

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!loginPassword.trim() || loggingIn) return;
    setLoggingIn(true);
    setLoginError(null);
    try {
      if (authMode === 'register') {
        await api.register({
          username: authUsername.trim(),
          displayName: authDisplayName.trim(),
          password: loginPassword,
        });
      } else {
        await api.login(authUsername.trim() || 'admin', loginPassword);
      }
      setLoginPassword('');
      setAuthLocked(false);
      setTab('overview');
      await refresh();
    } catch (err) {
      setLoginError((err as Error).message);
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    await api.logout();
    setAuthLocked(true);
    setData(null);
  }

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Auto-refresh when returning from Discord to this browser tab
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === 'visible' && !authLocked) {
        void refresh();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [refresh, authLocked]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  // Sync live totals + active user's webhook token & period to Android Home Screen Widget
  useEffect(() => {
    const bridge = (window as unknown as {
      Capacitor?: {
        Plugins?: {
          DuitBotBridge?: {
            updateWidgetData?: (opts: {
              totalBalance: string;
              totalIncome: string;
              totalExpense: string;
              periodKey: string;
              periodLabel: string;
              spaceName: string;
              serverUrl: string;
              webhookToken: string;
            }) => Promise<void>;
            consumeLaunchAction?: () => Promise<{ action: string }>;
          };
        };
      };
    }).Capacitor?.Plugins?.DuitBotBridge;

    if (!bridge || !data) return;

    const totalBal = data.wallets.reduce((sum, w) => sum + w.balance, 0);
    void api
      .getIntegrationConfig()
      .then((cfg) =>
        bridge.updateWidgetData?.({
          totalBalance: formatMoney(totalBal, data.space.currency, data.user.language),
          totalIncome: `+${formatMoney(data.summary.totalIncome, data.space.currency, data.user.language)}`,
          totalExpense: `-${formatMoney(data.summary.totalExpense, data.space.currency, data.user.language)}`,
          periodKey: period,
          periodLabel: data.summary.periodLabel,
          spaceName: data.space.name,
          serverUrl: window.location.origin,
          webhookToken: cfg.webhookToken,
        }),
      )
      .catch(() => null);

    void bridge.consumeLaunchAction?.().then((res) => {
      if (res?.action === 'qris') {
        setQrisOpen(true);
      } else if (res?.action === 'quick') {
        setTab('overview');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setTimeout(() => quickInputRef.current?.focus(), 250);
      }
    });
  }, [data, period]);

  // Auto-check for newer APK version when running inside MeoWallet.apk
  useEffect(() => {
    const bridge = (window as unknown as {
      Capacitor?: {
        Plugins?: {
          DuitBotBridge?: {
            getAppVersion?: () => Promise<{ versionCode: number; versionName: string }>;
          };
        };
      };
    }).Capacitor?.Plugins?.DuitBotBridge;
    if (!bridge?.getAppVersion) return;

    void Promise.all([bridge.getAppVersion(), api.getAppVersion()])
      .then(([localVer, serverVer]) => {
        if (serverVer.apkAvailable && serverVer.versionCode > localVer.versionCode) {
          setAvailableUpdate({
            versionName: serverVer.versionName,
            downloadUrl: `${window.location.origin}${serverVer.downloadUrl}`,
            releaseNotes: serverVer.releaseNotes,
          });
        }
      })
      .catch(() => null);
  }, []);

  async function handleInAppUpdate() {
    if (!availableUpdate || updatingApk) return;
    const bridge = (window as unknown as {
      Capacitor?: {
        Plugins?: {
          DuitBotBridge?: {
            downloadAndInstallUpdate?: (opts: { url: string }) => Promise<{ ok: boolean; needsPermission?: boolean; message?: string }>;
          };
        };
      };
    }).Capacitor?.Plugins?.DuitBotBridge;

    if (!bridge?.downloadAndInstallUpdate) {
      window.open(availableUpdate.downloadUrl, '_blank');
      return;
    }
    setUpdatingApk(true);
    try {
      const res = await bridge.downloadAndInstallUpdate({ url: availableUpdate.downloadUrl });
      if (res.needsPermission && res.message) {
        showToast(res.message);
      } else {
        showToast('APK selesai diunduh — silakan ketuk Update pada installer Android.');
      }
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setUpdatingApk(false);
    }
  }

  // Live debounced parsing for Quick Entry bar (FR-11)
  useEffect(() => {
    const trimmed = quickText.trim();
    if (!trimmed) {
      setDraft(null);
      return;
    }
    const handle = window.setTimeout(async () => {
      try {
        const res = await api.parseFreeText(trimmed);
        setDraft(res.draft);
      } catch {
        setDraft(null);
      }
    }, 160);
    return () => window.clearTimeout(handle);
  }, [quickText]);

  async function handleQuickSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!quickText.trim() || quickSaving) return;
    setQuickSaving(true);
    try {
      const parsed = draft ?? (await api.parseFreeText(quickText)).draft;
      if (!parsed) {
        showToast(
          data?.user.language === 'en'
            ? 'Could not detect amount. Try: "lunch 25k gopay"'
            : 'Nominal belum terdeteksi. Contoh: "makan siang 25rb gopay"',
        );
        return;
      }
      const res = await api.createTransaction({
        type: parsed.type,
        amount: parsed.amount,
        categoryId: parsed.categoryId,
        walletId: parsed.walletId,
        note: parsed.note,
      });
      setQuickText('');
      setDraft(null);
      const alertSuffix = res.alerts.length > 0 ? ` — ⚠️ ${res.alerts[0].title}` : '';
      await refresh(
        `${parsed.type === 'income' ? '+' : '-'}${formatMoney(parsed.amount, data?.space.currency ?? 'IDR')} (${parsed.categoryName})${alertSuffix}`,
      );
    } finally {
      setQuickSaving(false);
    }
  }

  async function handleUndo() {
    const res = await api.undoLastAction();
    await refresh(res.undone ? `Dibatalkan: ${res.summary}` : 'Batas waktu batal (60 detik) sudah habis.');
  }

  async function handleToggleLang() {
    if (!data) return;
    const next = data.user.language === 'id' ? 'en' : 'id';
    await api.updateSettings({ language: next });
    await refresh(next === 'id' ? 'Bahasa diubah ke Indonesia.' : 'Language switched to English.');
  }

  function handleExportCsv() {
    window.open(`/api/export/csv?period=${period}`, '_blank');
  }

  if (authLocked) {
    return (
      <div className="min-h-full relative overflow-hidden flex items-center justify-center p-6 pt-16">
        {/* Ambient Strawberry & Peach Milk Orbs */}
        <div
          className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full blur-3xl opacity-50"
          style={{ background: 'radial-gradient(circle, #FF9EB6 0%, transparent 70%)' }}
        />
        <div
          className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full blur-3xl opacity-50"
          style={{ background: 'radial-gradient(circle, #FFD199 0%, transparent 70%)' }}
        />

        <div className="relative z-10 w-full max-w-sm">
          {/* Cute sleeping cat perched right on top of the login card */}
          <div className="flex justify-center -mb-5 relative z-20 pointer-events-none">
            <KawaiiSleepingCat className="h-16 w-28 drop-shadow-sm" />
          </div>

          <form onSubmit={handleAuthSubmit} className="glass-hero relative z-10 p-7 pt-8 w-full space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <img
                    src="/logo.png"
                    alt="MeoWallet Logo"
                    className="h-12 w-12 rounded-2xl object-cover shrink-0 border-2 border-[var(--border-hairline)] shadow-sm"
                  />
                  <span
                    className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full flex items-center justify-center text-white shadow-sm"
                    style={{ background: 'var(--accent-primary)' }}
                  >
                    <KawaiiPawIcon className="h-3 w-3" />
                  </span>
                </div>
                <div>
                  <h1 className="text-xl font-bold tracking-tight font-kawaii">MeoWallet</h1>
                  <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    {authMode === 'login'
                      ? 'Meow~ Masuk ke dompet pintarmu'
                      : 'Buat akun baru — aman & privat'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDark((d) => !d)}
                className="btn-secondary p-2 cursor-pointer"
                aria-label="Toggle theme"
              >
                {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>

            <div
              className="grid grid-cols-2 rounded-full p-1 text-xs font-bold"
              style={{ background: 'var(--bg-subtle)', border: '2px solid var(--border-hairline)' }}
            >
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setLoginError(null);
                }}
                className="py-2 rounded-full transition-all cursor-pointer"
                style={{
                  background: authMode === 'login' ? 'var(--bg-surface-solid)' : 'transparent',
                  color: authMode === 'login' ? 'var(--accent-primary)' : 'var(--text-muted)',
                  boxShadow: authMode === 'login' ? '0 4px 12px rgba(154, 88, 74, 0.10)' : 'none',
                }}
              >
                Masuk
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setLoginError(null);
                }}
                className="py-2 rounded-full transition-all cursor-pointer"
                style={{
                  background: authMode === 'register' ? 'var(--bg-surface-solid)' : 'transparent',
                  color: authMode === 'register' ? 'var(--accent-primary)' : 'var(--text-muted)',
                  boxShadow: authMode === 'register' ? '0 4px 12px rgba(154, 88, 74, 0.10)' : 'none',
                }}
              >
                Daftar Akun Baru
              </button>
            </div>

            <div className="space-y-3">
              {authMode === 'register' && (
                <div className="space-y-1">
                  <label htmlFor="auth-name" className="block text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                    Nama Lengkap
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    value={authDisplayName}
                    onChange={(e) => setAuthDisplayName(e.target.value)}
                    placeholder="Contoh: Budi Santoso"
                    required
                    className="input-field w-full px-4 py-2.5 text-sm"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="auth-user" className="block text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                  Username
                </label>
                <input
                  id="auth-user"
                  type="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={authUsername}
                  onChange={(e) => setAuthUsername(e.target.value)}
                  placeholder={authMode === 'login' ? 'admin (atau username Anda)' : 'contoh: budi99'}
                  required
                  className="input-field w-full px-4 py-2.5 text-sm font-mono-num"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="dashboard-pwd" className="block text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                  Password
                </label>
                <div className="relative">
                  <input
                    id="dashboard-pwd"
                    type={showLoginPassword ? 'text' : 'password'}
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder={authMode === 'register' ? 'Minimal 6 karakter' : '••••••••••••'}
                    required
                    className="input-field w-full pl-4 pr-11 py-2.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((v) => !v)}
                    aria-label={showLoginPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                    title={showLoginPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>

            {loginError && (
              <div
                className="rounded-2xl px-3.5 py-2.5 text-xs font-bold"
                style={{ background: 'var(--accent-red-soft)', color: 'var(--accent-red)' }}
              >
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn || !loginPassword.trim() || !authUsername.trim()}
              className="btn-primary w-full py-3 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <KawaiiPawIcon className="h-4 w-4" />
              {loggingIn
                ? 'Memproses...'
                : authMode === 'login'
                  ? 'Masuk MeoWallet'
                  : 'Daftar & Buat Dompet'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="h-full flex items-center justify-center p-8">
        <div className="surface-panel p-8 flex flex-col items-center gap-3 text-center max-w-xs w-full">
          <KawaiiSleepingCat className="h-14 w-24 animate-kawaii-float" />
          <div className="text-sm font-bold font-kawaii">Meo sedang menyiapkan dompetmu...</div>
          <div className="h-2.5 w-40 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            <div
              className="h-full w-1/2 rounded-full animate-pulse"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            />
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="h-full flex items-center justify-center p-8">
        <div className="surface-panel p-6 max-w-md space-y-3">
          <h1 className="text-lg font-bold">Gagal memuat MeoWallet</h1>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            {error || 'Server API belum merespons.'}
          </p>
          <button type="button" onClick={() => void refresh()} className="btn-primary px-5 py-2 text-sm cursor-pointer">
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  const lang = data.user.language;
  const dict = t(lang);
  const unreadNotifs = data.notifications.filter((n) => !n.read).length;

  const navItems: Array<{ key: TabKey; label: string; icon: typeof LayoutDashboard; badge?: number }> = [
    { key: 'overview', label: dict.nav.overview, icon: LayoutDashboard },
    { key: 'transactions', label: dict.nav.transactions, icon: ListOrdered },
    { key: 'budgets', label: dict.nav.budgets, icon: PieChart },
    {
      key: 'wallets',
      label: dict.nav.wallets,
      icon: WalletIcon,
      badge: data.reminders.filter((r) => r.status === 'pending' && r.daysUntilDue <= 3).length || undefined,
    },
    { key: 'settings', label: dict.nav.settings, icon: Settings },
  ];

  const periods: PeriodKey[] = ['today', 'week', 'month', 'all'];

  return (
    <div className="min-h-full flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Persistent Left Rail Navigation (Kawaii Cafe Sidebar) */}
      <aside
        className={`glass-rail fixed inset-y-0 left-0 z-50 w-64 flex flex-col border-r-2 border-[var(--border-hairline)] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b-2 border-[var(--border-hairline)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative shrink-0">
              <img
                src="/logo.png"
                alt="MeoWallet"
                className="h-10 w-10 rounded-2xl object-cover border-2 border-[var(--border-hairline)] shadow-sm"
              />
              <span
                className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full flex items-center justify-center text-white"
                style={{ background: 'var(--accent-primary)' }}
              >
                <KawaiiPawIcon className="h-2.5 w-2.5" />
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-base font-bold tracking-tight leading-none font-kawaii">{dict.appName}</div>
              <div className="text-[11px] font-bold mt-1 truncate" style={{ color: 'var(--text-muted)' }}>
                {data.space.name}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="p-1.5 rounded-full hover:bg-[var(--bg-hover)] lg:hidden cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setTab(item.key);
                  setMobileNavOpen(false);
                  if (item.key === 'overview') {
                    void refresh(lang === 'id' ? 'Ringkasan diperbarui~' : 'Overview refreshed~');
                  } else {
                    void refresh();
                  }
                }}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm font-extrabold transition-all cursor-pointer"
                style={{
                  background: active
                    ? 'linear-gradient(135deg, var(--accent-red-soft) 0%, var(--bg-header-cream) 100%)'
                    : 'transparent',
                  color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  border: active ? '2px solid var(--border-strong)' : '2px solid transparent',
                  boxShadow: active ? '0 4px 12px rgba(255, 107, 139, 0.14)' : 'none',
                }}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 ${item.key === 'overview' && refreshing ? 'animate-pulse' : ''}`}
                    style={{ color: active ? 'var(--accent-primary)' : 'var(--text-muted)' }}
                  />
                  {item.label}
                </span>
                {item.badge !== undefined ? (
                  <span
                    className="rounded-full px-2 py-0.5 text-[10px] font-extrabold font-mono-num"
                    style={{ background: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
                  >
                    {item.badge}
                  </span>
                ) : active ? (
                  <KawaiiPawIcon className="h-3.5 w-3.5 opacity-80" />
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Bottom Cozy Account Pill */}
        <div className="p-3 border-t-2 border-[var(--border-hairline)] space-y-2">
          <button
            type="button"
            onClick={() => {
              setTab('settings');
              setMobileNavOpen(false);
            }}
            className="surface-subtle w-full p-3 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-extrabold truncate">{data.user.displayName}</span>
              <span
                className="font-mono-num text-[10px] font-extrabold rounded-full px-2 py-0.5"
                style={{ background: 'var(--accent-red-soft)', color: 'var(--accent-primary)' }}
              >
                {data.space.currency}
              </span>
            </div>
            <div className="text-[11px] mt-0.5 truncate font-mono-num" style={{ color: 'var(--text-muted)' }}>
              @{data.user.username}
            </div>
          </button>
          {authEnabled && (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="btn-secondary w-full py-2 px-3 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              {lang === 'id' ? 'Keluar Akun' : 'Sign Out'}
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Cozy Command Bar */}
        <header
          className="glass-rail sticky top-0 z-30 border-b-2 border-[var(--border-hairline)] px-4 lg:px-6 pb-3 flex flex-wrap items-center gap-3"
          style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
        >
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="btn-secondary p-2 lg:hidden cursor-pointer"
            aria-label="Open menu"
          >
            <Menu className="h-4 w-4" />
          </button>

          {/* Live Natural-Language Quick Entry (FR-11) */}
          <form onSubmit={handleQuickSubmit} className="relative flex-1 min-w-[220px] max-w-2xl">
            <span
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--accent-primary)' }}
            >
              <KawaiiPawIcon className="h-4 w-4" />
            </span>
            <input
              ref={quickInputRef}
              type="text"
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              placeholder={dict.common.quickInputPlaceholder}
              className="input-field w-full pl-10 pr-24 py-2 text-sm !rounded-full"
            />
            <button
              type="submit"
              disabled={quickSaving || !quickText.trim()}
              className="btn-primary absolute right-1.5 top-1/2 -translate-y-1/2 px-3.5 py-1 text-xs inline-flex items-center gap-1 cursor-pointer"
            >
              <CornerDownLeft className="h-3 w-3" />
              {dict.common.recordNow}
            </button>

            {/* Real-time live parse confirmation pill */}
            {draft && (
              <div
                className="surface-panel animate-kawaii-pop absolute left-0 right-0 top-full mt-2 z-40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                style={{ boxShadow: 'var(--shadow-popover)' }}
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="font-mono-num font-extrabold"
                    style={{ color: draft.type === 'income' ? 'var(--accent-emerald)' : 'var(--accent-red)' }}
                  >
                    {draft.type === 'income' ? '+' : '-'}
                    {formatMoney(draft.amount, data.space.currency, lang)}
                  </span>
                  <span className="font-bold">{draft.note}</span>
                  <span
                    className="rounded-full px-2.5 py-0.5 font-bold"
                    style={{ background: 'var(--accent-red-soft)', color: 'var(--accent-primary)' }}
                  >
                    {draft.categoryName}
                  </span>
                  <span
                    className="rounded-full px-2.5 py-0.5 font-bold"
                    style={{ background: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
                  >
                    {draft.walletName}
                  </span>
                </div>
                <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>
                  {lang === 'id' ? 'Tekan Enter untuk simpan~' : 'Press Enter to save~'}
                </span>
              </div>
            )}
          </form>

          {/* Right Controls: Scan QRIS + Period Selector + Notifications + Lang + Theme */}
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => setQrisOpen(true)}
              className="btn-aqua px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              title="Scan & Bayar QRIS"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">QRIS</span>
            </button>
            <div
              className="hidden md:inline-flex rounded-full p-1"
              style={{ background: 'var(--bg-subtle)', border: '2px solid var(--border-hairline)' }}
            >
              {periods.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className="px-3 py-1 rounded-full text-xs font-extrabold transition-all cursor-pointer"
                  style={{
                    background: period === p ? 'var(--bg-surface-solid)' : 'transparent',
                    color: period === p ? 'var(--accent-primary)' : 'var(--text-muted)',
                    boxShadow: period === p ? '0 3px 10px rgba(154, 88, 74, 0.10)' : 'none',
                  }}
                >
                  {dict.periods[p]}
                </button>
              ))}
            </div>

            {/* Notification Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={async () => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next && unreadNotifs > 0) {
                    await api.markNotificationsRead();
                    void refresh();
                  }
                }}
                className="btn-secondary p-2 relative cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifs > 0 && (
                  <span
                    className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full text-[10px] font-bold flex items-center justify-center text-white"
                    style={{ backgroundColor: 'var(--accent-red)' }}
                  >
                    {unreadNotifs}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-full sm:mt-2 z-50 w-80 max-w-[calc(100vw-24px)] rounded-xl overflow-hidden"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                    boxShadow: 'var(--shadow-popover)',
                  }}
                >
                  <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between text-xs font-semibold">
                    <span>{lang === 'id' ? 'Notifikasi & Peringatan' : 'Alerts & Notifications'}</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="divide-y divide-[var(--border-hairline)] max-h-80 overflow-y-auto">
                    {data.notifications.length === 0 ? (
                      <div className="p-4 text-xs text-center" style={{ color: 'var(--text-muted)' }}>
                        {dict.common.noData}
                      </div>
                    ) : (
                      data.notifications.slice(0, 10).map((n) => (
                        <div key={n.id} className="p-3.5 space-y-1 text-xs">
                          <div className="font-semibold">{n.title}</div>
                          <p style={{ color: 'var(--text-secondary)' }}>{n.body}</p>
                          <div className="font-mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {formatDateTime(n.createdAt, lang)}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleToggleLang()}
              className="btn-secondary px-2.5 py-2 text-xs font-mono-num inline-flex items-center gap-1 cursor-pointer"
              title="Switch Language (ID / EN)"
            >
              <Globe className="h-3.5 w-3.5" />
              {lang.toUpperCase()}
            </button>

            <button
              type="button"
              onClick={() => {
                setPrivacyMode((prev) => {
                  const next = !prev;
                  localStorage.setItem('meo_privacy', next ? '1' : '0');
                  return next;
                });
              }}
              className="btn-secondary p-2 cursor-pointer"
              title={privacyMode ? 'Tampilkan Saldo' : 'Sembunyikan Saldo'}
              aria-label="Toggle privacy mode"
            >
              {privacyMode ? <EyeOff className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} /> : <Eye className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              className="btn-secondary p-2 cursor-pointer"
              aria-label="Toggle theme"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* In-App APK Update Available Banner */}
        {availableUpdate && (
          <div
            className="px-4 lg:px-6 py-2.5 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{ backgroundColor: 'var(--accent-emerald-soft)' }}
          >
            <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
              Pembaruan MeoWallet v{availableUpdate.versionName} tersedia!
            </span>
            <button
              type="button"
              disabled={updatingApk}
              onClick={() => void handleInAppUpdate()}
              className="btn-primary px-3 py-1 text-xs cursor-pointer"
            >
              {updatingApk ? 'Mengunduh APK...' : 'Perbarui Sekarang'}
            </button>
          </div>
        )}

        {/* 60-Second Undo Bar (!batal / FR-12) */}
        {data.undoAvailable && (
          <div
            className="px-4 lg:px-6 py-2 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{ backgroundColor: 'var(--accent-amber-soft)' }}
          >
            <span style={{ color: 'var(--text-primary)' }}>
              <strong>{lang === 'id' ? 'Aksi terakhir:' : 'Last action:'}</strong> {data.undoAvailable.summary}
            </span>
            <button
              type="button"
              onClick={() => void handleUndo()}
              className="btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              {dict.common.undo} (!batal)
            </button>
          </div>
        )}

        {/* Toast Notification */}
        {toast && (
          <div
            className="animate-kawaii-pop fixed top-20 left-1/2 -translate-x-1/2 lg:top-auto lg:left-auto lg:translate-x-0 lg:bottom-5 lg:right-5 z-50 rounded-full px-4 py-2.5 text-xs font-bold flex items-center gap-2 max-w-[calc(100vw-24px)]"
            style={{
              backgroundColor: 'var(--bg-surface-solid)',
              border: '2px solid var(--accent-primary)',
              boxShadow: 'var(--shadow-popover)',
            }}
          >
            <span style={{ color: 'var(--accent-primary)' }}>
              <KawaiiPawIcon className="h-3.5 w-3.5" />
            </span>
            <span>{toast}</span>
            <button type="button" onClick={() => setToast(null)} className="cursor-pointer" style={{ color: 'var(--text-muted)' }}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Active View Surface */}
        <main className="flex-1 p-4 pb-44 lg:p-6 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {tab === 'overview' && (
            <OverviewView
              data={data}
              isDark={dark}
              privacyMode={privacyMode}
              onDeleteTx={async (id) => {
                await api.deleteTransaction(id);
                await refresh(lang === 'id' ? `Transaksi #${id} dihapus.` : `Transaction #${id} deleted.`);
              }}
              onMarkBillPaid={async (id) => {
                await api.markReminderPaid(id, true);
                await refresh(lang === 'id' ? 'Tagihan ditandai lunas.' : 'Bill marked paid.');
              }}
              onNavigate={(next) => setTab(next)}
              onExportCsv={handleExportCsv}
            />
          )}

          {tab === 'transactions' && (
            <TransactionsView
              period={period}
              currency={data.space.currency}
              lang={lang}
              categories={data.categories}
              wallets={data.wallets}
              onChanged={(msg) => void refresh(msg)}
              onExportCsv={handleExportCsv}
            />
          )}

          {tab === 'budgets' && (
            <BudgetsView
              budgets={data.budgets}
              categories={data.categories}
              wallets={data.wallets}
              goals={data.goals ?? []}
              recurring={data.recurring ?? []}
              currency={data.space.currency}
              lang={lang}
              onChanged={(msg) => void refresh(msg)}
            />
          )}

          {tab === 'wallets' && (
            <WalletsBillsView
              wallets={data.wallets}
              reminders={data.reminders}
              transfers={data.transfers ?? []}
              debts={data.debts ?? []}
              currency={data.space.currency}
              lang={lang}
              privacyMode={privacyMode}
              onChanged={(msg) => void refresh(msg)}
            />
          )}

          {tab === 'settings' && (
            <SettingsAuditView
              user={data.user}
              space={data.space}
              categories={data.categories}
              wallets={data.wallets}
              onChanged={(msg) => void refresh(msg)}
              onExportCsv={handleExportCsv}
            />
          )}
        </main>

        {/* Mobile Liquid Glass FABs: Scan QRIS + Quick-Add */}
        <div className="lg:hidden fixed right-4 bottom-24 z-40 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => setQrisOpen(true)}
            aria-label="Scan QRIS"
            className="btn-aqua h-12 w-12 !rounded-full flex items-center justify-center cursor-pointer"
          >
            <QrCode className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              window.scrollTo({ top: 0, behavior: 'smooth' });
              setTimeout(() => quickInputRef.current?.focus(), 200);
            }}
            aria-label="Catat cepat"
            className="btn-primary h-12 w-12 !rounded-full flex items-center justify-center cursor-pointer"
          >
            <PenLine className="h-5 w-5" />
          </button>
        </div>

        <QrisScannerModal
          open={qrisOpen}
          onClose={() => setQrisOpen(false)}
          categories={data.categories}
          wallets={data.wallets}
          currency={data.space.currency}
          lang={lang}
          onRecorded={(msg) => void refresh(msg)}
        />

        {/* Mobile Floating Kawaii Bottom Navigation Dock */}
        <nav
          aria-label="Mobile Navigation"
          className="glass-dock lg:hidden fixed left-3 right-3 bottom-3 z-40 rounded-full px-2 py-1.5 flex items-center justify-around gap-1"
        >
          {(
            [
              { key: 'overview', label: lang === 'id' ? 'Beranda' : 'Home', icon: LayoutDashboard },
              { key: 'transactions', label: lang === 'id' ? 'Catat' : 'Bills', icon: ListOrdered },
              { key: 'budgets', label: lang === 'id' ? 'Budget' : 'Budget', icon: PieChart },
              { key: 'wallets', label: lang === 'id' ? 'Dompet' : 'Wallet', icon: WalletIcon },
              { key: 'settings', label: lang === 'id' ? 'Akun' : 'Me', icon: Settings },
            ] as Array<{ key: TabKey; label: string; icon: typeof LayoutDashboard }>
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setTab(item.key);
                  if (item.key === 'overview') {
                    void refresh(lang === 'id' ? 'Ringkasan diperbarui~' : 'Overview refreshed~');
                  } else {
                    void refresh();
                  }
                }}
                className="flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold transition-all cursor-pointer"
                style={{
                  background: active
                    ? 'linear-gradient(180deg, var(--accent-primary-end) 0%, var(--accent-primary) 100%)'
                    : 'transparent',
                  color: active ? '#ffffff' : 'var(--text-muted)',
                  boxShadow: active ? '0 6px 14px rgba(255, 107, 139, 0.32)' : 'none',
                }}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${item.key === 'overview' && refreshing ? 'animate-pulse' : ''}`}
                  style={{ color: active ? '#ffffff' : 'var(--text-muted)' }}
                />
                {active && <span className="font-kawaii">{item.label}</span>}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

import { AlertTriangle, Check, Copy, Download, Eye, EyeOff, RefreshCw, RotateCcw, Save, Shield, Smartphone, Trash2, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDateTime } from '../../shared/format';
import { t } from '../../shared/i18n';
import type { AuditLog, BankNotificationLog, Category, Currency, FinanceSpace, Language, UserProfile, Wallet } from '../../shared/types';
import { api } from '../api';
import { KawaiiCatEmptyState, KawaiiPawIcon } from './KawaiiArt';

interface Props {
  user: UserProfile;
  space: FinanceSpace;
  categories?: Category[];
  wallets?: Wallet[];
  onChanged: (toast?: string) => void;
  onExportCsv: () => void;
}

export function SettingsAuditView({ user, space, categories = [], wallets = [], onChanged, onExportCsv }: Props) {
  const lang = user.language;
  const dict = t(lang);

  const [displayName, setDisplayName] = useState(user.displayName);
  const [spaceName, setSpaceName] = useState(space.name);
  const [currency, setCurrency] = useState<Currency>(space.currency);
  const [timezone, setTimezone] = useState(user.timezone);
  const [language, setLanguage] = useState<Language>(user.language);

  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);

  // Auto-Capture Bank & E-Wallet Notification state
  const [webhookToken, setWebhookToken] = useState('');
  const [copied, setCopied] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [nativeStatus, setNativeStatus] = useState<{
    supported: boolean;
    permissionGranted: boolean;
    enabled: boolean;
    hasToken: boolean;
  } | null>(null);
  const [localApkVer, setLocalApkVer] = useState<{ versionCode: number; versionName: string } | null>(null);
  const [serverApkVer, setServerApkVer] = useState<{
    versionCode: number;
    versionName: string;
    downloadUrl: string;
    releaseNotes: string;
    apkAvailable: boolean;
    sizeBytes: number;
  } | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateStatusMsg, setUpdateStatusMsg] = useState<string | null>(null);
  const isAdmin = user.username === 'admin' || user.id === 1;
  const [adminOverview, setAdminOverview] = useState<{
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
  } | null>(null);

  const getNativeBridge = () =>
    (window as unknown as {
      Capacitor?: {
        Plugins?: {
          DuitBotBridge?: {
            getStatus: () => Promise<{ supported: boolean; permissionGranted: boolean; enabled: boolean; hasToken: boolean }>;
            configure: (opts: { serverUrl: string; token: string; enabled: boolean }) => Promise<{ ok: boolean }>;
            openNotificationAccessSettings: () => Promise<void>;
            getAppVersion?: () => Promise<{ versionCode: number; versionName: string }>;
            downloadAndInstallUpdate?: (opts: { url: string }) => Promise<{ ok: boolean; needsPermission?: boolean; message?: string }>;
          };
        };
      };
    }).Capacitor?.Plugins?.DuitBotBridge;

  const [audits, setAudits] = useState<AuditLog[]>([]);
  const [notifLogs, setNotifLogs] = useState<BankNotificationLog[]>([]);
  const [wipeConfirm, setWipeConfirm] = useState('');

  async function loadAudit() {
    setAudits(await api.getAuditLogs());
    setNotifLogs(await api.getBankNotificationLogs().catch(() => []));
  }

  useEffect(() => {
    void loadAudit();
    void api.getIntegrationConfig().then((cfg) => setWebhookToken(cfg.webhookToken));
    void api.getAppVersion().then(setServerApkVer).catch(() => null);
    if (isAdmin) {
      void api.getAdminUsers().then(setAdminOverview).catch(() => null);
    }
    const bridge = getNativeBridge();
    if (bridge) {
      void bridge.getStatus().then(setNativeStatus).catch(() => null);
      void bridge.getAppVersion?.().then(setLocalApkVer).catch(() => null);
    }
  }, [isAdmin]);

  async function handleCheckAndInstallUpdate() {
    setUpdateBusy(true);
    setUpdateStatusMsg(null);
    try {
      const latest = await api.getAppVersion();
      setServerApkVer(latest);
      const bridge = getNativeBridge();
      const fullUrl = `${window.location.origin}${latest.downloadUrl}`;

      if (!latest.apkAvailable) {
        setUpdateStatusMsg('File APK belum tersedia di server.');
        return;
      }

      if (bridge?.downloadAndInstallUpdate) {
        const local = localApkVer ?? (await bridge.getAppVersion?.()) ?? { versionCode: 1, versionName: '1.0' };
        setLocalApkVer(local);
        if (latest.versionCode <= local.versionCode) {
          setUpdateStatusMsg(`MeoWallet Anda sudah versi terbaru (v${local.versionName}).`);
          return;
        }
        setUpdateStatusMsg(`Mengunduh MeoWallet v${latest.versionName}...`);
        const res = await bridge.downloadAndInstallUpdate({ url: fullUrl });
        if (res.needsPermission && res.message) {
          setUpdateStatusMsg(res.message);
        } else {
          setUpdateStatusMsg('Installer Android terbuka — ketuk Update untuk menyelesaikan.');
        }
      } else {
        window.open(fullUrl, '_blank');
      }
    } catch (err) {
      setUpdateStatusMsg((err as Error).message);
    } finally {
      setUpdateBusy(false);
    }
  }

  async function handleEnableNativeAutoCapture() {
    const bridge = getNativeBridge();
    if (!bridge || !webhookToken) return;
    await bridge.configure({
      serverUrl: window.location.origin,
      token: webhookToken,
      enabled: true,
    });
    const st = await bridge.getStatus();
    setNativeStatus(st);
    if (!st.permissionGranted) {
      await bridge.openNotificationAccessSettings();
    } else {
      onChanged(lang === 'id' ? 'Auto-Catat Notifikasi Android aktif!' : 'Android Auto-Capture enabled!');
    }
  }

  async function handleTestSample(sample: { appName: string; title: string; text: string }) {
    const res = await api.testBankNotification(sample);
    if (res.recorded && res.transaction) {
      setTestResult(
        `Tercatat: ${res.transaction.type === 'income' ? '+' : '-'}Rp${res.transaction.amount.toLocaleString('id-ID')} (${res.transaction.walletName} · ${res.transaction.categoryName})`,
      );
      await loadAudit();
      onChanged(lang === 'id' ? 'Notifikasi bank berhasil dicatat otomatis!' : 'Bank notification auto-recorded!');
    } else {
      setTestResult(res.reason || 'Diabaikan.');
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    await api.updateSettings({
      displayName,
      spaceName,
      currency,
      timezone,
      language,
    });
    await loadAudit();
    onChanged(lang === 'id' ? 'Pengaturan berhasil disimpan.' : 'Settings saved.');
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwdMsg(null);
    try {
      await api.changePassword(curPwd, newPwd);
      setCurPwd('');
      setNewPwd('');
      setPwdMsg(lang === 'id' ? 'Password berhasil diperbarui.' : 'Password updated.');
    } catch (err) {
      setPwdMsg((err as Error).message);
    }
  }

  async function handleWipe(e: React.FormEvent) {
    e.preventDefault();
    if (wipeConfirm.trim().toUpperCase() !== 'KONFIRMASI') return;
    await api.wipeAllData('KONFIRMASI');
    setWipeConfirm('');
    await loadAudit();
    onChanged(lang === 'id' ? 'Seluruh data pribadi berhasil dihapus permanen.' : 'All personal data permanently wiped.');
  }

  async function handleReseed() {
    await api.reseedDemo();
    await loadAudit();
    onChanged(lang === 'id' ? 'Data contoh Rani berhasil dipulihkan.' : 'Demo dataset restored.');
  }

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold tracking-tight flex items-center gap-2 font-kawaii">
        <span
          className="h-8 w-8 rounded-2xl inline-flex items-center justify-center"
          style={{ backgroundColor: 'var(--accent-red-soft)', color: 'var(--accent-primary)' }}
        >
          <KawaiiPawIcon className="h-4 w-4" />
        </span>
        <span>{dict.nav.settings}</span>
      </h1>

      {/* Admin-Only MeoWallet Users Overview */}
      {isAdmin && adminOverview && (
        <section className="surface-panel p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4" style={{ color: 'var(--accent-red)' }} />
              <h2 className="text-sm font-extrabold">
                {lang === 'id' ? 'Statistik Pengguna MeoWallet (Admin)' : 'MeoWallet Users Overview (Admin)'}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <span
                className="rounded-full px-3 py-1 text-xs font-extrabold font-mono-num"
                style={{ backgroundColor: 'var(--accent-red-soft)', color: 'var(--accent-red)' }}
              >
                {adminOverview.totalUsers} {lang === 'id' ? 'Total Pengguna' : 'Total Users'}
              </span>
              <span
                className="rounded-full px-3 py-1 text-xs font-extrabold font-mono-num"
                style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
              >
                {adminOverview.activeLast7Days} {lang === 'id' ? 'Aktif 7 Hari' : 'Active 7d'}
              </span>
              <button
                type="button"
                onClick={() => void api.getAdminUsers().then(setAdminOverview)}
                className="btn-secondary p-1.5 cursor-pointer"
                title="Refresh"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-hairline)]" style={{ color: 'var(--text-muted)' }}>
                  <th className="py-2 pr-3 font-bold">Username</th>
                  <th className="py-2 pr-3 font-bold">{lang === 'id' ? 'Nama' : 'Name'}</th>
                  <th className="py-2 pr-3 font-bold text-right">{lang === 'id' ? 'Transaksi' : 'Tx'}</th>
                  <th className="py-2 font-bold text-right">{lang === 'id' ? 'Terdaftar' : 'Joined'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {adminOverview.users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2 pr-3 font-mono-num font-extrabold">@{u.username}</td>
                    <td className="py-2 pr-3 font-bold">{u.displayName}</td>
                    <td className="py-2 pr-3 text-right font-mono-num font-bold">{u.transactionCount}</td>
                    <td className="py-2 text-right font-mono-num" style={{ color: 'var(--text-muted)' }}>
                      {formatDateTime(u.createdAt, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Workspace Configuration (FR-03, FR-05, FR-06) */}
        <div className="xl:col-span-5 space-y-5">
          <form onSubmit={handleSaveSettings} className="surface-panel p-5 space-y-4">
            <h2 className="text-sm font-bold">
              {lang === 'id' ? 'Pengaturan Ruang Keuangan' : 'Finance Space Settings'}
            </h2>

            <div className="space-y-3">
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  {lang === 'id' ? 'Nama Pengguna' : 'Display Name'}
                </label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="input-field w-full px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  {lang === 'id' ? 'Nama Ruang Keuangan' : 'Space Name'}
                </label>
                <input
                  value={spaceName}
                  onChange={(e) => setSpaceName(e.target.value)}
                  className="input-field w-full px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                    {lang === 'id' ? 'Mata Uang' : 'Currency'}
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as Currency)}
                    className="input-field w-full px-3 py-2 text-sm"
                  >
                    <option value="IDR">IDR (Rupiah)</option>
                    <option value="USD">USD ($)</option>
                    <option value="SGD">SGD (S$)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                    {lang === 'id' ? 'Bahasa' : 'Language'}
                  </label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as Language)}
                    className="input-field w-full px-3 py-2 text-sm"
                  >
                    <option value="id">Bahasa Indonesia</option>
                    <option value="en">English</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                  {lang === 'id' ? 'Zona Waktu' : 'Timezone'}
                </label>
                <input
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="input-field w-full px-3 py-2 text-sm font-mono-num"
                />
              </div>
            </div>

            <button type="submit" className="btn-primary w-full py-2.5 text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer">
              <Save className="h-4 w-4" />
              {dict.common.save}
            </button>
          </form>

          {/* Change Account Password */}
          <form onSubmit={handleChangePassword} className="surface-panel p-5 space-y-3">
            <h2 className="text-sm font-semibold">
              {lang === 'id' ? `Ganti Password (@${user.username})` : `Change Password (@${user.username})`}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="relative">
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={curPwd}
                  onChange={(e) => setCurPwd(e.target.value)}
                  placeholder={lang === 'id' ? 'Password saat ini' : 'Current password'}
                  required
                  className="input-field w-full pl-3 pr-9 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  aria-label={showPwd ? 'Sembunyikan sandi' : 'Lihat sandi'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  placeholder={lang === 'id' ? 'Password baru (min 6)' : 'New password (min 6)'}
                  required
                  className="input-field w-full pl-3 pr-9 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  aria-label={showPwd ? 'Sembunyikan sandi' : 'Lihat sandi'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            {pwdMsg && <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>{pwdMsg}</div>}
            <button type="submit" className="btn-secondary px-3.5 py-1.5 text-xs cursor-pointer">
              {lang === 'id' ? 'Perbarui Password' : 'Update Password'}
            </button>
          </form>

          {/* Auto-Capture Bank & E-Wallet Notifications */}
          <section className="surface-panel p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4" style={{ color: 'var(--accent-emerald)' }} />
                <h2 className="text-sm font-semibold">
                  {lang === 'id' ? 'Auto-Catat Bank & E-Wallet' : 'Auto-Capture Bank & E-Wallet'}
                </h2>
              </div>
              <span
                className="text-[11px] px-2 py-0.5 rounded font-medium"
                style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
              >
                11 Bank & E-Wallet
              </span>
            </div>

            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {lang === 'id'
                ? 'Baca notifikasi transaksi masuk/keluar secara otomatis dari BCA, Mandiri, BRI, BNI, Jago, SeaBank, GoPay, OVO, DANA, ShopeePay, dan LinkAja tanpa perlu login m-banking. OTP & promo otomatis diabaikan.'
                : 'Automatically captures incoming/outgoing notifications from Indonesian banks & e-wallets without storing banking credentials. OTPs and promos are ignored.'}
            </p>

            {/* Native APK One-Tap Setup (shown when running inside DuitBot.apk) */}
            {nativeStatus?.supported && (
              <div
                className="rounded-lg p-3.5 space-y-2.5"
                style={{ backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border-hairline)' }}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">MeoWallet APK Listener</span>
                  <span
                    className="font-mono-num font-semibold"
                    style={{
                      color:
                        nativeStatus.permissionGranted && nativeStatus.enabled
                          ? 'var(--accent-emerald)'
                          : 'var(--accent-amber)',
                    }}
                  >
                    {nativeStatus.permissionGranted && nativeStatus.enabled
                      ? 'Aktif'
                      : nativeStatus.permissionGranted
                        ? 'Izin OK · Belum Aktif'
                        : 'Perlu Izin Notifikasi'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleEnableNativeAutoCapture()}
                    className="btn-primary px-3 py-1.5 text-xs cursor-pointer"
                  >
                    {nativeStatus.permissionGranted
                      ? 'Aktifkan & Sinkronkan Token ke HP'
                      : 'Aktifkan & Buka Izin Notifikasi Android'}
                  </button>
                </div>
              </div>
            )}

            {/* Personal Webhook URL & API Token */}
            <div className="space-y-2 text-xs">
              <div>
                <div className="mb-1" style={{ color: 'var(--text-muted)' }}>Webhook Endpoint (POST JSON)</div>
                <code
                  className="block rounded px-2.5 py-1.5 font-mono-num text-[11px] break-all"
                  style={{ backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border-hairline)' }}
                >
                  {window.location.origin}/api/integrations/notification
                </code>
              </div>

              <div>
                <div className="mb-1" style={{ color: 'var(--text-muted)' }}>Personal API Token (Bearer)</div>
                <div className="flex items-center gap-1.5">
                  <code
                    className="flex-1 rounded px-2.5 py-1.5 font-mono-num text-[11px] truncate"
                    style={{ backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border-hairline)' }}
                  >
                    {webhookToken || '...'}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(webhookToken);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="btn-secondary p-1.5 cursor-pointer"
                    title="Copy token"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" style={{ color: 'var(--accent-emerald)' }} /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await api.rotateWebhookToken();
                      setWebhookToken(res.webhookToken);
                      onChanged(lang === 'id' ? 'API Token baru dibuat.' : 'New API token generated.');
                    }}
                    className="btn-secondary p-1.5 cursor-pointer"
                    title="Reset token"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Instant Parser Simulator */}
            <div className="space-y-2 pt-1">
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                {lang === 'id' ? 'Uji Simulasi Notifikasi Bank:' : 'Test Sample Bank Notifications:'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    void handleTestSample({
                      appName: 'GoPay',
                      title: 'Pembayaran QRIS Berhasil',
                      text: 'Pembayaran QRIS Rp 25.000 di Kopi Kenangan berhasil.',
                    })
                  }
                  className="btn-secondary px-2.5 py-1 text-[11px] cursor-pointer"
                >
                  QRIS GoPay -25rb
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleTestSample({
                      appName: 'myBCA',
                      title: 'Transfer Masuk BCA',
                      text: 'Uang masuk Rp 1.500.000 dari Klien Desain berhasil diterima.',
                    })
                  }
                  className="btn-secondary px-2.5 py-1 text-[11px] cursor-pointer"
                >
                  BCA Masuk +1.5jt
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleTestSample({
                      appName: 'DANA',
                      title: 'Promo Cashback 50%',
                      text: 'Klaim voucher diskon s/d Rp 50.000 sekarang!',
                    })
                  }
                  className="btn-secondary px-2.5 py-1 text-[11px] cursor-pointer"
                >
                  Tes Filter Promo
                </button>
              </div>
              {testResult && (
                <div
                  className="rounded px-2.5 py-1.5 text-xs font-mono-num"
                  style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
                >
                  {testResult}
                </div>
              )}
            </div>
          </section>

          {/* In-App APK Update Card */}
          <section className="surface-panel p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Download className="h-4 w-4" style={{ color: 'var(--accent-red)' }} />
                <h2 className="text-sm font-semibold">
                  {lang === 'id' ? 'Pembaruan Aplikasi (APK)' : 'App Updates (APK)'}
                </h2>
              </div>
              <span
                className="text-[11px] font-mono-num px-2 py-0.5 rounded font-bold"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
              >
                {localApkVer ? `v${localApkVer.versionName}` : serverApkVer ? `v${serverApkVer.versionName}` : 'Web'}
              </span>
            </div>

            {serverApkVer && (
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                <strong>Versi terbaru di server: v{serverApkVer.versionName}</strong>
                {serverApkVer.sizeBytes > 0 && ` (${(serverApkVer.sizeBytes / 1024 / 1024).toFixed(2)} MB)`}
                {' — '}
                {serverApkVer.releaseNotes}
              </p>
            )}

            {updateStatusMsg && (
              <div
                className="rounded-lg px-3 py-2 text-xs font-bold"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
              >
                {updateStatusMsg}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={updateBusy}
                onClick={() => void handleCheckAndInstallUpdate()}
                className="btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                {updateBusy
                  ? 'Memeriksa / Mengunduh...'
                  : localApkVer
                    ? serverApkVer && serverApkVer.versionCode > localApkVer.versionCode
                      ? `Perbarui ke v${serverApkVer.versionName}`
                      : 'Cek Pembaruan Aplikasi'
                    : 'Unduh MeoWallet.apk'}
              </button>
            </div>
          </section>

          {/* Privacy & Data Controls (FR-42 & Section 7.2) */}
          <section className="surface-panel p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4" style={{ color: 'var(--accent-emerald)' }} />
              <h2 className="text-sm font-semibold">
                {lang === 'id' ? 'Privasi & Kendali Data (FR-42)' : 'Privacy & Data Controls (FR-42)'}
              </h2>
            </div>

            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {lang === 'id'
                ? 'Seluruh data disimpan secara lokal di database SQLite milik Anda. MeoWallet tidak memindahkan uang dan tidak pernah menyimpan kredensial internet banking. Anda bebas mengekspor atau menghapus seluruh data kapan saja.'
                : 'All data is stored locally in your SQLite database. MeoWallet never moves funds or stores banking credentials. You may export or permanently erase all data anytime.'}
            </p>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onExportCsv}
                className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                {dict.common.exportCsv}
              </button>
              <button
                type="button"
                onClick={() => void handleReseed()}
                className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {lang === 'id' ? 'Pulihkan Data Contoh' : 'Restore Demo Data'}
              </button>
            </div>

            <form
              onSubmit={handleWipe}
              className="rounded-lg p-3.5 space-y-2.5"
              style={{ backgroundColor: 'var(--accent-red-soft)', border: '1px solid rgba(239,68,68,0.28)' }}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--accent-red)' }}>
                <AlertTriangle className="h-3.5 w-3.5" />
                {lang === 'id' ? 'Hapus Permanen (/hapus-data)' : 'Permanent Wipe (/hapus-data)'}
              </div>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {lang === 'id'
                  ? 'Ketik KONFIRMASI untuk menghapus seluruh transaksi, anggaran, dan pengingat tagihan.'
                  : 'Type KONFIRMASI to permanently erase all transactions, budgets, and bill reminders.'}
              </p>
              <div className="flex gap-2">
                <input
                  value={wipeConfirm}
                  onChange={(e) => setWipeConfirm(e.target.value)}
                  placeholder="KONFIRMASI"
                  className="input-field flex-1 px-3 py-1.5 text-xs font-mono-num"
                />
                <button
                  type="submit"
                  disabled={wipeConfirm.trim().toUpperCase() !== 'KONFIRMASI'}
                  className="btn-danger px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {lang === 'id' ? 'Hapus Semua' : 'Wipe All'}
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Right Column: Bank Notification Auto-Capture Logs + Audit Log Trail */}
        <div className="xl:col-span-7 space-y-5">
          <section className="surface-panel overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <h2 className="text-sm font-bold">
                {lang === 'id' ? 'Log Notifikasi Bank (Auto-Catat Debug)' : 'Bank Notification Logs (Auto-Capture)'}
              </h2>
              <button
                type="button"
                onClick={() => void loadAudit()}
                className="btn-secondary p-1.5 cursor-pointer"
                title="Refresh logs"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="divide-y divide-[var(--border-hairline)] overflow-y-auto max-h-[300px]">
              {notifLogs.length === 0 ? (
                <KawaiiCatEmptyState
                  title={lang === 'id' ? 'Belum ada log notifikasi bank~' : 'No bank notification logs yet~'}
                  subtitle={
                    lang === 'id'
                      ? 'Setiap notifikasi bank yang diterima HP akan tercatat di sini (tercatat, duplikat, atau terabaikan).'
                      : 'Every bank notification forwarded from your phone will appear here.'
                  }
                />
              ) : (
                notifLogs.map((nl) => {
                  const statusColor =
                    nl.status === 'recorded'
                      ? 'var(--accent-emerald)'
                      : nl.status === 'duplicate'
                        ? 'var(--accent-amber)'
                        : 'var(--accent-red)';
                  const statusBg =
                    nl.status === 'recorded'
                      ? 'var(--accent-emerald-soft)'
                      : nl.status === 'duplicate'
                        ? 'var(--accent-amber-soft)'
                        : 'var(--accent-red-soft)';
                  return (
                    <div key={nl.id} className="px-5 py-3 space-y-1 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase"
                            style={{ backgroundColor: statusBg, color: statusColor }}
                          >
                            {nl.status}
                          </span>
                          <span className="font-extrabold">{nl.providerName}</span>
                          {nl.title && <span style={{ color: 'var(--text-secondary)' }}>· {nl.title}</span>}
                        </div>
                        <span className="font-mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {formatDateTime(nl.createdAt, lang)}
                        </span>
                      </div>
                      {nl.text && (
                        <p className="text-xs break-words" style={{ color: 'var(--text-primary)' }}>
                          {nl.text}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                          {nl.reason}
                        </span>
                        {nl.status === 'ignored' && categories.length > 0 && wallets.length > 0 && (
                          <button
                            type="button"
                            onClick={async () => {
                              const match = (nl.text || nl.title).match(/(\d{1,3}(?:[.,]\d{3})+|\d+)/);
                              const amt = match ? Number(match[1].replace(/[.,]/g, '')) : 0;
                              if (!amt) {
                                onChanged('Nominal tidak ditemukan di teks notifikasi.');
                                return;
                              }
                              const isInc = /masuk|terima|received|kredit/i.test(`${nl.title} ${nl.text}`);
                              const txType = isInc ? 'income' : 'expense';
                              const cat = categories.find((c) => !c.archived && c.type === txType) ?? categories[0];
                              const wal =
                                wallets.find((w) => w.name.toLowerCase().includes(nl.providerName.toLowerCase())) ??
                                wallets[0];
                              await api.createTransaction({
                                type: txType,
                                amount: amt,
                                categoryId: cat.id,
                                walletId: wal.id,
                                note: `[Manual ${nl.providerName}] ${(nl.text || nl.title).slice(0, 120)}`,
                              });
                              onChanged(`Dicatat manual: ${txType === 'income' ? '+' : '-'}Rp${amt.toLocaleString('id-ID')}`);
                            }}
                            className="btn-secondary px-2.5 py-0.5 text-[11px] cursor-pointer"
                          >
                            {lang === 'id' ? 'Catat Manual' : 'Record Manually'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Audit Log Trail (FR-12 & Section 8) */}
          <section className="surface-panel overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {lang === 'id' ? 'Riwayat Audit Transaksi & Anggaran' : 'Transaction & Budget Audit Log'}
              </h2>
              <span className="text-xs font-mono-num" style={{ color: 'var(--text-muted)' }}>
                {audits.length} entries
              </span>
            </div>

            <div className="divide-y divide-[var(--border-hairline)] overflow-y-auto max-h-[420px]">
              {audits.length === 0 ? (
                <KawaiiCatEmptyState
                  title={lang === 'id' ? 'Belum ada catatan audit~' : 'No audit logs yet~'}
                  subtitle={
                    lang === 'id'
                      ? 'Semua perubahan transaksi & anggaran akan tercatat rapi di sini.'
                      : 'All transaction and budget changes will appear neatly here.'
                  }
                />
              ) : (
                audits.map((log) => (
                  <div key={log.id} className="px-5 py-3 flex items-start justify-between gap-4 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="font-mono-num px-1.5 py-0.5 rounded text-[11px] font-medium"
                          style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--accent-discord)' }}
                        >
                          {log.action}
                        </span>
                        <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                          {log.summary}
                        </span>
                      </div>
                    </div>
                    <span className="font-mono-num shrink-0" style={{ color: 'var(--text-muted)' }}>
                      {formatDateTime(log.createdAt, lang)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

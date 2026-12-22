import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CheckCircle2, ExternalLink, Image as ImageIcon, QrCode, RefreshCw, Sparkles, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { formatMoney } from '../../shared/format';
import { INDONESIAN_PAYMENT_APPS, type ParsedQris, parseQrisPayload, type PaymentAppOption } from '../../shared/qrisParser';
import type { Category, Currency, Language, Wallet } from '../../shared/types';
import { api } from '../api';
import { KawaiiSleepingCat } from './KawaiiArt';

interface Props {
  open: boolean;
  onClose: () => void;
  categories: Category[];
  wallets: Wallet[];
  currency: Currency;
  lang: Language;
  onRecorded: (toast: string) => void;
}

// Sample valid dynamic EMVCo QRIS for instant testing
const SAMPLE_QRIS =
  '00020101021226370014ID.CO.QRIS.WWW0215ID10200300400505204581253033605405250005802ID5913KOPI KENANGAN6007JAKARTA6304ABCD';

export function QrisScannerModal({ open, onClose, categories, wallets, currency, lang, onRecorded }: Props) {
  const readerId = useId().replace(/:/g, '');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedQris | null>(null);

  const expenseCategories = categories.filter((c) => !c.archived && c.type === 'expense');
  const [amountInput, setAmountInput] = useState('');
  const [categoryId, setCategoryId] = useState<number>(expenseCategories[0]?.id ?? categories[0]?.id ?? 1);
  const [walletId, setWalletId] = useState<number>(wallets[0]?.id ?? 1);
  const [noteInput, setNoteInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [launchFeedback, setLaunchFeedback] = useState<string | null>(null);

  const getNativeBridge = () =>
    (window as unknown as {
      Capacitor?: {
        Plugins?: {
          DuitBotBridge?: {
            launchApp: (opts: { packages: string[] }) => Promise<{ launched: boolean; packageName?: string }>;
          };
        };
      };
    }).Capacitor?.Plugins?.DuitBotBridge;

  async function stopCamera() {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        scannerRef.current.clear();
      } catch {
        // ignore stop errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  }

  function handleDecodedText(decoded: string) {
    const qris = parseQrisPayload(decoded);
    if (!qris) {
      setScanError(
        lang === 'id'
          ? 'QR terbaca bukan kode QRIS pembayaran standar. Coba scan QRIS kasir atau pilih foto QRIS.'
          : 'Scanned QR is not a standard EMVCo QRIS payment code.',
      );
      return;
    }

    void stopCamera();
    setScanError(null);
    setLaunchFeedback(null);
    setParsed(qris);
    setAmountInput(qris.amount ? String(qris.amount) : '');
    const label = qris.merchantCity ? `QRIS ${qris.merchantName} (${qris.merchantCity})` : `QRIS ${qris.merchantName}`;
    setNoteInput(label);

    // Auto-suggest category from merchant name
    const lower = qris.merchantName.toLowerCase();
    const matchCat =
      expenseCategories.find((c) => {
        if (/kopi|cafe|resto|warteg|makan|bakery|boba|mie|ayam|bakso|padang|sushi/.test(lower)) {
          return /makan|minum|food/i.test(c.name);
        }
        if (/indomaret|alfamart|supermarket|mart|store|shop|toko/.test(lower)) {
          return /belanja|shop/i.test(c.name);
        }
        if (/pertamina|shell|spbu|parkir|grab|gojek|kereta/.test(lower)) {
          return /transport/i.test(c.name);
        }
        if (/apotek|kimia farma|klinik|rs |dokter/.test(lower)) {
          return /kesehatan|health/i.test(c.name);
        }
        return false;
      }) ?? expenseCategories[0];
    if (matchCat) setCategoryId(matchCat.id);
  }

  async function startCamera() {
    setScanError(null);
    await stopCamera();
    try {
      const qr = new Html5Qrcode(readerId);
      scannerRef.current = qr;
      await qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => handleDecodedText(decodedText),
        () => {
          // ignore per-frame decode misses
        },
      );
      setCameraActive(true);
    } catch (err) {
      setCameraActive(false);
      setScanError(
        lang === 'id'
          ? `Kamera belum tersedia (${(err as Error).message || 'izin ditolak'}). Anda tetap bisa pilih Foto QRIS dari galeri!`
          : `Camera unavailable. You can still upload a QRIS image from gallery.`,
      );
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError(null);
    await stopCamera();
    try {
      const qr = new Html5Qrcode(readerId);
      const decoded = await qr.scanFile(file, false);
      qr.clear();
      handleDecodedText(decoded);
    } catch {
      setScanError(
        lang === 'id'
          ? 'Kode QRIS tidak terdeteksi di gambar tersebut. Pastikan gambar QRIS jelas.'
          : 'No QRIS code detected in the selected image.',
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  useEffect(() => {
    if (!open) {
      void stopCamera();
      setParsed(null);
      setScanError(null);
      setLaunchFeedback(null);
      return;
    }
    const timer = window.setTimeout(() => {
      if (!parsed) void startCamera();
    }, 150);
    return () => {
      window.clearTimeout(timer);
      void stopCamera();
    };
  }, [open]);

  async function handleLaunchPaymentApp(app: PaymentAppOption) {
    // Auto-select matching wallet if user has one
    const matchingWallet = wallets.find((w) => w.name.toLowerCase().includes(app.walletKeyword));
    if (matchingWallet) setWalletId(matchingWallet.id);

    const bridge = getNativeBridge();
    if (bridge) {
      try {
        const res = await bridge.launchApp({ packages: app.packages });
        if (res.launched) {
          setLaunchFeedback(
            lang === 'id'
              ? `Membuka ${app.name}... Setelah bayar, notifikasi transaksi akan otomatis tercatat oleh MeoWallet!`
              : `Opening ${app.name}...`,
          );
          return;
        }
        setLaunchFeedback(
          lang === 'id'
            ? `Aplikasi ${app.name} belum terpasang di HP ini.`
            : `${app.name} is not installed on this device.`,
        );
        return;
      } catch {
        // fallback message below
      }
    }

    setLaunchFeedback(
      lang === 'id'
        ? `Dompet dipilih: ${app.name}. Buka ${app.name} di HP Anda untuk menyelesaikan pembayaran QRIS.`
        : `Selected ${app.name}. Open ${app.name} on your phone to complete payment.`,
    );
  }

  async function handleRecordNow(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(amountInput.replace(/[^\d]/g, ''));
    if (!amt || amt <= 0 || saving) return;
    setSaving(true);
    try {
      await api.createTransaction({
        type: 'expense',
        amount: amt,
        categoryId,
        walletId,
        note: noteInput.trim() || `QRIS ${parsed?.merchantName ?? 'Merchant'}`,
      });
      onRecorded(
        lang === 'id'
          ? `Pengeluaran QRIS -${formatMoney(amt, currency, lang)} tercatat!`
          : `QRIS expense -${formatMoney(amt, currency, lang)} recorded!`,
      );
      onClose();
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="surface-panel animate-kawaii-pop relative w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-[30px] sm:rounded-[30px] p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-surface-solid)' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              className="h-10 w-10 rounded-2xl flex items-center justify-center text-white shadow-sm"
              style={{
                background: 'linear-gradient(180deg, var(--accent-aqua) 0%, var(--accent-aqua-end) 100%)',
              }}
            >
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight font-kawaii">
                {lang === 'id' ? 'Scan & Bayar QRIS' : 'Scan & Pay QRIS'}
              </h2>
              <p className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
                {lang === 'id' ? 'Meo bantu baca merchant & buka e-wallet~' : 'Meo reads merchant & launches e-wallet~'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <KawaiiSleepingCat className="h-8 w-14 hidden sm:block" />
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Hidden/Live Scanner Mount */}
        {!parsed && (
          <div className="space-y-3">
            <div
              className="relative rounded-2xl overflow-hidden border-[1.5px] border-[var(--border-hairline)] min-h-[240px] flex items-center justify-center"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              <div id={readerId} className="w-full" />
              {!cameraActive && !scanError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                  <Camera className="h-6 w-6" />
                  <span>{lang === 'id' ? 'Menyalakan kamera QRIS...' : 'Starting camera...'}</span>
                </div>
              )}
            </div>

            {scanError && (
              <div
                className="rounded-xl px-3 py-2 text-xs font-bold"
                style={{ backgroundColor: 'var(--accent-red-soft)', color: 'var(--accent-red)' }}
              >
                {scanError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileSelect}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="btn-secondary py-2.5 px-3 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ImageIcon className="h-4 w-4" />
                {lang === 'id' ? 'Pilih Foto QRIS' : 'Pick QRIS Image'}
              </button>
              <button
                type="button"
                onClick={() => handleDecodedText(SAMPLE_QRIS)}
                className="btn-secondary py-2.5 px-3 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="h-4 w-4" style={{ color: 'var(--accent-red)' }} />
                {lang === 'id' ? 'Coba QRIS Contoh' : 'Try Sample QRIS'}
              </button>
            </div>
          </div>
        )}

        {/* Decoded QRIS Result + Quick-Launch E-Wallets + Record Form */}
        {parsed && (
          <form onSubmit={handleRecordNow} className="space-y-4">
            <div
              className="rounded-2xl p-3.5 space-y-1"
              style={{ backgroundColor: 'var(--bg-header-cream)', border: '1.5px solid var(--border-hairline)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold" style={{ color: 'var(--accent-emerald)' }}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {parsed.isDynamic ? 'QRIS Dinamis' : 'QRIS Statis'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setParsed(null);
                    setLaunchFeedback(null);
                    setTimeout(() => void startCamera(), 100);
                  }}
                  className="text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer hover:underline"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <RefreshCw className="h-3 w-3" />
                  {lang === 'id' ? 'Scan Ulang' : 'Rescan'}
                </button>
              </div>
              <div className="text-base font-black tracking-tight">{parsed.merchantName}</div>
              {parsed.merchantCity && (
                <div className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                  {parsed.merchantCity} · {parsed.countryCode}
                </div>
              )}
            </div>

            {/* Quick-Launch Indonesian E-Wallet / Mobile Banking */}
            <div className="space-y-2">
              <div className="text-xs font-extrabold" style={{ color: 'var(--text-secondary)' }}>
                {lang === 'id' ? '1. Buka Aplikasi Bayar (Quick-Launch):' : '1. Launch Payment App:'}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {INDONESIAN_PAYMENT_APPS.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => void handleLaunchPaymentApp(app)}
                    className="rounded-xl px-2 py-2 text-[11px] font-extrabold flex items-center justify-center gap-1 cursor-pointer transition-transform active:scale-95"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1.5px solid var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: app.color }} />
                    <span className="truncate">{app.name}</span>
                    <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-60" />
                  </button>
                ))}
              </div>
              {launchFeedback && (
                <div
                  className="rounded-xl px-3 py-2 text-[11px] font-bold"
                  style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
                >
                  {launchFeedback}
                </div>
              )}
            </div>

            {/* Optional Immediate Manual Record */}
            <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
              <div className="text-xs font-extrabold" style={{ color: 'var(--text-secondary)' }}>
                {lang === 'id' ? '2. Catat Manual Sekarang (opsional jika Auto-Catat nonaktif):' : '2. Record Now (optional):'}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--text-muted)' }}>
                    Nominal ({currency})
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="25000"
                    required
                    className="input-field w-full px-3 py-2 text-sm font-mono-num font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--text-muted)' }}>
                    {lang === 'id' ? 'Dompet' : 'Wallet'}
                  </label>
                  <select
                    value={walletId}
                    onChange={(e) => setWalletId(Number(e.target.value))}
                    className="input-field w-full px-2.5 py-2 text-xs font-bold"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--text-muted)' }}>
                    {lang === 'id' ? 'Kategori' : 'Category'}
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(Number(e.target.value))}
                    className="input-field w-full px-2.5 py-2 text-xs font-bold"
                  >
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1" style={{ color: 'var(--text-muted)' }}>
                    {lang === 'id' ? 'Catatan' : 'Note'}
                  </label>
                  <input
                    type="text"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    className="input-field w-full px-3 py-2 text-xs font-bold"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving || !amountInput.trim()}
                className="btn-primary w-full py-2.5 text-sm cursor-pointer"
              >
                {saving ? 'Menyimpan...' : lang === 'id' ? 'Catat Pengeluaran QRIS' : 'Record QRIS Expense'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

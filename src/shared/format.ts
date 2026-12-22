import type { Currency, Language } from './types.js';

export function formatMoney(amount: number, currency: Currency = 'IDR', lang: Language = 'id'): string {
  const abs = Math.abs(Math.round(amount));
  const sign = amount < 0 ? '-' : '';
  if (currency === 'IDR') {
    const formatted = abs.toLocaleString('id-ID');
    return `${sign}Rp${formatted}`;
  }
  if (currency === 'USD') {
    return `${sign}$${abs.toLocaleString('en-US')}`;
  }
  return `${sign}S$${abs.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')}`;
}

export function formatCompactMoney(amount: number, currency: Currency = 'IDR'): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  const prefix = currency === 'IDR' ? 'Rp' : currency === 'USD' ? '$' : 'S$';
  if (abs >= 1_000_000_000) return `${sign}${prefix}${(abs / 1_000_000_000).toFixed(1)}M`;
  if (abs >= 1_000_000) return `${sign}${prefix}${(abs / 1_000_000).toFixed(1)}jt`;
  if (abs >= 1_000) return `${sign}${prefix}${Math.round(abs / 1_000)}rb`;
  return `${sign}${prefix}${abs}`;
}

export function formatShortDate(iso: string, lang: Language = 'id'): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatDateTime(iso: string, lang: Language = 'id'): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function currentYearMonth(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

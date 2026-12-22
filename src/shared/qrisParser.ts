export interface ParsedQris {
  raw: string;
  merchantName: string;
  merchantCity: string;
  amount: number | null;
  isDynamic: boolean;
  countryCode: string;
  acquirerHint: string | null;
}

/**
 * Parse EMVCo TLV (Tag-Length-Value) string used by Indonesian QRIS.
 */
function parseTlv(input: string): Map<string, string> {
  const result = new Map<string, string>();
  let idx = 0;
  while (idx + 4 <= input.length) {
    const tag = input.slice(idx, idx + 2);
    const lenStr = input.slice(idx + 2, idx + 4);
    const len = Number(lenStr);
    if (!/^\d{2}$/.test(tag) || !Number.isInteger(len) || len < 0 || idx + 4 + len > input.length) {
      break;
    }
    const value = input.slice(idx + 4, idx + 4 + len);
    result.set(tag, value);
    idx += 4 + len;
  }
  return result;
}

/**
 * Decode an Indonesian EMVCo QRIS payload into Merchant Name, City, and Amount.
 * Returns null if the scanned QR code is not a valid EMVCo / QRIS payload.
 */
export function parseQrisPayload(rawInput: string): ParsedQris | null {
  const raw = rawInput.trim();
  if (!raw.startsWith('000201')) return null;

  const root = parseTlv(raw);
  const merchantName = (root.get('59') || '').trim();
  if (!merchantName) return null;

  const merchantCity = (root.get('60') || '').trim();
  const countryCode = (root.get('58') || 'ID').trim();
  const pointOfInit = root.get('01') || '11'; // 11 = static, 12 = dynamic
  const rawAmount = root.get('54');
  let amount: number | null = null;
  if (rawAmount) {
    const num = Number(rawAmount);
    if (Number.isFinite(num) && num > 0) {
      amount = Math.round(num);
    }
  }

  let acquirerHint: string | null = null;
  for (let tagNum = 26; tagNum <= 51; tagNum++) {
    const val = root.get(String(tagNum));
    if (val) {
      const sub = parseTlv(val);
      const gui = sub.get('00');
      if (gui) {
        acquirerHint = gui;
        break;
      }
    }
  }

  return {
    raw,
    merchantName,
    merchantCity,
    amount,
    isDynamic: pointOfInit === '12' || amount !== null,
    countryCode,
    acquirerHint,
  };
}

export interface PaymentAppOption {
  id: string;
  name: string;
  walletKeyword: string;
  packages: string[];
  color: string;
}

export const INDONESIAN_PAYMENT_APPS: PaymentAppOption[] = [
  { id: 'gopay', name: 'GoPay', walletKeyword: 'gopay', packages: ['com.gojek.gopay', 'com.gojek.app'], color: '#00AA13' },
  { id: 'dana', name: 'DANA', walletKeyword: 'dana', packages: ['id.dana'], color: '#118EEA' },
  { id: 'ovo', name: 'OVO', walletKeyword: 'ovo', packages: ['ovo.id'], color: '#4C3494' },
  { id: 'shopeepay', name: 'ShopeePay', walletKeyword: 'shopeepay', packages: ['com.shopeepay.id', 'com.shopee.id'], color: '#EE4D2D' },
  { id: 'bca', name: 'myBCA / BCA', walletKeyword: 'bca', packages: ['com.bca.mybca.omni.android', 'com.bca'], color: '#0060AF' },
  { id: 'mandiri', name: "Livin' Mandiri", walletKeyword: 'mandiri', packages: ['id.bmri.livin'], color: '#003D79' },
  { id: 'bri', name: 'BRImo', walletKeyword: 'bri', packages: ['id.co.bri.brimo'], color: '#00529C' },
  { id: 'seabank', name: 'SeaBank', walletKeyword: 'seabank', packages: ['id.co.bankbkemobile.digitalbank'], color: '#FF6B00' },
  { id: 'jago', name: 'Bank Jago', walletKeyword: 'jago', packages: ['com.jago.digitalbanking'], color: '#F59E0B' },
];

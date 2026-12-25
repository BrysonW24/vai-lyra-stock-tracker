import { formatCurrency, formatNumber, formatWholeCurrency } from '@/lib/format';

/**
 * Money with its currency named, so a US dollar amount never reads as the reader's own dollars:
 * "US$1,000.00", "A$27.50", "£70.00", or the figure with "(currency not known)" when Lyra cannot
 * name the currency (London's pence, say). A minus sign goes in front: "-US$5.00".
 */
export function moneyNamed(value: number, currency: string | null | undefined): string {
  if (!Number.isFinite(value)) return '-';
  const sign = value < 0 ? '-' : '';
  const size = Math.abs(value);
  if (!currency || !/^[A-Z]{3}$/.test(currency)) return `${sign}${formatNumber(size, 2)} (currency not known)`;
  const plain = formatCurrency(size, currency);
  return `${sign}${currency === 'USD' ? `US${plain}` : plain}`;
}

/** The same to the whole unit: "US$5,200", "-A$27". */
export function wholeMoneyNamed(value: number, currency: string | null | undefined): string {
  if (!Number.isFinite(value)) return '-';
  if (!currency || !/^[A-Z]{3}$/.test(currency)) return `${formatWholeCurrency(value, 'unknown')} (currency not known)`;
  const plain = formatWholeCurrency(value, currency);
  return currency === 'USD' ? plain.replace('$', 'US$') : plain;
}

/** A profit or loss with its sign and its currency: "+A$27.50", "-US$5.00". */
export function signedMoneyNamed(value: number, currency: string | null | undefined): string {
  return `${value > 0 ? '+' : ''}${moneyNamed(value, currency)}`;
}

/** The currency a share trades in, in words for the line under the price: "US dollars (US$)". Null when Lyra cannot name it. */
export function currencyWords(currency: string | null | undefined): string | null {
  if (currency === 'USD') return 'US dollars (US$)';
  if (currency === 'AUD') return 'Australian dollars (A$)';
  return currency && /^[A-Z]{3}$/.test(currency) ? currency : null;
}

const REAL_CODE = /^[A-Z]{3}$/;

/**
 * A currency in a sentence. A real code stays a code; anything else (Lyra's 'unknown', or pence) is
 * "a currency Lyra can't name", never the word "unknown".
 */
export function currencyWord(currency: string | null | undefined): string {
  return currency && REAL_CODE.test(currency) ? currency : "a currency Lyra can't name";
}

/** A currency in a label or chip: the code, or nothing when Lyra cannot name it. */
export function currencyLabel(currency: string | null | undefined): string {
  return currency && REAL_CODE.test(currency) ? currency : '';
}

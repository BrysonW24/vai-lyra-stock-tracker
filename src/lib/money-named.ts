import { formatCurrency, formatNumber } from '@/lib/format';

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

/** The currency a share trades in, in words for the line under the price: "US dollars (US$)". Null when Lyra cannot name it. */
export function currencyWords(currency: string | null | undefined): string | null {
  if (currency === 'USD') return 'US dollars (US$)';
  if (currency === 'AUD') return 'Australian dollars (A$)';
  return currency && /^[A-Z]{3}$/.test(currency) ? currency : null;
}

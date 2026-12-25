/**
 * The exchange rate Ask converts with: the one behind the reader's total on Home and Portfolio (`data.fx`), so an
 * answer and the page beside it come to the same figure. Ask reads no US and Australian dollar rate of its own.
 */
import { fxRate } from '@/lib/fx';
import { convert, type FxRates } from '@/lib/portfolio-totals';

export interface AskRate {
  from: string;
  to: string;
  /** One unit of `from` in `to`, unrounded, as the total uses it. */
  rate: number;
  /** As the total says it: "24 Dec", or "read 10 Dec" when only the day it was read is known. */
  day: string;
  source?: string;
}

const IN_A_TOTAL = new Set(['USD', 'AUD']);

/**
 * Null when the total has no rate: it then keeps the two currencies apart, and Ask converts nothing either.
 * No total converts any other currency, so for one of those the last daily close is read, as before.
 */
export async function rateForAsk(from: string, to: string, fx: FxRates | null | undefined): Promise<AskRate | null> {
  const rate = fx ? convert(1, from, to, fx) : null;
  if (fx && rate !== null) return { from, to, rate, day: fx.asOf, ...(fx.source ? { source: fx.source } : {}) };
  if (IN_A_TOTAL.has(from) && IN_A_TOTAL.has(to)) return null;
  const close = await fxRate(from, to).catch(() => null);
  if (!close) return null;
  const day = new Date(`${close.session}T00:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return { from, to, rate: close.rate, day, source: 'Yahoo Finance' };
}

/** "1 USD = 1.5385 AUD (24 Dec, European Central Bank)". */
export function askRateWords({ from, to, rate, day, source }: AskRate): string {
  return `1 ${from} = ${Math.round(rate * 10_000) / 10_000} ${to} (${[day, source].filter(Boolean).join(', ')})`;
}

import 'server-only';
import { ratesSince, RATES_CREDIT } from '@/lib/market/aud-per-usd';
import { readAudPerUsd } from '@/lib/market/aud-per-usd-read';

/** How far back the line on "The dollar and this trade" goes: three months. */
const DAYS_BACK = 92;

/**
 * One US dollar in Australian dollars, a figure for each day the European Central Bank published over the last three
 * months, oldest first. It is the line on the pretend-trade sheet and nothing is bought at it: a buy uses its own rate
 * (src/lib/fx.ts), which the sheet shows with its day.
 */
export type DollarLine =
  | { ok: true; days: string[]; audPerUsd: number[]; source: string; worked: string }
  | { ok: false };

export async function dollarLine(now: Date = new Date()): Promise<DollarLine> {
  const rates = await readAudPerUsd().catch(() => null);
  if (!rates) return { ok: false };
  const from = new Date(now.getTime() - DAYS_BACK * 86_400_000).toISOString().slice(0, 10);
  const { dates, audPerUsd } = ratesSince(rates, from);
  if (dates.length < 2) return { ok: false };
  return { ok: true, days: dates, audPerUsd, source: RATES_CREDIT.name, worked: RATES_CREDIT.workedShort };
}

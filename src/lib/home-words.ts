import { newYorkDay } from '@/lib/live-signals';
import type { DashboardData } from '@/types/scanner';

/**
 * Which session Home's moves come from, in words: 'today' while it is still open, else 'on Friday'.
 * Read from the scored rows themselves, never from the clock; null when no real row carries a date.
 */
export function latestSession(data: Pick<DashboardData, 'signals' | 'unavailable'>): { open: boolean; day: string } | null {
  if (data.unavailable) return null;
  const real = data.signals.filter((signal) => !signal.sample);
  if (real.some((signal) => signal.priceFinal === false)) return { open: true, day: 'today' };
  const days = real.flatMap((signal) => {
    if (signal.priceDay) return [signal.priceDay.slice(0, 10)];
    const stamp = Date.parse(signal.lastUpdated);
    return Number.isFinite(stamp) ? [newYorkDay(stamp / 1000)] : [];
  });
  const last = days.sort().at(-1);
  if (!last) return null;
  return { open: false, day: new Date(`${last}T12:00:00Z`).toLocaleDateString('en-AU', { weekday: 'long', timeZone: 'UTC' }) };
}

/** A sector in one plain word, as the rows on Home say it after the company name. */
const INDUSTRY: Record<string, string> = {
  semiconductor: 'Chips',
  software: 'Software',
  enterprise_software: 'Software',
  consumer_internet: 'Internet',
  cybersecurity: 'Security',
  cloud_data: 'Cloud',
  ai_infrastructure: 'AI hardware',
  mega_cap_platform: 'Platforms',
  fintech_tech: 'Payments',
};

/** The sector in one plain word, or undefined when it has none. */
export function industryOf(data: Pick<DashboardData, 'tickers'>, symbol: string): string | undefined {
  const category = data.tickers.find((ticker) => ticker.symbol === symbol)?.category;
  return category ? INDUSTRY[category] : undefined;
}

/** "Texas Instruments · Chips"; the name alone when its sector has no plain word. */
export function companyLine(data: Pick<DashboardData, 'tickers'>, symbol: string, company: string): string {
  const industry = industryOf(data, symbol);
  const name = company === symbol ? '' : company;
  return [name, industry].filter(Boolean).join(' · ');
}

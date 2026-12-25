/**
 * A holding's line in Portfolio's Company health card (portfolio-v3.html, frame 1f): how many of the five yearly checks
 * the company's own accounts passed, and the year they are for. A name with no accounts says so and has no dots.
 */
import { writtenDay } from '@/lib/local-day';
import { companyHealth, MIN_KNOWN } from '@/lib/sec/health';
import type { CompanyReading } from '@/lib/sec/read';

export interface HoldingHealth {
  words: string;
  /** The year the accounts are for, and any check they had no figure for. */
  year?: string;
  /** The dots. Absent when there is no count worth drawing. */
  passed?: number;
  known?: number;
}

export type HealthBySymbol = Record<string, HoldingHealth>;

/** `reading` is undefined when Lyra has not read the company yet, and null when the SEC does not cover it. */
export function holdingHealth(symbol: string, reading: CompanyReading | null | undefined): HoldingHealth {
  if (reading === null) return { words: symbol.toUpperCase().endsWith('.AX') ? 'No checks for ASX shares yet' : 'No checks for shares listed outside the US yet' };
  if (reading === undefined) return { words: 'Accounts not read yet' };
  if (!reading.figures) return { words: reading.unclear ? "The SEC's records do not point to one company" : 'No recent yearly accounts with the SEC' };
  const health = companyHealth(reading.figures);
  const year = `Year to ${writtenDay(reading.figures.periodEnd)}`;
  if (health.known < MIN_KNOWN) return { words: 'Too few figures in the filing to check', year };
  const missing = health.checks.length - health.known;
  return { words: `${health.passed} of ${health.known} checks pass`, year: missing ? `${year}, ${missing} not in the filing` : year, passed: health.passed, known: health.known };
}

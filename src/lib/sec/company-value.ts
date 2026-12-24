/**
 * What a company is worth, and what its price is for each $1 of a year's profit, from its own SEC filings.
 *
 * The nightly job (workers/company_value) reads the filings, holds every rule about them and keeps one row a company in
 * `company_values`. This file only puts today's price on that row: no view ever asks SEC. A figure that cannot be stood
 * behind is null with its reason, and a very large one is given as it is.
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export type NoFigure =
  | 'not_read_yet'
  | 'loss'
  | 'foreign_accounts'
  | 'not_with_sec'
  | 'unclear_company'
  | 'restated'
  | 'quarter_missing'
  | 'old_report'
  | 'does_not_add_up'
  | 'shares_not_known'
  | 'share_counts_differ'
  | 'share_classes'
  | 'price_changed';

/** Printed where the figure would be. */
export const NO_FIGURE_WORDS: Record<NoFigure, string> = {
  not_read_yet: 'Not read yet',
  loss: 'No profit',
  foreign_accounts: 'Files as a foreign company, without the quarterly US reports this needs',
  not_with_sec: 'No US filings',
  unclear_company: 'US filings do not point to one company',
  restated: 'Earlier results restated',
  quarter_missing: 'One of the last four quarters is not known',
  old_report: 'No recent report',
  does_not_add_up: 'The last four quarters do not match the yearly report',
  shares_not_known: 'Number of shares not known',
  share_counts_differ: 'The share counts in its filings differ by more than 5%',
  share_classes: 'More than one kind of share, and the count for this one is not known',
  price_changed: 'Price moved too far since the filings were read, being checked again',
};

/** One `company_values` row (migration 135). A numeric column can arrive as a number or as text. */
export interface CompanyValueRow {
  symbol: string;
  read_at: string;
  price_at_read: number | string;
  profit_usd: number | string | null;
  profit_from: string | null;
  profit_to: string | null;
  no_profit_reason: string | null;
  diluted_shares: number | string | null;
  cover_shares: number | string | null;
  cover_on: string | null;
  no_value_reason: string | null;
}
const COLUMNS = 'symbol,read_at,price_at_read,profit_usd,profit_from,profit_to,no_profit_reason,diluted_shares,cover_shares,cover_on,no_value_reason';

interface None {
  value: null;
  reason: NoFigure;
  /** When SEC was last read well (ISO). Absent when it never was. */
  readAt?: string;
}
export type ProfitFigure = { value: number; reason?: undefined; from: string; to: string; readAt: string } | (None & { from?: string; to?: string });
export type ValueFigure = { value: number; reason?: undefined; shares: { count: number; date: string }; readAt: string } | None;
export interface CompanyFigures {
  /** The price for each $1 of the last 12 months' profit, and the year it covers. */
  pricePerDollarOfProfit: ProfitFigure;
  /** US dollars, with the share count behind it. */
  companyValue: ValueFigure;
}

/** The job checks a report's age when it reads. This is for a row its reads have stopped reaching. */
const RECENT_MS = 200 * 86_400_000;
/** A price this many times the one when read, either way: a share split may have come between. */
const SAME_PRICE = 1.5;

const known = (reason: string | null, otherwise: NoFigure): NoFigure => (reason && Object.hasOwn(NO_FIGURE_WORDS, reason) ? (reason as NoFigure) : otherwise);
const count = (value: number | string | null): number | null => (value === null ? null : Number(value));

export function figuresAt(price: number, row: CompanyValueRow | undefined, nowMs: number): CompanyFigures {
  const both = (reason: NoFigure, readAt?: string): CompanyFigures => ({ pricePerDollarOfProfit: { value: null, reason, readAt }, companyValue: { value: null, reason, readAt } });
  if (!row) return both('not_read_yet');
  const readAt = row.read_at;
  const moved = price / Number(row.price_at_read);
  if (!(moved < SAME_PRICE && moved > 1 / SAME_PRICE)) return both('price_changed', readAt);
  const recent = (day: string) => nowMs - Date.parse(day) <= RECENT_MS;

  const cover = count(row.cover_shares);
  let companyValue: ValueFigure;
  if (row.no_value_reason) companyValue = { value: null, reason: known(row.no_value_reason, 'shares_not_known'), readAt };
  else if (!cover || !row.cover_on || !recent(row.cover_on)) companyValue = { value: null, reason: 'shares_not_known', readAt };
  else companyValue = { value: price * cover, shares: { count: cover, date: row.cover_on }, readAt };

  const profit = count(row.profit_usd);
  const diluted = count(row.diluted_shares);
  const { profit_from: from, profit_to: to } = row;
  let pricePerDollarOfProfit: ProfitFigure;
  if (profit === null || !from || !to) pricePerDollarOfProfit = { value: null, reason: known(row.no_profit_reason, 'quarter_missing'), readAt };
  else if (!recent(to)) pricePerDollarOfProfit = { value: null, reason: 'old_report', from, to, readAt };
  else if (profit <= 0) pricePerDollarOfProfit = { value: null, reason: 'loss', from, to, readAt };
  else if (!diluted) pricePerDollarOfProfit = { value: null, reason: 'shares_not_known', from, to, readAt };
  else pricePerDollarOfProfit = { value: (price * diluted) / profit, from, to, readAt };
  return { pricePerDollarOfProfit, companyValue };
}

const CACHE_KEY = 'company-values:v1';
const KEEP_SECONDS = 3_600;

/** What the nightly job last read, by symbol. Empty while the table is missing, empty or cannot be read: "Not read yet". */
export async function readCompanyValues(): Promise<Record<string, CompanyValueRow>> {
  try {
    const kept = await cacheGet<Record<string, CompanyValueRow>>(CACHE_KEY);
    if (kept) return kept;
    const db = await createSupabaseServerClient();
    const answer = await db?.from('company_values').select(COLUMNS).not('read_at', 'is', null).limit(1000);
    if (!answer || answer.error || !answer.data.length) return {};
    const rows = Object.fromEntries((answer.data as unknown as CompanyValueRow[]).map((row) => [row.symbol, row]));
    await cacheSet(CACHE_KEY, rows, KEEP_SECONDS);
    return rows;
  } catch {
    return {};
  }
}

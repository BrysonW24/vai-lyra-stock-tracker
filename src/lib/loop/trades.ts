/**
 * The reader's pretend trades as the Test an idea page draws them: the ones still under way, each as a bar of the
 * days gone with a mark at its next check, and the newest result as a yes or a no. Pure. Nothing here is real
 * money, and a loss is worked out and worded exactly as a gain is.
 */
import { MARKET_DAY_ZONE } from '@/lib/calendar';
import { localDayIso } from '@/lib/local-day';
import { exchangeOf } from '@/lib/market-calendar';
import type { PretendCounts, PretendTrade } from '@/lib/trading/pretend-trades';

/** The fund a share is measured against, by the symbol the trade kept. */
export const FUND_NAMES: Record<string, string> = { QQQ: 'Nasdaq-100 fund', 'STW.AX': 'ASX 200 fund' };

export interface TryingRow {
  symbol: string;
  /** The day of the next check, as YYYY-MM-DD. Null when it is past the exchange's holiday list. */
  nextOn: string | null;
  /** Which check is next: day 5, 20 or 60. */
  nextDays: number;
  /** How far through its 60 trading days it is, 0 to 1, by the calendar. Null when the last day is not known. */
  gone: number | null;
  /** Where the next check sits on the same track, 0 to 1. */
  nextAt: number | null;
}

export interface PaidResult {
  symbol: string;
  /** The longest result there is, in percent, on the one decimal place the page prints. */
  pct: number;
  /** 'yes' above nought, 'no' below it, 'level' at nought. */
  paid: 'yes' | 'no' | 'level';
  days: number;
  currency: string | null;
  /** What the pretend money was and what it became. Null when the shares or the price paid are not known. */
  money: { from: number; to: number } | null;
  /** The fund over the same days, in percent. Null when it could not be read. */
  indexPct: number | null;
  fund: string | null;
  /** The share's move at each check that is in, starting from nought on the day it was bought. */
  own: number[];
  /** The fund's at the same checks. Null when any of them is missing: half a line is never drawn. */
  index: number[] | null;
  from: string;
  /** The day of the last check drawn. */
  to: string | null;
}

const DAY_MS = 86_400_000;
const at = (day: string) => Date.parse(`${day}T12:00:00Z`);
const clamp = (share: number) => Math.min(1, Math.max(0, share));
const oneDecimal = (n: number) => Number(n.toFixed(1));

/** The trades with a check still to come and no sale, newest first, as bars. `now` is the reader's moment. */
export function tryingNow(trades: readonly PretendTrade[], now: Date): TryingRow[] {
  return trades.flatMap((trade): TryingRow[] => {
    const next = trade.steps.find((step) => step.state === 'due');
    if (trade.sold || !next) return [];
    const last = trade.steps.at(-1)?.dueOn ?? null;
    const today = localDayIso(now, exchangeOf(trade.symbol) === 'ASX' ? MARKET_DAY_ZONE.au : MARKET_DAY_ZONE.us);
    const whole = last ? at(last) - at(trade.countedFrom) : 0;
    const share = (day: string | null) => (day && whole >= DAY_MS ? clamp((at(day) - at(trade.countedFrom)) / whole) : null);
    return [{ symbol: trade.symbol, nextOn: next.dueOn, nextDays: next.days, gone: share(today), nextAt: share(next.dueOn) }];
  });
}

/** The newest trade that has a result, as the answer to "did it pay". Null before the first result. */
export function latestResult(trades: readonly PretendTrade[]): PaidResult | null {
  const trade = trades.find((each) => each.latest !== null);
  if (!trade?.latest) return null;
  const pct = oneDecimal(trade.latest.pct);
  const read = trade.steps.filter((step) => step.move !== null);
  const index = read.every((step) => step.move!.indexPct !== null) ? [0, ...read.map((step) => step.move!.indexPct as number)] : null;
  const from = trade.shares && trade.boughtPrice ? trade.shares * trade.boughtPrice : null;
  return {
    symbol: trade.symbol,
    pct,
    paid: pct > 0 ? 'yes' : pct < 0 ? 'no' : 'level',
    days: trade.latest.days,
    currency: trade.currency,
    money: from !== null ? { from, to: from * (1 + trade.latest.pct / 100) } : null,
    indexPct: trade.latest.indexPct === null ? null : oneDecimal(trade.latest.indexPct),
    fund: trade.indexSymbol ? (FUND_NAMES[trade.indexSymbol] ?? null) : null,
    own: [0, ...read.map((step) => step.move!.pct)],
    index,
    from: trade.countedFrom,
    to: read.at(-1)?.dueOn ?? null,
  };
}

/** "2 ahead, 1 behind", as counts and never a rate. Null when no trade has both a result and its fund's. */
export function aheadBehind(counts: PretendCounts): string | null {
  if (counts.ahead + counts.behind + counts.level === 0) return null;
  return [`${counts.ahead} ahead`, `${counts.behind} behind`, ...(counts.level ? [`${counts.level} level`] : [])].join(', ');
}

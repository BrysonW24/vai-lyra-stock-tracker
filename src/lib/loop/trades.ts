/**
 * The reader's pretend trades as the Test an idea page draws them: the ones still under way, each as a bar of the
 * days gone with a mark at its next check, and the newest result as a yes or a no. Pure. Nothing here is real
 * money, and a loss is worked out and worded exactly as a gain is.
 */
import { MARKET_DAY_ZONE } from '@/lib/calendar';
import { localDayIso } from '@/lib/local-day';
import { exchangeOf } from '@/lib/market-calendar';
import { didItPay } from '@/lib/trading/did-it-pay';
import { sideOfIndex, type PretendCounts, type PretendTrade } from '@/lib/trading/pretend-trades';

/** The fund a share is measured against, by the symbol the trade kept. */
export const FUND_NAMES: Record<string, string> = { QQQ: 'Nasdaq-100 fund', 'STW.AX': 'ASX 200 fund' };

export interface TryingRow {
  /** The trade's own id: two trades in one share on one day are two rows. */
  id: string;
  symbol: string;
  /** The day of the next check, as YYYY-MM-DD. Null when it is past the exchange's holiday list. */
  nextOn: string | null;
  /** Which check is next: day 5, 20 or 60. */
  nextDays: number;
  /**
   * How far through its 60 trading days it is, 0 to 1. The track is in trading days, so the day 5 check is at
   * `CHECK_MARKS[0]` and the day 20 check at `CHECK_MARKS[1]` on every row, and the fill reaches a mark on the day
   * of that check. Null when a check's day is not known.
   */
  gone: number | null;
}

/** Where the day 5 and day 20 checks sit on a track of 60 trading days. */
export const CHECK_MARKS = [5 / 60, 20 / 60] as const;

export interface PaidResult {
  symbol: string;
  /** The longest result there is, in percent, on the one decimal place the page prints. */
  pct: number;
  /** 'yes' above nought, 'no' below it, 'level' at nought. For a sold trade it is the sale's own move; 'not_known' when that has no price. */
  paid: 'yes' | 'no' | 'level' | 'not_known';
  days: number;
  currency: string | null;
  /** What the pretend money was and what it became. Null when the shares or the price paid are not known. */
  money: { from: number; to: number } | null;
  /**
   * Set when the shares were sold. The answer is then the sale's own move (null when its price is missing or, with
   * `splitsUnread`, when Lyra could not tell whether the share split in between), no
   * amount is given for a later check, and `pct`, `own` and `index` still say what the share went on to do.
   */
  sold: { on: string; pct: number | null; splitsUnread?: true } | null;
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
    const today = localDayIso(now, exchangeOf(trade.symbol) === 'ASX' ? MARKET_DAY_ZONE.au : MARKET_DAY_ZONE.us);
    return [{ id: trade.id, symbol: trade.symbol, nextOn: next.dueOn, nextDays: next.days, gone: goneBy(trade, today) }];
  });
}

/**
 * How far along its 60 trading days a trade is on `today`: each check's day is a known place on the track (day 5,
 * 20 and 60 of 60), and between two of them it moves evenly by the calendar.
 */
function goneBy(trade: PretendTrade, today: string): number | null {
  const stops: Array<{ day: string | null; at: number }> = [{ day: trade.countedFrom, at: 0 }, ...trade.steps.map((step) => ({ day: step.dueOn, at: step.days / 60 }))];
  if (stops.some((stop) => stop.day === null)) return null;
  const now = at(today);
  for (let i = 1; i < stops.length; i += 1) {
    const from = at(stops[i - 1].day as string);
    const to = at(stops[i].day as string);
    if (now <= to) return to - from >= DAY_MS ? clamp(stops[i - 1].at + ((now - from) / (to - from)) * (stops[i].at - stops[i - 1].at)) : stops[i].at;
  }
  return 1;
}

const answerOf = (pct: number): PaidResult['paid'] => (pct > 0 ? 'yes' : pct < 0 ? 'no' : 'level');

/** The newest trade that has a result, as the answer to "did it pay". Null before the first result. */
export function latestResult(trades: readonly PretendTrade[]): PaidResult | null {
  const trade = trades.find((each) => each.latest !== null);
  if (!trade?.latest) return null;
  const pct = oneDecimal(trade.latest.pct);
  const read = trade.steps.filter((step) => step.move !== null);
  const index = read.every((step) => step.move!.indexPct !== null) ? [0, ...read.map((step) => step.move!.indexPct as number)] : null;
  // After a sale the nightly job still measures the share, but that money was never made: no amount is given.
  const from = !trade.sold && trade.shares && trade.boughtPrice ? trade.shares * trade.boughtPrice : null;
  const sale = trade.sold ? { on: trade.sold.on, pct: trade.sold.move ? oneDecimal(trade.sold.move.pct) : null, ...(trade.sold.splitsUnread ? { splitsUnread: true as const } : {}) } : null;
  // Yes, no or level is decided by the one rule the trade's own page uses, so the two screens can never disagree.
  const pay = didItPay(trade, trade.shares ?? null);
  return {
    symbol: trade.symbol,
    pct,
    paid: pay.state === 'sold_no_price' ? 'not_known' : (pay.answer ?? answerOf(pct)),
    days: trade.latest.days,
    currency: trade.currency,
    money: from !== null ? { from, to: from * (1 + trade.latest.pct / 100) } : null,
    sold: sale,
    indexPct: trade.latest.indexPct === null ? null : oneDecimal(trade.latest.indexPct),
    fund: trade.indexSymbol ? (FUND_NAMES[trade.indexSymbol] ?? null) : null,
    own: [0, ...read.map((step) => step.move!.pct)],
    index,
    from: trade.countedFrom,
    to: read.at(-1)?.dueOn ?? null,
  };
}

/**
 * The day the count ahead and behind is counted to: the newest check among the trades that are in the count. A
 * trade with no result, or whose fund was not read, is in neither side, so its checks never date it. Null with none.
 */
export function checkedTo(trades: readonly PretendTrade[]): string | null {
  const days = trades.flatMap((trade) => {
    const side = sideOfIndex(trade);
    if (side === 'no_result' || side === 'no_index') return [];
    return trade.steps.find((step) => step.days === trade.latest?.days)?.dueOn ?? [];
  });
  return days.length ? days.sort()[days.length - 1] : null;
}

/** "2 ahead, 1 behind", as counts and never a rate. Null when no trade has both a result and its fund's. */
export function aheadBehind(counts: PretendCounts): string | null {
  if (counts.ahead + counts.behind + counts.level === 0) return null;
  return [`${counts.ahead} ahead`, `${counts.behind} behind`, ...(counts.level ? [`${counts.level} level`] : [])].join(', ');
}

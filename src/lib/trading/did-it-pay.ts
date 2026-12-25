/**
 * "Did it pay?": one pretend trade as its own page (practice-track-record-did-it-pay-v3.html). Everything here
 * is worked out from what Lyra already keeps for the trade (pretend-trades.ts) and the daily closes the server
 * read for the share and its index fund. Pure: no clock, no network.
 *
 * One trade is one trade: no average, no win rate and no verdict on the reason, at any number of trades.
 */
import { exchangeOf, isTradingDayOn } from '@/lib/market-calendar';
import type { TradePrices } from './did-it-pay-prices';
import type { Move, PretendTrade, ResultStep } from './pretend-trades';

/** One decimal, as the list rounds, so the page and the list never disagree. Never -0. */
export const onePlace = (value: number): number => Number(value.toFixed(1)) || 0;

/** The share and the fund as the picture draws them: percent from the price paid, one place for each trading day. */
export interface DrawnLines {
  /** Oldest first; the first is the day the price paid is from. */
  days: string[];
  /** Null on a trading day with no close, where the line breaks. */
  share: Array<number | null>;
  /** The whole list is null when there is no line for the fund. */
  fund: Array<number | null> | null;
  /** The last day drawn. Every line drawn has a figure on it. */
  lastDay: string;
  /** False when that day's session was still open, so its figure is a price and not yet the close. */
  finished: boolean;
  source: string;
}

const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * Both lines from the price paid, up to `until` (null: as far as they go). They end together, on the last day both
 * have, so the two figures beside the picture are over the same days. A trading day with no close leaves its place
 * empty. With no line for the fund the share is drawn alone. Null when the share has no line, or none past its first day.
 */
export function drawnLines({ share, index }: TradePrices, until: string | null): DrawnLines | null {
  if (share.state !== 'ready') return null;
  const own = new Map(share.points.map((point) => [point.on, point.pct]));
  const fund = index.state === 'ready' && index.points.length > 1 ? index : null;
  const theirs = fund ? new Map(fund.points.map((point) => [point.on, point.pct])) : null;
  const lastDay = [...own.keys()].filter((day) => (until === null || day <= until) && (!theirs || theirs.has(day))).at(-1);
  if (lastDay === undefined || lastDay <= share.from.on) return null;

  const exchange = exchangeOf(share.symbol);
  const days: string[] = [];
  for (let day = share.from.on; day <= lastDay; day = nextDay(day)) {
    if (own.has(day) || theirs?.has(day) || isTradingDayOn(day, exchange)) days.push(day);
  }
  const closed = (line: { to: string; lastDayFinished: boolean }) => line.lastDayFinished || line.to !== lastDay;
  return {
    days,
    share: days.map((day) => own.get(day) ?? null),
    fund: theirs ? days.map((day) => theirs.get(day) ?? null) : null,
    lastDay,
    finished: closed(share) && (!fund || closed(fund)),
    source: share.source,
  };
}

/** One small figure under the picture: the share's move less the fund's, in points, or the words that stand in for it. */
export interface PointsAgainst {
  /** "Day 5", "Sold", "If held". */
  name: string;
  /** Points to one decimal. Null: `step` says why. */
  points: number | null;
  /** The check this stands for, when it has no figure yet, so the page can say when it is due. */
  step: ResultStep | null;
}

export interface DidItPay {
  /**
   * What leads the page. 'result': a kept result, or the sale's. 'waiting': no result yet, so the page shows
   * when each check is due and no answer. 'sold_no_price': sold, and the sale's price is missing or the share's splits could not be read, so the reader's
   * own result is not known and no later check stands in for it.
   */
  state: 'result' | 'waiting' | 'sold_no_price';
  /** Null while waiting. 'level' is a move that rounds to nought: neither a yes nor a no. */
  answer: 'yes' | 'no' | 'level' | null;
  /** The move the answer is from: the sale's once sold with a price, else the latest kept result. */
  move: Move | null;
  /** "in 60 trading days", or "when you sold". */
  over: string | null;
  /** The pretend money put in: the shares times the price paid. Null when either is missing. */
  put: number | null;
  /** What that money became at `move`. */
  became: number | null;
  /** What the same money would have become in the index fund over the same days. Null with no index price. */
  inFund: number | null;
  /**
   * After a sale: what the share went on to by a check that came after it, which is not the reader's result.
   * Null when no check has come since the sale: a figure from before it is never said as "after you sold".
   */
  after: number | null;
  points: PointsAgainst[];
}

const against = (move: Move | null): number | null => (move && move.indexPct !== null ? onePlace(onePlace(move.pct) - onePlace(move.indexPct)) : null);

/** The page's answer and figures for one trade. `shares` is how many were bought, or null when it is not known. */
export function didItPay(trade: PretendTrade, shares: number | null): DidItPay {
  const sale = trade.sold?.move ?? null;
  const move: Move | null = trade.sold ? sale : trade.latest;
  const put = shares !== null && shares > 0 && trade.boughtPrice !== null ? shares * trade.boughtPrice : null;
  const grown = (pct: number | null | undefined) => (put !== null && typeof pct === 'number' ? put * (1 + pct / 100) : null);
  const steps = trade.steps;
  let points: PointsAgainst[];
  let later: PretendTrade['latest'] = null;
  if (trade.sold) {
    const soldOn = trade.sold.on;
    // The checks that came before the sale are still theirs; the later ones are what holding on would have given.
    const before = steps.filter((step) => step.state === 'in' && step.dueOn !== null && step.dueOn <= soldOn);
    // Lyra's latest check, only when its day came after the sale.
    const latestStep = steps.find((step) => step.days === trade.latest?.days);
    later = trade.latest && latestStep?.dueOn && latestStep.dueOn > soldOn ? trade.latest : null;
    points = [
      ...before.map((step) => ({ name: `Day ${step.days}`, points: against(step.move), step: null })),
      // With no price for the sale there is no figure for it, and the page says so in words above.
      ...(sale ? [{ name: 'Sold', points: against(sale), step: null }] : []),
      ...(later ? [{ name: 'If held', points: against(later), step: null }] : []),
    ];
  } else {
    points = steps.map((step) => ({ name: `Day ${step.days}`, points: step.state === 'in' ? against(step.move) : null, step: step.state === 'in' ? null : step }));
  }
  if (!move) {
    if (trade.sold) return { state: 'sold_no_price', answer: null, move: null, over: null, put, became: null, inFund: null, after: later ? onePlace(later.pct) : null, points };
    return { state: 'waiting', answer: null, move: null, over: null, put, became: null, inFund: null, after: null, points };
  }
  const rounded = onePlace(move.pct);
  return {
    state: 'result',
    answer: rounded > 0 ? 'yes' : rounded < 0 ? 'no' : 'level',
    move,
    over: trade.sold ? 'when you sold' : `in ${trade.latest?.days} trading days`,
    put,
    became: grown(move.pct),
    inFund: grown(move.indexPct),
    after: later ? onePlace(later.pct) : null,
    points,
  };
}

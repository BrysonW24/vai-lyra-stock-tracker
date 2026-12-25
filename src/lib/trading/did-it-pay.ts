/**
 * "Did it pay?": one pretend trade as its own page (practice-track-record-did-it-pay-v3.html). Everything here
 * is worked out from what Lyra already keeps for the trade (pretend-trades.ts) and the daily closes the server
 * read for the share and its index fund. Pure: no clock, no network.
 *
 * One trade is one trade: no average, no win rate and no verdict on the reason, at any number of trades.
 */
import type { Move, PretendTrade, ResultStep } from './pretend-trades';

/** Where the daily closes come from. Named on the page beside the close they end on. */
export const CLOSES_SOURCE = 'Yahoo Finance';

/** One decimal, as the list rounds, so the page and the list never disagree. Never -0. */
export const onePlace = (value: number): number => Number(value.toFixed(1)) || 0;

/**
 * The share and the fund as changes from the price paid, one figure for each trading day. Percent. They start
 * from the price paid and the fund's price kept with the buy, as Lyra's kept results do, so the line and the
 * answer are the same sum.
 */
export interface PaidLines {
  /** Trading days, oldest first; the first is the day the price paid is from, at nought. */
  days: string[];
  share: number[];
  /** Null on a day the fund has no close for. The whole list is null when the fund could not be drawn. */
  fund: Array<number | null> | null;
  /** The last close drawn. */
  lastDay: string;
}

/** Why no line is drawn. 'split': the share's prices no longer match the price paid. 'not_read': no closes to draw. */
export type NoLines = 'split' | 'not_read';

type Closes = { closes: readonly number[]; days: readonly string[] };

/**
 * A close on the day of the buy this far from the price paid is not one day's trading: the source restates its
 * old closes after a share split, so they no longer match what was paid. No line is drawn from such closes.
 */
const SAME_SHARE = { low: 0.7, high: 1.4 };
const sameShare = (close: number, paid: number): boolean => close / paid > SAME_SHARE.low && close / paid < SAME_SHARE.high;

/**
 * Both lines from the price paid to the last close read. The first day is the price paid, at nought; each day
 * after it is that day's close against the price paid, and the fund's close against the fund's price kept with
 * the buy. No line, with the reason, when the share's closes do not reach back to that day, are too few, or
 * no longer match the price paid (a split since the buy): never a made-up or a wrong one. The fund is left out,
 * and the share drawn alone, when its own closes fail the same checks or no fund price was kept.
 */
export function paidLines(
  share: Closes | null,
  fund: Closes | null,
  from: string,
  paid: number | null,
  fundPaid: number | null,
): { lines: PaidLines; why: null } | { lines: null; why: NoLines } {
  const none = (why: NoLines) => ({ lines: null, why });
  if (!share || paid === null || !(paid > 0)) return none('not_read');
  const start = share.days.indexOf(from);
  if (start < 0 || share.days.length - start < 2) return none('not_read');
  if (!sameShare(share.closes[start], paid)) return none('split');
  const days = share.days.slice(start);
  const pct = (close: number, against: number) => (close / against - 1) * 100;
  const fundOn = new Map<string, number>();
  fund?.days.forEach((day, at) => fundOn.set(day, fund.closes[at]));
  const fundStart = fundOn.get(from);
  const fundDrawn = fundPaid !== null && fundPaid > 0 && fundStart !== undefined && sameShare(fundStart, fundPaid);
  return {
    lines: {
      days,
      share: share.closes.slice(start).map((close, at) => (at === 0 ? 0 : pct(close, paid))),
      fund: fundDrawn
        ? days.map((day, at) => {
            const close = fundOn.get(day);
            return at === 0 ? 0 : close !== undefined && close > 0 ? pct(close, fundPaid) : null;
          })
        : null,
      lastDay: days[days.length - 1],
    },
    why: null,
  };
}

/** The lines up to and including `day`, or as they are when that day is not among them or leaves under two. */
export function linesUntil(lines: PaidLines, day: string | null): PaidLines {
  const end = day ? lines.days.indexOf(day) : -1;
  if (end < 1) return lines;
  return { days: lines.days.slice(0, end + 1), share: lines.share.slice(0, end + 1), fund: lines.fund?.slice(0, end + 1) ?? null, lastDay: day as string };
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
   * when each check is due and no answer. 'sold_no_price': sold, and the sale's price is missing, so the reader's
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

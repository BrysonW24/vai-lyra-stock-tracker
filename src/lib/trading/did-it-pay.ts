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

/** The share and the fund as changes from the day the price paid is from, one figure for each trading day. Percent. */
export interface PaidLines {
  /** Trading days, oldest first; the first is the day the price paid is from. */
  days: string[];
  share: number[];
  /** Null on a day the fund has no close for. The whole list is null when the fund could not be read. */
  fund: Array<number | null> | null;
  /** The last close drawn. */
  lastDay: string;
}

type Closes = { closes: readonly number[]; days: readonly string[] };

/**
 * Both lines from the day the price is from to the last close read. Null when the share's closes do not reach
 * back to that day or there are fewer than two of them: the page then says the daily prices are missing and draws
 * no line, never a made-up one. The fund is left out, and the share drawn alone, when its closes do not start
 * on the same day.
 */
export function paidLines(share: Closes | null, fund: Closes | null, from: string): PaidLines | null {
  if (!share) return null;
  const start = share.days.indexOf(from);
  if (start < 0 || share.days.length - start < 2) return null;
  const base = share.closes[start];
  if (!(base > 0)) return null;
  const days = share.days.slice(start);
  const fundOn = new Map<string, number>();
  fund?.days.forEach((day, at) => fundOn.set(day, fund.closes[at]));
  const fundBase = fundOn.get(from);
  const pct = (close: number, against: number) => (close / against - 1) * 100;
  return {
    days,
    share: share.closes.slice(start).map((close) => pct(close, base)),
    fund:
      fundBase !== undefined && fundBase > 0
        ? days.map((day) => {
            const close = fundOn.get(day);
            return close !== undefined && close > 0 ? pct(close, fundBase) : null;
          })
        : null,
    lastDay: days[days.length - 1],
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
   * when each check is due and no answer.
   */
  state: 'result' | 'waiting';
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
  /** After a sale: what the share went on to by Lyra's latest check, which is not the reader's result. */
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
  if (trade.sold) {
    const soldOn = trade.sold.on;
    // The checks that came before the sale are still theirs; the later ones are what holding on would have given.
    const before = steps.filter((step) => step.state === 'in' && step.dueOn !== null && step.dueOn <= soldOn);
    const later = trade.latest && !before.some((step) => step.days === trade.latest?.days) ? trade.latest : null;
    points = [
      ...before.map((step) => ({ name: `Day ${step.days}`, points: against(step.move), step: null })),
      { name: 'Sold', points: against(sale), step: null },
      ...(later ? [{ name: 'If held', points: against(later), step: null }] : []),
    ];
  } else {
    points = steps.map((step) => ({ name: `Day ${step.days}`, points: step.state === 'in' ? against(step.move) : null, step: step.state === 'in' ? null : step }));
  }
  if (!move) {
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
    after: trade.sold && trade.latest ? onePlace(trade.latest.pct) : null,
    points,
  };
}

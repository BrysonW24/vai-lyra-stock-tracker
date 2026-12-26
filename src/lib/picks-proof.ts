/**
 * "Proof the picks work": the same money in each Strong idea and in an index fund, over the same days.
 *
 * It adds no second test. The ideas are the ones the market test counts (src/lib/score-test.ts): each stock once in
 * each four-week stretch, at its first flag. The gap here, per 100 put in, is that test's own gap. Whether the picks
 * may be called better is that test's verdict and never this file's: see `mayClaim`.
 *
 * HOW THE MONEY IS COUNTED. The same amount goes into every idea, and the same amount into the fund at the same hour,
 * for the same trading days. The cost of buying and selling comes off the idea only. The amounts are added up, not
 * compounded: ideas overlap, so `putIn` is what was put in across all of them, not the size of an account.
 *
 * EVERY IDEA IS COUNTED SOMEWHERE. `compared + waiting + noPrice + noResult + noFund + notItsOwn = ideas`. An idea whose days are up with no
 * price (a stock that stopped trading, was bought out, or could not be read) and one with no fund figure for its days
 * (a split in its window, a stock no longer scanned, or an ASX name) are named, because leaving them out unsaid could
 * flatter or hurt the picks. The nightly job saves no row at all for a flag with too few later prices, so the
 * flags themselves can be handed in as `raised`: one whose days are up with no row is `noResult`. Without them `raisedChecked` is false, and the page must not say
 * that every idea is here.
 *
 * A RESULT IS THE FLAGGED COMPANY'S OWN. A ticker can pass to another company when the first is bought or renamed
 * (contracts/ended-listings.json holds the day). A flag raised from that day on is `notItsOwn`. One raised before it whose
 * result would be read on or after it has no price of its own, so a figure saved for it is not used.
 * The market test (score-test.ts) does not leave these out: it and this count the same ideas while the record holds none.
 *
 * WHAT THE FIGURES ARE. Prices only: dividends are left out of both sides, never one. The fund is the Nasdaq-100
 * through QQQ. The scores were made from hourly prices, while screens show a score made from daily ones.
 *
 * Pure: rows in, figures out.
 */
import { MARKET_DAY_ZONE } from '@/lib/calendar';
import { endedListing } from '@/lib/ended-listings';
import { localDayIso } from '@/lib/local-day';
import { exchangeOf } from '@/lib/market-calendar';
import { ROUND_TRIP_COST_PCT, SCORE_CHANGED_ON, STRETCH_DAYS, countedOnce, oncePerStretch, testScore, type PassMark, type ScoreTestRow } from '@/lib/score-test';
import { firstCountMark } from '@/lib/score-verdict';
import { MIN_SAMPLE_FOR_CONFIDENCE, type Horizon } from '@/lib/track-record';
import { tradingDayAfter } from '@/lib/trading/pretend-trades';

export type ProofHorizon = Exclude<Horizon, '1d'>;

const DAYS: Record<ProofHorizon, number> = { '5d': 5, '20d': 20, '60d': 60 };
/** Trading days the nightly job has to save a result after it is due, a missed night included. */
const DAYS_TO_SAVE = 5;
const STRONG = 'strong_setup';
const DAY_MS = 86_400_000;

/** A Strong flag as it was raised, whether or not a result was ever saved for it. */
export type RaisedFlag = Pick<ScoreTestRow, 'symbol' | 'signal_status' | 'signal_candle_time'>;

export interface ProofIdea {
  symbol: string;
  /** The day it was flagged on its own exchange, YYYY-MM-DD. */
  day: string;
}

/** An idea with both figures, in percent over its days: its own after costs, and the fund's. */
export interface FinishedIdea extends ProofIdea {
  pickPct: number;
  fundPct: number;
}

export interface RunningIdea extends ProofIdea {
  /** Its last trading day, YYYY-MM-DD. It may be past: the result can take a few nights to be saved. Null beyond the exchange calendar. */
  endsOn: string | null;
}

export interface ProofMoney {
  putIn: number;
  /** What it came to in the ideas, after costs. */
  picks: number;
  /** What it came to in the fund. */
  fund: number;
  /** Picks less fund. */
  gap: number;
}

export interface PicksProof {
  horizon: ProofHorizon;
  basis: 'hourly';
  fund: 'QQQ';
  dividends: 'left_out_of_both';
  /** The first and last day a compared idea was flagged. Null with none compared. */
  from: string | null;
  to: string | null;
  ideas: number;
  compared: number;
  /** Their days are not up, or the nightly job may still save them. */
  waiting: number;
  /** The compared ideas one by one, winner or loser, newest first. */
  finished: FinishedIdea[];
  /** The waiting ideas one by one, newest first. */
  running: RunningIdea[];
  /** A row is saved and there is no price to measure by: their days are up, or the ticker stopped standing for the company first. */
  noPrice: ProofIdea[];
  /** Flagged, their days are up, and no row was ever saved. Known only when `raisedChecked`. */
  noResult: ProofIdea[];
  /** They have a result and no fund figure over the same days. */
  noFund: ProofIdea[];
  /** Flagged once the letters had stopped standing for the company they name. */
  notItsOwn: ProofIdea[];
  /** Whether the flags themselves were read, so an idea with no saved row is counted too. */
  raisedChecked: boolean;
  /** Null with none compared. Never nought in its place. */
  money: ProofMoney | null;
  /** Of `compared`, how many finished ahead of the fund after costs. */
  beatFund: number;
  /** Too few to lean on: say the count and no average. */
  few: boolean;
  /** The market test's own verdict, over 20 days. */
  mark: PassMark;
  /** The verdict under the way setups were first counted. When it differs from `mark` the page must say so, with any claim and without one. Null when the test gave none. */
  firstMark: PassMark | null;
  /** True only when that test has passed, and only over the 20 days it is about. While false, no words may say the picks beat the fund. While true, a different `firstMark` is said in the same breath as the claim. */
  mayClaim: boolean;
  /** Over 20 days, whichever horizon this is: the average scanned stock beat the fund too, so a lead over 20 days is the list's and not the score's. */
  listBeatFund: boolean;
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const timeOf = (row: RaisedFlag) => Date.parse(row.signal_candle_time ?? '');
const dayOn = (at: Date, symbol: string) => localDayIso(at, exchangeOf(symbol) === 'ASX' ? MARKET_DAY_ZONE.au : MARKET_DAY_ZONE.us);
const ideaOf = (row: RaisedFlag): ProofIdea => ({ symbol: row.symbol!, day: dayOn(new Date(timeOf(row)), row.symbol!) });

/** The flags in no counted idea's stretch, each stock once a stretch. */
function unsaved(raised: readonly RaisedFlag[], ideas: readonly ScoreTestRow[], from: number, restartedOn: string | null): RaisedFlag[] {
  const since = restartedOn ? Date.parse(restartedOn) : -Infinity;
  const strong = raised.filter((row) => row.symbol && row.signal_status === STRONG && timeOf(row) >= since);
  const start = Number.isFinite(from) ? from : strong.reduce((first, row) => Math.min(first, timeOf(row)), Infinity);
  const key = (row: RaisedFlag) => `${row.symbol}|${Math.floor((timeOf(row) - start) / (STRETCH_DAYS * DAY_MS))}`;
  const saved = new Set(ideas.map(key));
  const blank = { return_1d: null, return_5d: null, return_20d: null, return_60d: null };
  return oncePerStretch(strong.filter((row) => !saved.has(key(row))).map((row) => ({ ...row, ...blank })), start);
}

export function picksProof(
  rows: readonly ScoreTestRow[],
  { horizon = '20d', each = 1000, now, raised = null, restartedOn = SCORE_CHANGED_ON }: {
    horizon?: ProofHorizon;
    /** What goes into every idea, and into the fund beside it, in US dollars. */
    each?: number;
    now: Date;
    /** Every Strong flag raised over the same history, or null when they were not read. */
    raised?: readonly RaisedFlag[] | null;
    restartedOn?: string | null;
  },
): PicksProof {
  const { from: start, setups } = countedOnce(rows, restartedOn);
  const saved = setups.filter((row) => row.signal_status === STRONG);
  const never = raised ? unsaved(raised, saved, start, restartedOn) : [];

  const finished: FinishedIdea[] = [];
  const running: RunningIdea[] = [];
  const noPrice: ProofIdea[] = [];
  const noResult: ProofIdea[] = [];
  const noFund: ProofIdea[] = [];
  const notItsOwn: ProofIdea[] = [];

  /** Puts aside an idea whose letters stopped standing for its company before its result could be read. */
  const endedFirst = (row: RaisedFlag, over: ProofIdea[]): boolean => {
    const idea = ideaOf(row);
    const ended = endedListing(idea.symbol)?.ended;
    if (!ended) return false;
    if (ended <= idea.day) {
      notItsOwn.push(idea);
      return true;
    }
    const last = tradingDayAfter(idea.day, DAYS[horizon], exchangeOf(idea.symbol));
    if (last === null || ended > last) return false;
    over.push(idea);
    return true;
  };

  const unmeasured = (row: RaisedFlag, over: ProofIdea[]) => {
    const idea = ideaOf(row);
    const lastSave = tradingDayAfter(idea.day, DAYS[horizon] + DAYS_TO_SAVE, exchangeOf(idea.symbol));
    if (lastSave === null || dayOn(now, idea.symbol) <= lastSave) running.push({ ...idea, endsOn: tradingDayAfter(idea.day, DAYS[horizon], exchangeOf(idea.symbol)) });
    else over.push(idea);
  };

  for (const row of saved) {
    if (endedFirst(row, noPrice)) continue;
    const result = row[`return_${horizon}`];
    const held = row[`index_return_${horizon}`];
    if (!isNumber(result)) unmeasured(row, noPrice);
    else if (!isNumber(held)) noFund.push(ideaOf(row));
    else finished.push({ ...ideaOf(row), pickPct: result - ROUND_TRIP_COST_PCT, fundPct: held });
  }
  never.forEach((row) => {
    if (!endedFirst(row, noResult)) unmeasured(row, noResult);
  });
  const newestFirst = (a: ProofIdea, b: ProofIdea) => b.day.localeCompare(a.day) || a.symbol.localeCompare(b.symbol);
  finished.sort(newestFirst);
  running.sort(newestFirst);

  const cameTo = (side: 'pickPct' | 'fundPct') => finished.reduce((total, one) => total + each * (1 + one[side] / 100), 0);
  const [picks, fund] = [cameTo('pickPct'), cameTo('fundPct')];
  const test = testScore(rows, restartedOn);

  return {
    horizon,
    basis: 'hourly',
    fund: 'QQQ',
    dividends: 'left_out_of_both',
    from: finished[finished.length - 1]?.day ?? null,
    to: finished[0]?.day ?? null,
    ideas: saved.length + never.length,
    compared: finished.length,
    waiting: running.length,
    finished,
    running,
    noPrice,
    noResult,
    noFund,
    notItsOwn,
    raisedChecked: raised !== null,
    money: finished.length ? { putIn: each * finished.length, picks, fund, gap: picks - fund } : null,
    beatFund: finished.filter((one) => one.pickPct > one.fundPct).length,
    few: finished.length < MIN_SAMPLE_FOR_CONFIDENCE,
    mark: test.passMark,
    firstMark: firstCountMark(test),
    mayClaim: test.passMark === 'passed' && horizon === '20d',
    listBeatFund: test.listBeatFund,
  };
}

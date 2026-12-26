/**
 * What the approve step of a practice trade shows above its button (review fix list row 2, approved by the founder on
 * 25 Dec 2026): why the name is up, how past strong setups turned out, and one thing that could go wrong. Every line is
 * a fact Lyra already holds, with where it is from. No model writes any of it, and a line with no fact is left out.
 */
import { isStoredRead } from '@/lib/bar-basis';
import { MARKET_DAY_ZONE } from '@/lib/calendar';
import { getDashboardData } from '@/lib/data';
import { ideaCount } from '@/lib/goal-next-idea';
import type { DailyPriceSeries } from '@/lib/live-signals';
import { dayInWords, localDayIso } from '@/lib/local-day';
import { exchangeOf } from '@/lib/market-calendar';
import { priceDayOf } from '@/lib/price-as-of';
import { readSignalHistory } from '@/lib/signal-history';
import { STRONG_STATUS, isStrongSetup } from '@/lib/strong-setups';
import { watchReasons } from '@/lib/watch-reasons';
import { readPaperRisk } from './paper-risk';

export interface PracticeFact {
  fact: string;
  from: string;
}

export interface PracticeEvidence {
  /** What its volume, 60-day low and 50-day average say, from the scan. Empty when none stands out; null when its daily prices were not read, or carry no day. */
  reasons: PracticeFact[] | null;
  /** The scan and its day, for a reader told that nothing in it stands out. */
  scan?: string;
  /** How past strong setups turned out. Only for a name that is one now: of any other the count says nothing. */
  count: PracticeFact | null;
  risk: PracticeFact;
}

/** The reader is waiting to approve, so evidence slower than this is told as not read. */
const EVIDENCE_LIMIT_MS = 6_000;
const HISTORY_LIMIT_MS = 1_500;

async function read(symbol: string, now: Date): Promise<PracticeEvidence | null> {
  const name = symbol.trim().toUpperCase();
  const history: { prices: DailyPriceSeries | null } = { prices: null };
  const data = await getDashboardData({ symbol: name, receive: (series) => { history.prices = series; } });
  const signal = data.signals.find((row) => row.symbol === name);
  // A sample row is not evidence of anything.
  if (!signal || signal.sample) return null;
  const today = localDayIso(now, exchangeOf(name) === 'ASX' ? MARKET_DAY_ZONE.au : MARKET_DAY_ZONE.us);
  const [past, risk] = await Promise.all([
    isStrongSetup(signal.status) ? readSignalHistory([STRONG_STATUS], HISTORY_LIMIT_MS).catch(() => null) : null,
    // With no check day it names no results date: only filings and the share's own past closes.
    readPaperRisk({ symbol: name, today, checkDay: null, prices: history.prices }),
  ]);
  const day = signal.scoredDay ?? priceDayOf(signal);
  const scan = day ? `Lyra's scan, ${dayInWords(day)}` : "Lyra's scan, its day was not read";
  const counted = past?.[STRONG_STATUS];
  // A count with no day it runs to is left out, as any figure with no day is.
  const upTo = counted?.state === 'counted' ? counted.newest : null;
  const count = upTo ? ideaCount(counted) : null;
  const solo = data.mode === 'solo';
  return {
    reasons: isStoredRead(signal, solo) || !day ? null : watchReasons(signal, solo).map((reason) => ({ fact: reason.long, from: reason.from ?? scan })),
    scan,
    count: count && upTo ? { fact: count, from: `Track Record, every past strong setup to ${dayInWords(upTo)}` } : null,
    risk,
  };
}

/** Null when it could not be read in time. It never stops an order: the page says the evidence was not read. */
export async function readPracticeEvidence(symbol: string, now: Date = new Date()): Promise<PracticeEvidence | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      read(symbol, now).catch(() => null),
      new Promise<null>((done) => { timer = setTimeout(() => done(null), EVIDENCE_LIMIT_MS); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

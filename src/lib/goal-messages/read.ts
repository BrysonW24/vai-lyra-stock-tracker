/**
 * The reader's own goal messages, as they were kept when each was sent, and what the prices did around them.
 *
 * `client` is always the reader's own, so row-level security gives them their own messages and no one else's.
 * Nothing is written and nothing is sent. Closes are read as every daily close is (readDailyCloses).
 */
import { cacheGet, cacheSet } from '@/lib/cache';
import { addDays } from '@/lib/circle/briefing-edition';
import { sydneyDay } from '@/lib/circle/full-read-data';
import { strongMoves } from '@/lib/circle/goal-ideas';
import { rows } from '@/lib/circle/read-sources';
import { exchangeOf, tradingDaysBetween } from '@/lib/market-calendar';
import { readDailyCloses } from '@/lib/market/daily-closes';
import { SCORE_CHANGED_ON, type ScoreTestRow } from '@/lib/score-test';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { fetchAllRows } from '@/lib/supabase/paging';
import { WIN_THRESHOLD_PCT } from '@/lib/track-record';
import { UNIVERSE_TICKERS } from '@/lib/universe';
import { becameOf, finishedCloses, movedTogether, runLine, type Became, type Closes, type Span, type Together } from './since';
import { dayBefore, readSaid, type SaidIdea, type SaidMessage } from './words';

/** One a day, so this is about six weeks: every idea in it has a year of closes behind it. */
export const MESSAGES_SHOWN = 30;

export interface KeptMessage {
  /** The Sydney day it was sent, YYYY-MM-DD. */
  day: string;
  said: SaidMessage;
}

/** The newest messages first. It throws when they could not be read, which is never "none yet". */
export async function readKeptMessages(client: SupabaseLike, userId: string): Promise<KeptMessage[]> {
  const kept = await rows<{ body: string | null; symbol: string | null; created_at: string }>(
    client.from('notification_events').select('body, symbol, created_at').eq('user_id', userId).eq('type', 'goal_message').order('created_at', { ascending: false }).limit(MESSAGES_SHOWN),
  );
  return kept.flatMap(({ body, symbol, created_at }) => {
    const at = Date.parse(created_at);
    if (!body || Number.isNaN(at)) return [];
    const day = sydneyDay(at);
    return [{ day, said: readSaid(body, symbol, day) }];
  });
}

/** One read a company, however many cards ask for it. */
export type ClosesReader = (symbol: string) => Promise<Closes | null>;
export function closesReader(read: typeof readDailyCloses = readDailyCloses): ClosesReader {
  const asked = new Map<string, Promise<Closes | null>>();
  return (symbol) => {
    const found = asked.get(symbol) ?? read(symbol, '1y').then(finishedCloses).catch(() => null);
    asked.set(symbol, found);
    return found;
  };
}

/** The ticker of the reader's company, from the name the message gave it. Null when it is not on file. */
async function symbolOf(client: SupabaseLike, company: string): Promise<string | null> {
  const found = await rows<{ symbol: string | null }>(client.from('stock_tickers').select('symbol').eq('company_name', company).order('symbol').limit(1)).catch(() => []);
  // A company with no name on file was told by its ticker.
  return found[0]?.symbol ?? UNIVERSE_TICKERS.find((t) => t.name === company || t.symbol === company)?.symbol ?? null;
}

const OUTCOME_COLUMNS = 'symbol, signal_status, signal_candle_time, return_1d, return_5d, return_20d, return_60d';
const KEEP_BARS_SECONDS = 86_400;

/**
 * The past setups one by one, worst first, as they stood on the message's day: those whose 20 trading days were up by
 * then. The message kept their count and their worst, and not each one, so they are drawn only when what is stored
 * today still gives that same count and that same worst. Otherwise null, and the count stands without a picture.
 */
export async function readSetupBars(client: SupabaseLike, idea: SaidIdea, day: string): Promise<number[] | null> {
  const { setups, worst } = idea;
  const on = setups?.on ? dayBefore(setups.on, day) : null;
  if (!setups || !on) return null;
  const key = `goal-message:setups:${on}:${setups.rose}:${setups.of}:${worst ?? 'unsaid'}`;
  const known = await cacheGet<number[]>(key).catch(() => null);
  if (Array.isArray(known)) return known;
  const since = SCORE_CHANGED_ON ? new Date(SCORE_CHANGED_ON).toISOString() : '1970-01-01T00:00:00Z';
  const outcomes = () => client.from('signal_outcomes').select(OUTCOME_COLUMNS).gte('signal_candle_time', since);
  const [first, strong] = await Promise.all([
    // The stretches are counted from the first scan of any kind, so that one is read too.
    rows<ScoreTestRow>(outcomes().order('signal_candle_time').limit(1)),
    // 20 trading days are never fewer than 26 days on the calendar.
    fetchAllRows<ScoreTestRow>((from, to) => outcomes().eq('signal_status', 'strong_setup').lt('signal_candle_time', `${addDays(on, -25)}T00:00:00Z`).order('id').range(from, to)),
  ]);
  if (!strong.complete || !first.length) return null;
  // The labelling runs overnight, so a setup's last day may count on the message's day or only the day after.
  for (const need of [setups.days, setups.days + 1]) {
    const ready = strong.rows.filter((row) => row.symbol && row.signal_candle_time && tradingDaysBetween(row.signal_candle_time.slice(0, 10), on, exchangeOf(row.symbol)) >= need);
    // The first scan only sets where the stretches start: one that was itself a setup is in `ready` when it counts.
    const moves = strongMoves([{ ...first[0]!, signal_status: 'start' }, ...ready]).sort((a, b) => a - b);
    const agrees = moves.length === setups.of && moves.filter((move) => move > WIN_THRESHOLD_PCT).length === setups.rose && (worst === null || Math.abs(Math.abs(moves[0]!) - worst) <= 0.5);
    if (agrees) {
      await cacheSet(key, moves, KEEP_BARS_SECONDS).catch(() => false);
      return moves;
    }
  }
  return null;
}

export interface MessagePictures {
  became: Became;
  /** The reader's own company, when its ticker is on file, and how the two moved together. */
  peer: { symbol: string; together: Together | null } | null;
  bars: number[] | null;
  run: Span | null;
}

/** What is drawn for one opened message. Each part is read on its own, so one that fails leaves the others standing. */
export async function readPictures(client: SupabaseLike, idea: SaidIdea, day: string, closes: ClosesReader): Promise<MessagePictures> {
  const [mine, peerSymbol, bars] = await Promise.all([
    closes(idea.symbol),
    idea.tie ? symbolOf(client, idea.tie.company) : null,
    readSetupBars(client, idea, day).catch(() => null),
  ]);
  // Two markets do not trade the same days, so "the same way on the same day" cannot be asked of them.
  const theirs = peerSymbol && exchangeOf(peerSymbol) === exchangeOf(idea.symbol) ? await closes(peerSymbol) : null;
  return {
    became: becameOf(mine, idea.closeOn),
    peer: peerSymbol ? { symbol: peerSymbol, together: movedTogether(mine, theirs, idea.closeOn) } : null,
    bars,
    run: runLine(mine, idea.run),
  };
}

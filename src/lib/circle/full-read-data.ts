/** What the Full read page shows: the market part read once for everyone, the reader's own part for them. */
import { cacheGet, cacheSet } from '@/lib/cache';
import { SMALL_CONTRACT_KIND } from '@/lib/ingestion/new-contracts';
import { EODHD_ASX_SOURCE, readAsxDirectory, readAsxQuote } from '@/lib/market/eodhd-asx';
import { lookupMarketQuote, type MarketQuote } from '@/lib/market/quote';
import { SYDNEY } from '@/lib/notifications/briefing-mode';
import { readSecFilings } from '@/lib/sec/filings-live';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { getWorldSnapshot } from '@/lib/world/fetch';
import { marketHeadlines } from '@/lib/world/news';
import { marketSections, ownSections, type Award, type FullSection, type MarketInputs } from './full-read';
import { livePulse } from './pulse-live';
import { companyInputs, marketInputs, optional, ownNames, scanInputs, type LiveSources } from './read-sources';

/** As long as the world board is kept. */
const KEEP_SECONDS = 600;

export interface MarketRead {
  /** When the parts were read, ISO. */
  readAt: string;
  /** False when the world board could not be read: the sections drawn from it are missing, and the page says so. */
  boardRead: boolean;
  sections: FullSection[];
}

export const sydneyDay = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: SYDNEY });

const DATA_CENTRES = ['NXT.AX', 'GMG.AX'];

/** The two names straight from the capped ASX feed. The release check uses this: it is the feed it checks. */
export async function asxFeedPair(ms: number): Promise<MarketQuote[]> {
  if (!(await readAsxDirectory()).length) return [];
  const pair = await Promise.all(DATA_CENTRES.map((symbol) => readAsxQuote(symbol, new Date(ms))));
  return pair.filter((q) => q !== null);
}

/** The Sydney clock of an instant: its calendar day and minutes past midnight. */
function sydneyClock(ms: number): { day: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-AU', { timeZone: SYDNEY, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(ms));
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { day: sydneyDay(ms), minutes: part('hour') * 60 + part('minute') };
}

/** The ASX closing auction prints at about 4:10pm Sydney; a price stamped before that is not a close. */
const ASX_CLOSE_MINUTES = 16 * 60 + 10;

/**
 * A quote from the first source as a completed ASX close, or null when it is not one: it must be a
 * valid AUD price with the close before it and the instant it is from, and that instant must be a
 * day's closing print (4:10pm Sydney or later) - never a price from the middle of a session.
 */
export function settledAsxClose(quote: MarketQuote, ms: number): MarketQuote | null {
  const at = Date.parse(quote.asOf ?? '');
  if (!quote.valid || quote.currency !== 'AUD' || !quote.price || !quote.previousClose || !Number.isFinite(at) || at > ms) return null;
  const stamped = sydneyClock(at);
  return stamped.minutes >= ASX_CLOSE_MINUTES ? { ...quote, sessionDate: stamped.day } : null;
}

/**
 * The two Australian data-centre names on Lyra's board. The first source is asked first and costs
 * nothing; the capped ASX feed is asked only for a name the first source could not give a completed
 * close for, so the feed's shared daily allowance is not spent on a read the first source can serve.
 */
export async function dataCentreQuotes(
  ms: number,
  io: { first: (symbol: string) => Promise<MarketQuote>; feed: (symbol: string, now: Date) => Promise<MarketQuote | null> } = { first: lookupMarketQuote, feed: readAsxQuote },
): Promise<MarketQuote[]> {
  const pair = await Promise.all(
    DATA_CENTRES.map(async (symbol) => {
      const quote = await io.first(symbol).catch(() => null);
      // The price lookup may itself have fallen back to the feed for a signed-in reader: that answer is already a close.
      if (quote?.valid && quote.source === EODHD_ASX_SOURCE) return quote;
      return (quote && settledAsxClose({ ...quote, symbol }, ms)) ?? io.feed(symbol, new Date(ms));
    }),
  );
  return pair.filter((q) => q !== null);
}

const live = (client: SupabaseLike | null): LiveSources => ({
  client,
  world: (ms) => getWorldSnapshot(ms),
  headlines: (ms) => marketHeadlines(ms),
  filings: async (ms) => (await readSecFilings({ nowMs: ms, budgetMs: 4_000 })).rows,
  // A page waits less than a scheduled read does: past eight seconds it goes without the company moves.
  pulse: livePulse(client, { deadlineMs: 8_000 }),
});

let inFlight: Promise<MarketRead> | null = null;

/** The part that is the same for every reader. Kept for ten minutes, and only when the board was read. */
export async function readMarketPart(client: SupabaseLike | null, ms: number, io: LiveSources = live(client)): Promise<MarketRead> {
  const date = sydneyDay(ms);
  const key = `full-read:v2:${date}`;
  const kept = await cacheGet<MarketRead>(key);
  if (kept) return kept;
  inFlight ??= (async () => {
    const [market, company, awards, funds] = await Promise.all([
      marketInputs(io, ms),
      companyInputs(client, ms),
      // The week's largest contracts, and those small companies won, are in the same table under kinds of their own.
      optional<Award>(client, (db) => db.from('gov_awards').select('agency,recipient,award_date,amount_text,source_url').neq('kind', 'new_contract').neq('kind', SMALL_CONTRACT_KIND).order('award_date', { ascending: false }).limit(40)),
      optional<NonNullable<MarketInputs['funds']>[number]>(client, (db) =>
        db.from('investor_filings').select('manager_id,period_end,filing_date,form,cik,accession,positions').order('filing_date', { ascending: false }).limit(32),
      ),
    ]);
    const read = { readAt: new Date(ms).toISOString(), boardRead: market.world !== null, sections: marketSections({ ...market, ...company, awards, funds }, ms, date) };
    if (market.world) await cacheSet(key, read, KEEP_SECONDS);
    return read;
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

/** The reader's own names and the day's setups. `own` is the reader's client, so the database returns only their rows. */
export async function readOwnPart(
  { shared, own, user }: { shared: SupabaseLike; own: SupabaseLike; user: string },
  ms: number,
  io: Pick<LiveSources, 'world'> & { asx: (ms: number) => Promise<MarketQuote[]> } = { world: (at) => getWorldSnapshot(at), asx: dataCentreQuotes },
): Promise<FullSection[]> {
  const [scan, company, names, world, asx] = await Promise.all([scanInputs(shared, ms), companyInputs(shared, ms), ownNames(own, user), io.world(ms).catch(() => null), io.asx(ms).catch(() => [])]);
  return ownSections({ ...scan, ...company, ...names, world, asx }, sydneyDay(ms));
}

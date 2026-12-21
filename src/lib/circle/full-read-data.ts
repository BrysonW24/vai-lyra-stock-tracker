/** What the Full read page shows: the market part read once for everyone, the reader's own part for them. */
import { cacheGet, cacheSet } from '@/lib/cache';
import { readAsxDirectory, readAsxQuote } from '@/lib/market/eodhd-asx';
import type { MarketQuote } from '@/lib/market/quote';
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

/** The two Australian data-centre names on Lyra's board, within the ASX source's own daily cap. */
export async function dataCentreQuotes(ms: number): Promise<MarketQuote[]> {
  if (!(await readAsxDirectory()).length) return [];
  const pair = await Promise.all(['NXT.AX', 'GMG.AX'].map((symbol) => readAsxQuote(symbol, new Date(ms))));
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
      // The week's largest contracts are kept in the same table under their own kind, and have their own reader.
      optional<Award>(client, (db) => db.from('gov_awards').select('agency,recipient,award_date,amount_text,source_url').neq('kind', 'new_contract').order('award_date', { ascending: false }).limit(40)),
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

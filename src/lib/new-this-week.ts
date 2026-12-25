/**
 * What is new in the last seven days, for Home's "New this week": small companies turning up, US contracts and themes.
 * Each count is read on its own. One that could not be read, or whose source has stopped, is null and never nought.
 */
import { readNewContracts } from '@/lib/ingestion/new-contracts';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { getSmallCapCompanies } from '@/lib/world-radar';
import { readThemeRanks, type ThemeRanks } from '@/lib/world/theme-ranks';
import type { DashboardData } from '@/types/scanner';

const DAY_MS = 86_400_000;
/** A source older than this has stopped (a long weekend is four days), so what it lacks is not "nothing new". */
const STOPPED_DAYS = 5;
/** Home gives the slowest read this long, then says that figure did not load. */
export const NEW_THIS_WEEK_WAIT_MS = 4_000;
/** The week's list holds the largest 25 a read, a few reads a day. Well past what a week can hold. */
const CONTRACTS_READ = 500;

export interface NewThisWeek {
  /** The first day counted, YYYY-MM-DD in UTC. */
  since: string;
  /** Small companies in Lyra's research that are a strong setup now and were not in the week before. */
  smallCaps: string[] | null;
  /** New US contracts, among the week's largest, whose buyer named a company Lyra follows. */
  contracts: number | null;
  /** Themes in the week's top five by average price move that were not in it a week ago. */
  themes: string[] | null;
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const recent = (when: string | null | undefined, now: number) => Boolean(when) && now - Date.parse(when!) <= STOPPED_DAYS * DAY_MS;

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- the Supabase client's builder types are not exported usefully */
type Db = { from: (table: string) => any };

async function smallCapsTurningUp(db: Db, data: DashboardData, now: number): Promise<string[] | null> {
  const scanned = data.signals.filter((signal) => !signal.sample);
  if (data.unavailable || !scanned.some((signal) => recent(signal.scoredDay, now))) return null;
  const small = new Set(getSmallCapCompanies().map((company) => company.symbol));
  const strong = [...new Set(scanned.filter((signal) => signal.status === 'strong_setup' && small.has(signal.symbol)).map((signal) => signal.symbol))];
  if (strong.length === 0) return [];
  // Each name's first strong scan of the last fortnight: inside the week, it is new this week.
  const { data: rows, error } = await db
    .from('stock_tickers')
    .select('symbol, stock_signals(candle_time)')
    .in('symbol', strong)
    .eq('stock_signals.signal_status', 'strong_setup')
    .gte('stock_signals.candle_time', new Date(now - 14 * DAY_MS).toISOString())
    .order('candle_time', { referencedTable: 'stock_signals', ascending: true })
    .limit(1, { referencedTable: 'stock_signals' });
  if (error || !Array.isArray(rows)) return null;
  const first = new Map((rows as Array<{ symbol: string; stock_signals?: Array<{ candle_time: string }> | null }>).map((row) => [row.symbol, row.stock_signals?.[0]?.candle_time]));
  if (strong.some((symbol) => !first.get(symbol))) return null;
  return strong.filter((symbol) => Date.parse(first.get(symbol)!) >= now - 7 * DAY_MS).sort();
}

async function newContracts(db: Db, now: number): Promise<number | null> {
  const list = await readNewContracts(db, new Date(now), CONTRACTS_READ);
  if (list.status !== 'ok' || !list.contracts.some((contract) => recent(contract.readAt, now))) return null;
  return list.contracts.filter((contract) => contract.tickers.length > 0).length;
}

function newThemes(ranks: ThemeRanks, now: number): string[] | null {
  if (ranks.status !== 'ok' || !recent(ranks.asOf, now)) return null;
  return ranks.themes.filter((theme) => theme.newInTopFive).map((theme) => theme.label);
}

/** Never throws, and never takes longer than `waitMs`. */
export async function readNewThisWeek(db: SupabaseLike | null, data: DashboardData, { now = Date.now(), waitMs = NEW_THIS_WEEK_WAIT_MS, ranks = readThemeRanks }: { now?: number; waitMs?: number; ranks?: (nowMs: number) => Promise<ThemeRanks> } = {}): Promise<NewThisWeek> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), waitMs); });
  const inTime = <T,>(read: () => Promise<T | null>): Promise<T | null> => Promise.race([Promise.resolve().then(read).catch(() => null), late]);
  const [smallCaps, contracts, themes] = await Promise.all([
    inTime(async () => (db ? smallCapsTurningUp(db as unknown as Db, data, now) : null)),
    inTime(async () => (db ? newContracts(db as unknown as Db, now) : null)),
    inTime(async () => newThemes(await ranks(now), now)),
  ]);
  clearTimeout(timer);
  return { since: isoDay(now - 7 * DAY_MS), smallCaps, contracts, themes };
}

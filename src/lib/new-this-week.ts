/**
 * What is new in the last seven days, for Home's "New this week": small companies turning up, US contracts and themes.
 * Each count is read on its own. One that could not be read, or whose source has stopped, is null and never nought.
 */
import { readNewContracts, type NewContractList } from '@/lib/ingestion/new-contracts';
import { doneWithin } from '@/lib/done-within';
import { buildStrongDays, type StrongDay } from '@/lib/live-signals';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { getSmallCapCompanies } from '@/lib/world-radar';
import { readThemeRanksOrLast, type ThemeRanks } from '@/lib/world/theme-ranks';
import type { DashboardData } from '@/types/scanner';

const DAY_MS = 86_400_000;
/** A source older than this has stopped (a long weekend is four days), so what it lacks is not "nothing new". */
const STOPPED_DAYS = 5;
/** Home gives the slowest read this long, then says that figure did not load. Room for the themes' second try. */
export const NEW_THIS_WEEK_WAIT_MS = 6_500;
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
  /** Set when the newest closes did not load: the day the themes above run to, YYYY-MM-DD. */
  themesTo?: string;
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const recent = (when: string | null | undefined, now: number) => Boolean(when) && now - Date.parse(when!) <= STOPPED_DAYS * DAY_MS;

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- the Supabase client's builder types are not exported usefully */
type Db = { from: (table: string) => any };

type StrongDays = (symbol: string, days: number, nowMs: number) => Promise<StrongDay[]>;

/**
 * Both ends are the one score, from daily closes: the one each name's row shows. The scan's stored rows are scored on
 * hourly bars, and a name can be strong on one and not on the other, so they are never set beside it.
 */
async function smallCapsTurningUp(data: DashboardData, now: number, strongDays: StrongDays): Promise<string[] | null> {
  const scanned = data.signals.filter((signal) => !signal.sample);
  if (data.unavailable || !scanned.some((signal) => recent(signal.scoredDay, now))) return null;
  const small = new Set(getSmallCapCompanies().map((company) => company.symbol));
  const strong = [...new Set(scanned.filter((signal) => signal.status === 'strong_setup' && small.has(signal.symbol)).map((signal) => signal.symbol))];
  const [since, before] = [isoDay(now - 7 * DAY_MS), isoDay(now - 14 * DAY_MS)];
  const read = await Promise.all(strong.map(async (symbol) => ({ symbol, days: (await strongDays(symbol, 14, now)).filter(({ day }) => day >= before) })));
  // Without a recent session, or one from the week before to set it beside, nobody can say whether a name is new.
  if (read.some(({ days }) => !recent(days.at(-1)?.day, now) || !days.some(({ day }) => day < since))) return null;
  return read.filter(({ days }) => days.at(-1)!.strong && !days.some(({ day, strong: was }) => was && day < since)).map(({ symbol }) => symbol).sort();
}

/** One of the week's new contracts, as it was read from USAspending. */
export type WeekContract = Extract<NewContractList, { status: 'ok' }>['contracts'][number];

export interface WeekContracts {
  /** The first and last day counted, YYYY-MM-DD in UTC. */
  since: string;
  to: string;
  /** The newest read among the week's contracts, whoever they went to. */
  readAt: string;
  /** Those whose buyer named a company Lyra follows, largest first. */
  contracts: WeekContract[];
}

/**
 * The week's new contracts, for Home's count and for the page the count opens: one read, so the page lists exactly the
 * ones Home counted. Null when it could not be read, or the source has stopped, which is never none.
 */
async function weekContracts(db: Db, now: number): Promise<WeekContracts | null> {
  const list = await readNewContracts(db, new Date(now), CONTRACTS_READ);
  if (list.status !== 'ok' || !list.contracts.some((contract) => recent(contract.readAt, now))) return null;
  const readAt = list.contracts.map((contract) => contract.readAt).reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a));
  return { since: isoDay(now - 7 * DAY_MS), to: isoDay(now), readAt, contracts: list.contracts.filter((contract) => contract.tickers.length > 0) };
}

/** The same for the Government contracts page. Never throws, and never takes longer than `waitMs`. */
export async function readWeekContracts(db: SupabaseLike | null, { now = Date.now(), waitMs = NEW_THIS_WEEK_WAIT_MS }: { now?: number; waitMs?: number } = {}): Promise<WeekContracts | null> {
  if (!db) return null;
  let read: WeekContracts | null = null;
  const work = weekContracts(db as unknown as Db, now).then((week) => { read = week; }).catch(() => undefined);
  return (await doneWithin(work, waitMs)) ? read : null;
}

function newThemes(ranks: ThemeRanks, now: number): Pick<NewThisWeek, 'themes' | 'themesTo'> | null {
  if (ranks.status !== 'ok' || !recent(ranks.asOf, now)) return null;
  return { themes: ranks.themes.filter((theme) => theme.newInTopFive).map((theme) => theme.label), ...(ranks.old ? { themesTo: ranks.asOf } : {}) };
}

/** Never throws, and never takes longer than `waitMs`. */
export async function readNewThisWeek(db: SupabaseLike | null, data: DashboardData, { now = Date.now(), waitMs = NEW_THIS_WEEK_WAIT_MS, ranks = readThemeRanksOrLast, strongDays = buildStrongDays }: { now?: number; waitMs?: number; ranks?: (nowMs: number) => Promise<ThemeRanks>; strongDays?: StrongDays } = {}): Promise<NewThisWeek> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), waitMs); });
  const inTime = <T,>(read: () => Promise<T | null>): Promise<T | null> => Promise.race([Promise.resolve().then(read).catch(() => null), late]);
  const [smallCaps, contracts, themes] = await Promise.all([
    inTime(() => smallCapsTurningUp(data, now, strongDays)),
    inTime(async () => (db ? (await weekContracts(db as unknown as Db, now))?.contracts.length ?? null : null)),
    inTime(async () => newThemes(await ranks(now), now)),
  ]);
  clearTimeout(timer);
  return { since: isoDay(now - 7 * DAY_MS), smallCaps, contracts, ...(themes ?? { themes: null }) };
}

/**
 * Which companies the daily goal message may show, strongest first, from what Lyra has stored.
 *
 * Pure: rows in, `Idea[]` out. The message (goal-note.ts) then picks for one reader: it skips their own names,
 * anything shown in the last four weeks and anything a read showed that day, and puts a company in the same
 * industry as one of theirs first. Nothing here knows who is reading.
 *
 * A company is offered only when something is new about it: its own insiders bought, or it is a strong setup at
 * the last session. Growing revenue is true of most of them on any day, so it supports a reason and is never one.
 *
 * Any part that could not be read comes in as null, and then nothing is chosen: a company must not be shown
 * without the results date, or the market test's result, that a failed read hid.
 *
 * A figure with no source or no day is left out. So is a price move of half or more, which in stored prices is
 * more often a share split than a move.
 */
import { finite, nameDays, type Company, type Earning, type Scan } from '@/lib/circle/briefing-edition';
import { isDay, type DayClose, type Idea, type OwnName, type Reason, type Risk, type SetupRecord } from '@/lib/circle/goal-note';
import { INSIDER_WINDOW_DAYS, insiderReason } from '@/lib/ingestion/sourced-reasons';
import { closeOn, exchangeOf, tradingDaysBetween } from '@/lib/market-calendar';
import { oncePerStretch, SCORE_CHANGED_ON, testScore, type ScoreTestRow } from '@/lib/score-test';
import { WIN_THRESHOLD_PCT } from '@/lib/track-record';

/** A setup from an older session than this is not today's. */
const SETUP_DAYS = 5;
const SPLIT_PCT = 50;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** A company's newest quarter of sales against the same quarter a year before, from its own SEC filing. */
export interface QuarterSales {
  symbol: string;
  /** Percent. */
  growth: number | null;
  quarterTo: string;
  /** The filing it was first reported in, and the day that was filed. */
  source: string | null;
  filed: string;
}

/** A row of insider_buys. */
export type InsiderRow = Record<string, unknown>;

/** What a company is chosen from. A part is null when it could not be read, and empty when there is none. */
export interface GoalIdeaRows {
  /** The Sydney day it is chosen for, as YYYY-MM-DD. */
  date: string;
  /** The scan's last hourly bar, the last bar of the session before, and the last bar about 30 days earlier. */
  scans: Scan[] | null;
  prior: Scan[] | null;
  month: Scan[] | null;
  /**
   * Each of those companies' closing prices from that bar about 30 days earlier to the last one, a row a company
   * a day. Null or left out when they could not be read: the run is then still told, with no line to draw.
   */
  closes?: Array<DayClose & { symbol: string }> | null;
  /** Where the scan's prices come from, as stored with them. */
  priceSource: string | null;
  companies: Company[] | null;
  /** Every stored filing, planned ones too: a correction can be the one that says a purchase was planned. */
  insiders: InsiderRow[] | null;
  sales: QuarterSales[] | null;
  /** Results dates still to come, with when each was read. */
  earnings: Array<Earning & { readAt: string | null }> | null;
  /** Every labelled setup, with its yardsticks: the same rows the Track Record tests. */
  outcomes: ScoreTestRow[] | null;
  /** The day those setups were last labelled. */
  labelledOn: string | null;
}

const name = (symbol: string | null | undefined) => (symbol ?? '').trim().toUpperCase();
const daysFrom = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const sydneyDay = (at: string | null) => (at && !Number.isNaN(Date.parse(at)) ? new Date(at).toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' }) : null);

/**
 * A stored source's name as a reader knows it, or null when there is none. Finnhub's terms are not settled, so nothing
 * from it is told in this message: a figure without a source is left out.
 */
export function sourceName(source: string | null | undefined): string | null {
  const text = source?.trim();
  if (!text || /finnhub/i.test(text)) return null;
  return /yahoo|yfinance/i.test(text) ? 'Yahoo Finance' : text;
}

/** A line needs a middle: two ends alone are the figure already told. */
const FEWEST_CLOSES = 3;

/**
 * One company's closes for the line of its run, the oldest first, or null when they are not the same run the figure
 * tells: the line must start at the price and day the run is measured from and end at the price and day it is for,
 * with a close for every day its own exchange traded between, and no other. A line that ends anywhere else would not
 * agree with the figure beside it, and one with a day missing would be drawn as if that day had not been.
 */
export function runCloses(all: GoalIdeaRows['closes'], symbol: string, from: DayClose, to: DayClose): DayClose[] | null {
  const mine = (all ?? []).filter((row) => name(row.symbol) === symbol && isDay(row.on) && Number.isFinite(row.close) && row.close > 0).sort((a, b) => a.on.localeCompare(b.on));
  if (mine.length < FEWEST_CLOSES || new Set(mine.map((row) => row.on)).size !== mine.length) return null;
  const same = (a: DayClose, b: DayClose) => a.on === b.on && Math.abs(a.close - b.close) <= Math.abs(b.close) * 1e-6;
  if (!same(mine[0]!, from) || !same(mine[mine.length - 1]!, to)) return null;
  // Both ends are counted. Each close is a day that market closed, so the right number of them is every such day.
  if (mine.length !== tradingDaysBetween(from.on, to.on, exchangeOf(symbol)) + 1) return null;
  return mine.map(({ on, close }) => ({ on, close }));
}

/** Each strong setup's move over the next 20 trading days, in percent, counted as `strongRecord` counts them. */
export function strongMoves(outcomes: ScoreTestRow[]): number[] {
  const since = SCORE_CHANGED_ON ? Date.parse(SCORE_CHANGED_ON) : -Infinity;
  const at = (row: ScoreTestRow) => Date.parse(row.signal_candle_time ?? '');
  const live = outcomes.filter((row) => row.symbol && at(row) >= since);
  const from = live.reduce((first, row) => Math.min(first, at(row)), Infinity);
  return oncePerStretch(live.filter((row) => row.signal_status === 'strong_setup'), from).flatMap((row) => finite(row.return_20d) ?? []);
}

/**
 * What strong setups did over the next 20 trading days, each stock counted once in each four-week stretch, as the
 * market test counts them. The totals on the Track Record count every hourly signal, so a name that stayed strong
 * for a week would be told as dozens of setups. "Up" is up by more than the cost of a round trip.
 */
export function strongRecord(outcomes: ScoreTestRow[], on: string): SetupRecord | null {
  const moves = strongMoves(outcomes);
  if (!moves.length) return null;
  return {
    rose: moves.filter((move) => move > WIN_THRESHOLD_PCT).length,
    of: moves.length,
    days: 20,
    worst: moves.reduce((low, move) => Math.min(low, move)),
    mark: testScore(outcomes).passMark,
    source: 'Track Record',
    on,
  };
}

type Bought = Extract<Reason, { kind: 'insiders' }>;

/**
 * Each company's own insiders who bought on the open market, from the last 30 days of filings, each counted once.
 *
 * A corrected filing is stored beside the one it corrects, with nothing to say which it is. So the newest filing for
 * one buyer and one trading day is found first, and only then is it asked whether it counts: a correction that says
 * the purchase was planned, or had no value, takes the first filing out with it. Two filed on the same day cannot be
 * put in order, so the one that claims less is kept. A filing that gives no trading day cannot be matched to its
 * correction, so it is not told. One fault stays: a correction that changes the trading day counts beside the first.
 */
function insiderBuys(rows: InsiderRow[], symbols: ReadonlySet<string>, date: string): Map<string, Bought> {
  const latest = new Map<string, { symbol: string; owner: string; traded: string; usd: number; filed: string; url: string }>();
  for (const row of rows) {
    const { filed_on: filed, traded_on: traded, owner_cik: owner } = row;
    if (!owner || !isDay(filed) || !isDay(traded) || daysFrom(filed, date) < 0) continue;
    const read = insiderReason(row, symbols);
    const symbol = String(row.symbol).trim().toUpperCase();
    // Nothing to tell counts as no money, so on the same day it wins over a filing with some.
    const usd = read?.kind === 'insider_buy' ? read.valueUsd ?? 0 : 0;
    const same = `${symbol}/${owner}/${traded}`;
    const before = latest.get(same);
    if (!before || filed > before.filed || (filed === before.filed && usd < before.usd)) latest.set(same, { symbol, owner: String(owner), traded, usd, filed, url: read?.sourceUrl ?? '' });
  }
  const filings = new Map<string, Array<{ owner: string; usd: number; filed: string; url: string }>>();
  for (const f of latest.values()) {
    if (f.usd > 0 && f.traded <= f.filed && daysFrom(f.filed, date) <= INSIDER_WINDOW_DAYS) filings.set(f.symbol, [...(filings.get(f.symbol) ?? []), f]);
  }
  return new Map(
    [...filings].map(([symbol, list]) => {
      const newest = list.reduce((a, b) => (b.filed > a.filed ? b : a));
      return [symbol, {
        kind: 'insiders',
        people: new Set(list.map((f) => f.owner)).size,
        usd: list.reduce((sum, f) => sum + f.usd, 0),
        since: list.reduce((first, f) => (f.filed < first ? f.filed : first), newest.filed),
        source: 'SEC Form 4',
        on: newest.filed,
        key: newest.url,
      }];
    }),
  );
}

type Read = { [K in keyof GoalIdeaRows]: K extends 'priceSource' ? GoalIdeaRows[K] : NonNullable<GoalIdeaRows[K]> };
const allRead = (rows: GoalIdeaRows): rows is Read =>
  [rows.scans, rows.prior, rows.month, rows.companies, rows.insiders, rows.sales, rows.earnings, rows.outcomes, rows.labelledOn].every((part) => part !== null) &&
  // Without the yardstick columns the market test can only answer "too early", which would hide a fail.
  (!rows.outcomes!.length || rows.outcomes!.some((row) => row.scan_return_20d !== undefined && row.index_return_20d !== undefined));

/** The session the scan is from, and whether it is recent enough to tell a setup from. */
function sessionOf(rows: Read) {
  const { days, session } = nameDays(rows.scans, rows.prior);
  return { days, session, current: session !== null && daysFrom(session, rows.date) >= 0 && daysFrom(session, rows.date) <= SETUP_DAYS };
}

export interface LookedAt {
  /** How many companies had a price in the scan it was chosen from. */
  lookedAt: number;
  /** How many others could not be checked. */
  unchecked: number;
  /** YYYY-MM-DD: the day of those prices. Null when there is no recent scan. */
  pricesOn: string | null;
}

/** How many companies the choice was made from, so that a quiet day can say what was checked. Null when any part could not be read. */
export function companiesLookedAt(rows: GoalIdeaRows): LookedAt | null {
  if (!allRead(rows)) return null;
  const { days, session, current } = sessionOf(rows);
  const listed = new Set(rows.companies.flatMap((c) => (c.company_name?.trim() && c.industry?.trim() ? [name(c.symbol)] : [])));
  const lookedAt = current ? [...listed].filter((symbol) => (days.get(symbol)?.close ?? null) !== null).length : 0;
  return { lookedAt, unchecked: listed.size - lookedAt, pricesOn: current ? session : null };
}

/** The companies with something new about them, strongest first. Null when any part could not be read. */
export function goalIdeas(rows: GoalIdeaRows): Idea[] | null {
  if (!allRead(rows)) return null;
  const { date } = rows;
  const { days, session, current } = sessionOf(rows);
  const then = nameDays(rows.month, []);
  const lastBar = Math.max(...rows.scans.map((s) => Date.parse(s.candle_time)));
  // The day's last bar opens within the hour before the close. An earlier one is not a closing price.
  const closed = current && session !== null && lastBar + HOUR >= closeOn(session).getTime();
  const priceSource = sourceName(rows.priceSource);
  const counted = strongRecord(rows.outcomes, rows.labelledOn);
  // The picture draws a bar for each one, so each one's move goes with the count.
  const record = counted && { ...counted, moves: strongMoves(rows.outcomes).sort((a, b) => a - b), cost: WIN_THRESHOLD_PCT };

  // With no industry on file it may be a fund, which is not a company to look at.
  const companies = new Map(rows.companies.flatMap((c) => (c.company_name?.trim() && c.industry?.trim() ? [[name(c.symbol), c] as const] : [])));
  const bought = insiderBuys(rows.insiders, new Set(companies.keys()), date);
  const sold = new Map<string, QuarterSales>();
  for (const row of rows.sales) if (isDay(row.quarterTo) && row.quarterTo > (sold.get(name(row.symbol))?.quarterTo ?? '')) sold.set(name(row.symbol), row);
  const due = new Map<string, Read['earnings'][number]>();
  for (const row of rows.earnings) if (isDay(row.date) && row.date >= date && row.date < (due.get(name(row.symbol))?.date ?? '9999')) due.set(name(row.symbol), row);

  const believed = (move: number | null) => (move !== null && Math.abs(move) < SPLIT_PCT ? move : null);

  const found = [...companies].flatMap(([symbol, company]) => {
    const day = current ? days.get(symbol) : undefined;
    const insiders = bought.get(symbol);
    const strong = day?.status === 'strong_setup' && day.score !== null ? day.score : null;
    if (!insiders && strong === null) return [];

    const reasons: Reason[] = insiders ? [insiders] : [];
    const risks: Risk[] = [];
    if (strong !== null && session) reasons.push({ kind: 'setup', score: strong, word: 'strong setup', source: 'Lyra', on: session, ...(record ? { record } : {}) });

    const quarter = sold.get(symbol);
    const growth = finite(quarter?.growth);
    const growthSource = sourceName(quarter?.source);
    if (growth && growthSource) (growth > 0 ? reasons : risks).push({ kind: 'revenue', pct: growth, quarterTo: quarter!.quarterTo, source: growthSource, on: quarter!.filed });

    const results = due.get(symbol);
    const [resultsSource, resultsRead] = [sourceName(results?.source), sydneyDay(results?.readAt ?? null)];
    if (results && resultsSource && resultsRead) risks.push({ kind: 'results', due: results.date, source: resultsSource, on: resultsRead });

    const close = closed && priceSource && day?.close ? day.close : null;
    const was = then.days.get(symbol)?.close ?? null;
    const run = close && was && then.session ? believed(100 * (close / was - 1)) : null;
    if (run !== null) {
      const closes = runCloses(rows.closes, symbol, { on: then.session!, close: was! }, { on: session!, close: close! });
      risks.push({ kind: 'run', pct: run, days: daysFrom(then.session!, session!), source: priceSource!, on: session!, ...(closes ? { closes } : {}) });
    }

    const idea: Idea = {
      symbol,
      company: company.company_name!.trim(),
      industry: company.industry!.trim(),
      price: close ? { value: close, change: believed(day!.change), source: priceSource!, on: session! } : null,
      reasons,
      risks,
      ...(growth === null || !growthSource ? { salesUnknown: true as const } : {}),
    };
    return [{ idea, people: insiders?.people ?? 0, usd: insiders?.usd ?? 0, score: strong ?? 0, growth: growth ?? 0 }];
  });
  // Insiders buying is the rarest and the only one done with their own money, so it leads.
  return found
    .sort((a, b) => b.people - a.people || b.usd - a.usd || b.score - a.score || b.growth - a.growth || a.idea.symbol.localeCompare(b.idea.symbol))
    .map((f) => f.idea);
}

/** The reader's own names with their companies, so that one is never shown to them and its industry can be matched. */
export function ownCompanies(holdings: string[], watched: string[], companies: Company[]): OwnName[] {
  const known = new Map(companies.map((c) => [name(c.symbol), c]));
  const held = new Set(holdings.map(name).filter(Boolean));
  return [...new Set([...held, ...watched.map(name).filter(Boolean)])].map((symbol) => ({
    symbol,
    company: known.get(symbol)?.company_name ?? null,
    industry: known.get(symbol)?.industry ?? null,
    held: held.has(symbol),
  }));
}

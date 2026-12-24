/**
 * What "The world today" shows, built from one run of the job. Every count is made here from the stored days, by
 * direction, over the charts that are current: a chart that is late or stuck is drawn as that and counted nowhere.
 */
import { WORLD_INSTRUMENTS } from '@/lib/world/instruments';
import { chartedInstruments } from '@/lib/world/charted';
import { CHARTS, FUNDS, FUND_MARKETS, fundTicker, madeByLyra, marketsOf, publisherOf, publishers, type ChartEntry, type FundEntry } from './registry';
import { storedBy, type DayRow, type PastRecord, type Run, type StoredChange, type Trend } from './read';
import { averageWords, changeWords, highWords, kindOf, levelLabel, levelWords, moveWords, type Frame } from './words';

/** `late`: a newer figure was due. `stuck`: the source keeps sending the same one. `none`: nothing stored yet. */
export type TileState = 'ok' | 'late' | 'stuck' | 'none';

export interface Tile {
  id: string;
  /** What the tile says, and the full name behind it. */
  short: string;
  name: string;
  state: TileState;
  trends: Record<Frame, Trend | null>;
}

export interface Market {
  key: string;
  title: string;
  /** The title where the full one doesn't fit. */
  short: string;
  /** `part` is the group's name inside a market cut in two. */
  groups: { title: string; part?: string; tiles: Tile[] }[];
}

export interface Turn {
  id: string;
  short: string;
  name: string;
  dir: 'up' | 'down';
}

export interface Changed {
  /** Charts with a change shown on the page, each counted once. */
  charts: number;
  /** The change to lead with: "S&P 500: month trend now rising". */
  lead: string | null;
  groups: { title: string; parts: { title: string | null; turns: Turn[] }[] }[];
  /** Charts whose turn today has carried on more, or less, often than usual, by the strict rule. */
  better: string[];
  worse: string[];
}

export interface Move {
  id: string;
  short: string;
  value: number;
  text: string;
}

export interface World {
  /** The session the figures close to. */
  day: string;
  charts: number;
  funds: number;
  markets: Market[];
  fundMarkets: Market[];
  changed: Changed;
  moves: Move[];
  /** Two charts that moved against their usual link, and whether that link is to lean the same way. */
  pair: { same: boolean; moves: [Move, Move] } | null;
  publishers: string;
}

const NO_TRENDS: Tile['trends'] = { d: null, w: null, m: null };
const stateOf = (why: string | null): TileState => (why === null ? 'ok' : why === 'not_updating' ? 'stuck' : 'late');

/** The day the page closes to: the US session of the run, or the one before when the US was shut. */
export function closesTo({ summary }: Run): string {
  return summary.summary.exchanges_closed?.find((shut) => shut.exchange === 'US')?.last_session ?? summary.as_of;
}

const weekdaysBetween = (from: string, to: string) => {
  let count = 0;
  for (const day = new Date(`${from}T12:00:00Z`); day.toISOString().slice(0, 10) < to; ) {
    day.setUTCDate(day.getUTCDate() + 1);
    if (day.getUTCDay() % 6 !== 0) count += 1;
  }
  return count;
};

/** Each chart's state and day. The summary names the charts that are not current; a day stored earlier cannot know it. */
export function daysOf(run: Run, charts: ChartEntry[] = CHARTS, funds: FundEntry[] = FUNDS) {
  const why = new Map((run.summary.summary.not_current ?? []).map((entry) => [entry.chart, entry.why]));
  const days = new Map<string, { state: TileState; row: DayRow | null }>();
  for (const chart of charts) {
    const row = run.rows.get(chart.id) ?? null;
    days.set(chart.id, { row, state: row ? stateOf(why.get(chart.name) ?? row.stale) : 'none' });
  }
  // The summary does not name funds, so a fund is late when its exchange's other prices are over a weekday ahead, as the job counts it.
  const newest = new Map<string, string>();
  for (const entry of [...charts, ...funds]) {
    const day = run.rows.get(entry.id)?.as_of;
    if (day && entry.exchange && day > (newest.get(entry.exchange) ?? '')) newest.set(entry.exchange, day);
  }
  for (const fund of funds) {
    const same = fund.same_as ? days.get(fund.same_as) : undefined;
    const row = run.rows.get(fund.id) ?? null;
    const late = row !== null && weekdaysBetween(row.as_of, newest.get(fund.exchange) ?? row.as_of) > 1;
    days.set(fund.id, same ?? { row, state: row ? stateOf(row.stale ?? (late ? 'behind' : null)) : 'none' });
  }
  return days;
}

const RANK = ['Month', '200 day', 'yearly', 'Week', '50 day', 'Day'];
const rankOf = (event: string) => {
  const kind = kindOf(event);
  return kind?.group === 'trend' || kind?.group === 'average' ? RANK.indexOf(kind.of) : kind?.group === 'yearly' ? 2 : 9;
};

export function worldOf(run: Run, charts: ChartEntry[] = CHARTS, funds: FundEntry[] = FUNDS, classes?: string[]): World {
  const days = daysOf(run, charts, funds);
  const alone = (chart: ChartEntry) => chart.alone ?? chart.short ?? chart.name;
  const tile = (entry: { id: string; name: string }, short: string): Tile => {
    const { state, row } = days.get(entry.id)!;
    return { id: entry.id, short, name: entry.name, state, trends: state === 'ok' && row ? { d: row.trend_d, w: row.trend_w, m: row.trend_m } : NO_TRENDS };
  };

  const current = charts.flatMap((chart) => {
    const { state, row } = days.get(chart.id)!;
    return state === 'ok' && row ? [{ chart, row }] : [];
  });
  // Momentum beginning to turn is on the chart's own page: most weeks it would name half the wall.
  const turns = current
    .filter(({ row }) => storedBy(row, run.summary))
    .flatMap(({ chart, row }) => row.changed_today.map((change) => ({ chart, change, kind: kindOf(change.event) })))
    .filter(({ kind }) => kind !== null && kind.group !== 'momentum');
  const part = (title: string | null, group: 'trend' | 'average' | 'yearly') => ({
    title,
    turns: turns
      .filter(({ kind }) => kind!.group === group && (title === null || ('of' in kind! && kind.of === title)))
      .map(({ chart, change }): Turn => ({ id: chart.id, short: alone(chart), name: chart.name, dir: change.dir }))
      .sort((a, b) => Number(a.dir === 'down') - Number(b.dir === 'down')),
  });
  const groups = [
    { title: 'Trend turned', parts: [part('Month', 'trend'), part('Week', 'trend'), part('Day', 'trend')] },
    { title: 'Crossed an average', parts: [part('200 day', 'average'), part('50 day', 'average')] },
    { title: 'Yearly high or low', parts: [part(null, 'yearly')] },
  ].map((group) => ({ ...group, parts: group.parts.filter(({ turns: some }) => some.length > 0) })).filter((group) => group.parts.length > 0);
  const first = [...turns].sort((a, b) => rankOf(a.change.event) - rankOf(b.change.event))[0];
  const leadWords = first && (first.kind!.group === 'trend' ? `${(first.kind as { of: string }).of.toLowerCase()} trend now ${first.change.dir === 'up' ? 'rising' : 'falling'}` : lower(changeWords(first.change)!));
  const judged = (verdict: string) => [...new Set(turns.filter(({ change }) => change.record?.verdict === verdict).map(({ chart }) => alone(chart)))];

  const move = (chart: ChartEntry, value: number): Move => ({ id: chart.id, short: alone(chart), value, text: moveWords(value, chart) });
  // One for each market, so a wild one does not fill the card. A change in points is not on the same scale as a percentage.
  const moves = marketsOf(charts, classes).flatMap(({ key }) => {
    const most = current.filter(({ chart, row }) => chart.class === key && chart.unit === 'percent' && row.chg20 !== null).sort((a, b) => Math.abs(b.row.chg20!) - Math.abs(a.row.chg20!))[0];
    return most ? [move(most.chart, most.row.chg20!)] : [];
  });
  const apart = current
    .flatMap(({ chart, row }) => {
      const other = current.find((entry) => entry.chart.id === row.divergence?.with);
      return row.divergence?.diverging && other && chart.unit === 'percent' && other.chart.unit === 'percent' && row.chg20 !== null && other.row.chg20 !== null ? [{ chart, row, other, link: row.divergence }] : [];
    })
    .sort((a, b) => Math.abs(b.link.z) + Math.abs(b.link.pair_z) - Math.abs(a.link.z) - Math.abs(a.link.pair_z))[0];

  return {
    day: closesTo(run),
    charts: charts.length,
    funds: funds.length,
    markets: marketsOf(charts, classes).map((market) => ({ ...market, groups: market.groups.map((group) => ({ title: group.title, part: group.part, tiles: group.charts.map((chart) => tile(chart, chart.short ?? chart.name)) })) })),
    fundMarkets: FUND_MARKETS.map((market) => ({ ...market, groups: [{ title: market.title, tiles: funds.filter((fund) => fund.exchange === market.key).map((fund) => tile(fund, fundTicker(fund))) }] })),
    changed: { charts: new Set(turns.map(({ chart }) => chart.id)).size, lead: first ? `${first.chart.name}: ${leadWords}` : null, groups, better: judged('better_than_usual'), worse: judged('worse_than_usual') },
    moves,
    pair: apart ? { same: apart.link.corr > 0, moves: [move(apart.chart, apart.row.chg20!), move(apart.other.chart, apart.other.row.chg20!)] } : null,
    publishers: publishers(charts),
  };
}

const lower = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

export interface ChartFacts {
  id: string;
  name: string;
  /** The group it is drawn in. */
  group: string;
  state: TileState;
  /** Who a late figure is awaited from. */
  publisher: string;
  /** The foot's words for where the figure comes from. */
  source: string;
  day: string | null;
  label: string;
  level: string | null;
  move: { text: string; tone: 'up' | 'down' | 'flat'; signed: boolean } | null;
  trends: Record<Frame, Trend | null>;
  changes: { title: string; dir: 'up' | 'down'; record: PastRecord | null }[];
  gaps: { name: string; value: string }[];
  /** A future that jumped as its contract may have changed: its turns are not counted that day. */
  held: boolean;
  /** The tab of Charts that draws its line, when one does. */
  line: string | null;
}

/** One chart's page. Null when the registry has no such chart. `run` is null when nothing could be read or is stored. */
export function factsOf(id: string, run: Run | null, charts: ChartEntry[] = CHARTS, funds: FundEntry[] = FUNDS): ChartFacts | null {
  const fund = funds.find((entry) => entry.id === id);
  const chart: ChartEntry | undefined = charts.find((entry) => entry.id === (fund?.same_as ?? id)) ?? (fund && { ...fund, class: '', source: 'yahoo', kind: 'fund' });
  if (!chart) return null;
  const { state, row } = (run && daysOf(run, charts, funds).get(id)) || { state: 'none' as const, row: null };
  const publisher = publisherOf(chart, charts);
  const group = fund ? FUND_MARKETS.find(({ key }) => key === fund.exchange)?.title ?? '' : marketsOf(charts).flatMap(({ groups }) => groups).find((some) => some.charts.includes(chart))?.title ?? '';
  const ok = state === 'ok' ? row : null;
  const gaps: ChartFacts['gaps'] = [];
  if (ok?.gap50 != null && ok.vs50) gaps.push({ name: '50 day average', value: averageWords(ok.gap50, ok.vs50, chart) });
  if (ok?.gap200 != null && ok.vs200) gaps.push({ name: '200 day average', value: averageWords(ok.gap200, ok.vs200, chart) });
  if (ok?.from_high != null) gaps.push({ name: 'Yearly high', value: highWords(ok.from_high, chart) });
  return {
    id,
    name: fund ? `${fundTicker(fund)} · ${fund.name}` : chart.name,
    group,
    state,
    publisher,
    source: madeByLyra(chart.source) ? `Worked out by Lyra from ${publisher} ${publisher === 'Yahoo' ? 'prices' : 'figures'}` : publisher === 'RBA' && row ? `Source: RBA ${row.as_of.slice(0, 4)}` : publisher,
    day: row?.as_of ?? null,
    label: levelLabel(chart),
    level: row ? levelWords(row.close, chart) : null,
    move: ok?.chg20 != null ? { text: moveWords(ok.chg20, chart), tone: ok.chg20 > 0 ? 'up' : ok.chg20 < 0 ? 'down' : 'flat', signed: chart.unit === 'percent' } : null,
    trends: ok ? { d: ok.trend_d, w: ok.trend_w, m: ok.trend_m } : NO_TRENDS,
    changes: (ok?.changed_today ?? []).flatMap((change: StoredChange) => {
      const title = changeWords(change);
      return title ? [{ title, dir: change.dir, record: change.record }] : [];
    }),
    gaps,
    held: ok?.held_as_roll ?? false,
    line: lineTab(chart.series),
  };
}

function lineTab(series: string): string | null {
  if (!WORLD_INSTRUMENTS.some(({ symbol }) => symbol === series)) return null;
  return (['Markets', 'Commodities'] as const).find((tab) => chartedInstruments(tab).some(({ symbol }) => symbol === series)) ?? null;
}

const NEXT = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'long' });
/** The job starts at 9:10pm GMT and takes about five minutes. */
const READY = { hour: 21, minute: 15 };

/** "Next read: Tuesday, about 8:15am.", on the Sydney days with no read of their own. Null on the others. */
export function nextRead(now: Date): string | null {
  const today = NEXT.format(now);
  if (today !== 'Sunday' && today !== 'Monday') return null;
  const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), READY.hour, READY.minute));
  while (at <= now || at.getUTCDay() % 6 === 0) at.setUTCDate(at.getUTCDate() + 1);
  const time = at.toLocaleTimeString('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '').toLowerCase();
  return `Next read: ${NEXT.format(at)}, about ${time}.`;
}

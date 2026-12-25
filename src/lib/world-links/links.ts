/**
 * What "How they connect" draws, from the stored rows. Server only: it reads the registry and the list of links.
 * The words and the lines come from the job's verdict, never from the strength alone.
 */
import connections from '../../../lyra-harness/connections.json';
import { CHARTS, publishers, type ChartEntry } from '@/lib/world-today/registry';
import { moveWords } from '@/lib/world-today/words';
import type { LinkFacts, Stored, View } from './read';
import { VIEWS } from './words';

export const LINK_IDS = connections.links.map(([a, b]) => `${a}-${b}`);

/**
 * Names short enough for the map, as daily-charts/index.html draws it. A currency pair priced in dollars keeps its
 * pair's name: USD/JPY up is the yen DOWN, so "Yen" would point its line the wrong way.
 */
const NAMES: Record<string, string> = {
  CM01: 'Oil', CM04: 'Petrol', CM05: 'Gold', CM06: 'Silver', CM08: 'Copper', CM09: 'Aluminium', CM10: 'Iron ore',
  FX01: 'Aussie $', FX02: 'US dollar', FX03: 'Euro', FX05: 'USD/JPY', FX07: 'USD/CAD', FX09: 'Kiwi $', FX13: 'Bitcoin',
  BD02: 'US 2 year', BD04: 'US 10 year', BD06: 'Yield curve', BD08: 'Real yield', BD09: 'US inflation', BD12: 'High yield', BD13: 'Emerging debt',
  EQ01: 'S&P 500', EQ02: 'Nasdaq', EQ11: 'Shanghai', EQ12: 'Korea', EQ14: 'Emerging', EQ17: 'US energy', EQ23: 'US materials', EQ24: 'US property', EQ26: 'Chips', EQ27: 'US banks', EQ30: 'US homes',
  VI01: 'VIX', VI03: 'Bond swings', VI04: 'Oil swings',
  AU01: 'ASX 200', AU04: 'ASX finance', AU05: 'ASX materials', AU06: 'ASX energy', AU11: 'ASX tech', AU14: 'ASX property', AU16: 'AU 10 year', AU17: 'RBA rate', AU18: 'A$ index',
};

export const shortName = (chart: Pick<ChartEntry, 'id' | 'name' | 'short' | 'alone'>) => NAMES[chart.id] ?? chart.alone ?? chart.short ?? chart.name;

/** `none`: no line. `unsteady` says it reached the line at times and did not hold. */
export type Shown = { state: 'linked'; value: number } | { state: 'none'; unsteady: boolean } | { state: 'early' } | { state: 'unread' };

export interface MapLink {
  id: string;
  a: string;
  b: string;
  views: Record<View, Shown>;
  /** The pair has moved against its usual link over 20 sessions: each side's own move. */
  apart: { same: boolean; a: string; b: string } | null;
}

export interface Links {
  /** Every chart on the map: its short name, and its full one for a screen reader. */
  charts: Record<string, { short: string; name: string }>;
  links: MapLink[];
  through: string;
  since: string;
  /** Separate stretches of 18 months in the history: always too few, and the page says how many. */
  long: number;
  publishers: string;
}

/** A pair whose prices stopped this many days before the newest says nothing about the past year. */
/** The RBA's yields come about a week after the day they are for, which hardly moves a year's strength. Past two weeks they have stopped. */
const LATE_DAYS = 14;
/** What a pair is doing now needs newer prices than its strength does. */
const NOW_DAYS = 7;

function shown(facts: LinkFacts, view: View, late: boolean): Shown {
  const read = facts.views?.[view];
  const strength = view === 'month' ? read?.history : read?.year;
  if (!read || late) return { state: 'unread' };
  if (read.verdict === 'too_few') return { state: 'early' };
  if (read.verdict !== 'linked') return { state: 'none', unsteady: read.verdict === 'not_steady' };
  return strength ? { state: 'linked', value: strength.strength } : { state: 'unread' };
}

export function linksOf(rows: Stored<LinkFacts>[], charts: ChartEntry[] = CHARTS): Links {
  const by = new Map(charts.map((chart) => [chart.id, chart]));
  const known = rows.filter(({ facts }) => by.has(facts.a) && by.has(facts.b));
  const dates = (key: 'since' | 'through') => known.flatMap(({ facts }) => facts[key] ?? []).sort();
  const through = dates('through').at(-1) ?? '';
  const used = [...new Set(known.flatMap(({ facts }) => [facts.a, facts.b]))].map((id) => by.get(id)!);
  return {
    charts: Object.fromEntries(used.map((chart) => [chart.id, { short: shortName(chart), name: chart.name }])),
    links: known.map(({ id, facts }) => {
      const behind = facts.through ? (Date.parse(through) - Date.parse(facts.through)) / 86_400_000 : Infinity;
      const late = behind > LATE_DAYS;
      const views = Object.fromEntries(VIEWS.map((view) => [view, shown(facts, view, late)])) as Record<View, Shown>;
      const { apart } = facts;
      const move = (side: 'a' | 'b') => moveWords(apart![side]!, by.get(facts[side])!);
      return {
        id, a: facts.a, b: facts.b, views,
        apart: apart?.now && apart.a !== null && apart.b !== null && behind <= NOW_DAYS && views.week.state === 'linked' ? { same: views.week.value > 0, a: move('a'), b: move('b') } : null,
      };
    }),
    through,
    since: dates('since')[0] ?? '',
    long: Math.max(0, ...known.map(({ facts }) => facts.views?.['18_months']?.stretches ?? 0)),
    publishers: publishers(used),
  };
}

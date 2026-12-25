/**
 * The charts of "The world today", from the same registry the weekday job reads
 * (lyra-harness/indicators.json), so the page and the job cannot disagree on what there is or how many.
 * Server only: the file is large, and a screen is handed the tiles it draws.
 */
import registry from '../../../lyra-harness/indicators.json';

export interface ChartEntry {
  id: string;
  name: string;
  class: string;
  source: string;
  series: string;
  unit: string;
  kind: string;
  exchange: string | null;
  pair?: string;
  /** The name on a tile, and the one used where charts of different groups sit together. Both are written by hand to fit the narrowest tile. */
  short?: string;
  alone?: string;
  /** Splits a class into two groups of tiles: "us_sectors". */
  part?: string;
  members?: string | string[];
}

export const CHARTS = registry.charts as ChartEntry[];

const CLASS_TITLES: Record<string, string> = {
  shares: 'Shares',
  commodities: 'Commodities',
  currencies: 'Currencies',
  bonds_rates: 'Bonds and rates',
  volatility_internals: 'Volatility and breadth',
  australia: 'Australia',
};

/** A class added to the registry reads as it is written there until it has a title here. */
export const classTitle = (key: string) => CLASS_TITLES[key] ?? key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' ');

/** The title that fits beside three counts on the smallest phone. */
const CLASS_SHORT: Record<string, string> = { bonds_rates: 'Bonds', volatility_internals: 'Volatility' };

/** The registry's classes in its order, each cut into the groups its tiles are drawn in. `part` is a group's name inside its own market. */
export function marketsOf(charts: ChartEntry[] = CHARTS, classes: string[] = registry.classes): { key: string; title: string; short: string; groups: { title: string; part?: string; charts: ChartEntry[] }[] }[] {
  return classes.map((key) => {
    const own = charts.filter((chart) => chart.class === key);
    const sectors = own.filter((chart) => chart.part === 'us_sectors');
    const title = classTitle(key);
    const groups = sectors.length ? [{ title: 'World shares', part: 'World', charts: own.filter((chart) => chart.part !== 'us_sectors') }, { title: 'US sectors', part: 'US sectors', charts: sectors }] : [{ title, charts: own }];
    return { key, title, short: CLASS_SHORT[key] ?? title, groups: groups.filter((group) => group.charts.length > 0) };
  }).filter((market) => market.groups.length > 0);
}

/** Each source's own name, as it asks to be named and as a sentence says it. The job's list is workers/indicators/sources.py. */
const PUBLISHERS: Record<string, string> = {
  yahoo: 'Yahoo',
  ratio: 'Yahoo',
  breadth: 'Yahoo',
  treasury: 'the US Treasury',
  treasury_real: 'the US Treasury',
  rba: 'the RBA',
  ecb_fx: 'the European Central Bank',
  ecb_yc: 'the European Central Bank',
  mof: 'the Ministry of Finance Japan',
  boc: 'the Bank of Canada',
  norges: 'Norges Bank',
  ofr: 'the Office of Financial Research',
};

/** Who publishes the figures behind a chart, as a sentence says it: both, for one yield less another. Empty for a source with no name here yet, never a guess. */
export function sourcesOf(chart: Pick<ChartEntry, 'source' | 'series'>, charts: ChartEntry[] = CHARTS): string[] {
  if (chart.source !== 'derived') return PUBLISHERS[chart.source] ? [PUBLISHERS[chart.source]!] : [];
  const parts = chart.series.split('-').map((id) => charts.find((other) => other.id === id));
  return [...new Set(parts.flatMap((part) => (part ? sourcesOf(part, charts) : [])))];
}

/** The same names as a source line lists them, without "the". */
export const publishersOf = (chart: Pick<ChartEntry, 'source' | 'series'>, charts: ChartEntry[] = CHARTS) =>
  sourcesOf(chart, charts).map((name) => name.replace(/^the /, ''));

export const madeByLyra = (source: string) => source === 'derived' || source === 'ratio' || source === 'breadth';

/** The foot of the page: every publisher the charts use, once each. */
export const publishers = (charts: ChartEntry[] = CHARTS) => [...new Set(charts.flatMap((chart) => publishersOf(chart, charts)))].join(', ');

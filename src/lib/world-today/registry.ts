/**
 * The charts and funds of "The world today", from the same registry the weekday job reads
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
  /** The name on a tile, and the one used where charts of different groups sit together. */
  short?: string;
  alone?: string;
  /** Splits a class into two groups of tiles: "us_sectors". */
  part?: string;
  members?: string | string[];
}

export interface FundEntry {
  id: string;
  name: string;
  series: string;
  exchange: string;
  unit: string;
  /** The chart whose stored day stands for this fund. */
  same_as: string | null;
}

export const CHARTS = registry.charts as ChartEntry[];
export const FUNDS = registry.etfs as FundEntry[];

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

export const FUND_MARKETS = [
  { key: 'US', title: 'United States', short: 'United States' },
  { key: 'AU', title: 'ASX', short: 'ASX' },
];

/** A fund goes by its ticker, without the exchange's ending. */
export const fundTicker = (fund: Pick<FundEntry, 'series'>) => fund.series.replace(/\.[A-Z]+$/, '');

const PUBLISHERS: Record<string, string> = { yahoo: 'Yahoo', treasury: 'US Treasury', treasury_real: 'US Treasury', rba: 'RBA' };

/** Who publishes the figures behind a chart. Lyra's own sums are made from Yahoo prices, or from the charts they name. */
export function publisherOf(chart: Pick<ChartEntry, 'source' | 'series'>, charts: ChartEntry[] = CHARTS): string {
  if (chart.source === 'derived') {
    const first = charts.find((other) => other.id === chart.series.split('-')[0]);
    return first ? publisherOf(first, charts) : 'Yahoo';
  }
  return PUBLISHERS[chart.source] ?? 'Yahoo';
}

export const madeByLyra = (source: string) => source === 'derived' || source === 'ratio' || source === 'breadth';

/** The foot of the page: every publisher the charts use, once each. */
export const publishers = (charts: ChartEntry[] = CHARTS) => [...new Set(charts.map((chart) => publisherOf(chart, charts)))].join(', ');

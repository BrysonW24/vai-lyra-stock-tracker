/**
 * The ABS figures the RBA republishes in its own statistical tables, for when the ABS does not answer and Lyra
 * holds no copy of its own. Only a column that is the SAME series as Lyra's: same measure, same adjustment, same
 * unit. Each was checked on 25 Dec 2026 against figures read from the ABS itself while it was still answering:
 *   - inflation: 4.3% for September and 4.0% for August 2026, and 3.8% for June;
 *   - unemployment: 4.72% for September and 4.65% for August 2026 (the table rounds to 4.7%);
 *   - jobs growth: 0.74% for November 2026, worked out from the table's employed persons as Lyra does from the ABS's;
 *   - GDP and GDP per person: +1.9% and +0.5% for the year to the September quarter 2026, as /economy showed them on 20 Dec;
 *   - household saving: 5.1% for the September quarter 2026 and 5.3% for June as revised, the ABS's published release.
 *
 * Left out, because the RBA's column is a different figure: wages (seasonally adjusted there, original here),
 * output per hour (leaves out farms). House prices are in none of its tables.
 *
 * Terms: the RBA's copyright page leaves ABS data to the ABS's own conditions, which are Creative Commons
 * Attribution 4.0. So a figure from here always names both: "ABS, through the RBA".
 */
import type { RbaSeriesSpec } from './series';
import type { EconomyUnit } from './types';

export interface StandIn {
  spec: RbaSeriesSpec;
  /** The RBA gives growth over the year where Lyra's own series is the quarter's, so the figure says which it is. */
  unit?: EconomyUnit;
  measures?: string;
}

export const STAND_INS: Readonly<Record<string, StandIn>> = {
  cpi: { spec: { agency: 'RBA', table: 'g4', seriesId: 'GCPIAGYPM' } },
  unemployment: { spec: { agency: 'RBA', table: 'h5', seriesId: 'GLFSURSA' } },
  jobsGrowth: { spec: { agency: 'RBA', table: 'h5', seriesId: 'GLFSEPTSA', yearChange: true } },
  gdp: {
    spec: { agency: 'RBA', table: 'h1', seriesId: 'GGDPCVGDPY', frequency: 'quarterly' },
    unit: 'yearChange',
    measures: 'Everything the country produced, inflation-adjusted, as its change over the year.',
  },
  gdpPerCapita: {
    spec: { agency: 'RBA', table: 'h1', seriesId: 'GGDPCVGDPFY', frequency: 'quarterly' },
    unit: 'yearChange',
    measures: 'The same output divided by the population, as its change over the year.',
  },
  savingRatio: { spec: { agency: 'RBA', table: 'h2', seriesId: 'GGDPICHDISR', frequency: 'quarterly' } },
};

/** Where a reader can see the RBA's tables. The ABS's own release page may be the thing that is shut. */
export const RBA_TABLES_PAGE = 'https://www.rba.gov.au/statistics/tables/';

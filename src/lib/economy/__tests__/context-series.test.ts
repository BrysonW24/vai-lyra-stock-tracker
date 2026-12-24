import { describe, expect, it } from 'vitest';
import { fetchAbsSeries } from '../abs';
import { fetchRbaSeries, parseRbaSeries, withYearChange } from '../rba';
import { periodLabel } from '../period';
import { CONTEXT_IDS, CONTEXT_SERIES, ECONOMY_SERIES, economySeriesById, publicationOf } from '../series';
import { readEconomy } from '../read';
import { indicator } from './fixtures';

const head = (ids: string) => `Title,x\nUnits,x\n\nSource,RBA\nSeries ID,${ids}\n`;

describe('RBA tables that date rows 30-Nov-2026', () => {
  it('reads named-month dates and keeps the day for a daily table', () => {
    const csv = `${head('FXRUSD')}16-Dec-2026,0.6425\n17-Dec-2026,0.6403\n`;
    expect(parseRbaSeries(csv, 'FXRUSD', 'daily')).toEqual([
      { period: '2026-12-16', value: 0.6425 },
      { period: '2026-12-17', value: 0.6403 },
    ]);
    expect(periodLabel('2026-12-17')).toBe('17 Dec 2026');
  });

  it('gives a monthly table a month and a quarterly table a quarter, from either date style', () => {
    expect(parseRbaSeries(`${head('A')}30-Nov-2026,4.993\n`, 'A')).toEqual([{ period: '2026-11', value: 4.993 }]);
    expect(parseRbaSeries(`${head('A')}30/09/2026,101.4\n`, 'A', 'quarterly')).toEqual([{ period: '2026-Q3', value: 101.4 }]);
  });
});

describe('change over a year from a level column', () => {
  const spec = { agency: 'RBA', table: 'i2', seriesId: 'A', yearChange: true } as const;

  it('matches the same period a year earlier and drops points with no partner', () => {
    const levels = [{ period: '2025-10', value: 100 }, { period: '2026-10', value: 108 }, { period: '2026-11', value: 107.3 }];
    expect(withYearChange(levels, spec)).toEqual([{ period: '2026-10', value: 8 }]);
  });

  it('leaves a plain series alone', () => {
    const levels = [{ period: '2026-10', value: 1 }];
    expect(withYearChange(levels, { agency: 'RBA', table: 'f1.1', seriesId: 'A' })).toBe(levels);
  });

  it('works through the fetch on a quarterly index', async () => {
    const csv = `${head('GOPITT')}30/09/2025,100\n30/12/2025,99\n31/03/2026,100.8\n30/06/2026,99.2\n30/09/2026,101.4\n`;
    const got = await fetchRbaSeries(
      { agency: 'RBA', table: 'h1', seriesId: 'GOPITT', frequency: 'quarterly', yearChange: true },
      { fetchImpl: async () => ({ ok: true, status: 200, text: async () => csv, json: async () => ({}) }) as never },
    );
    expect(got).toEqual([{ period: '2026-Q3', value: 1.4 }]);
  });
});

describe('ABS context series shown as a change over the year', () => {
  const sdmx = (rows: Array<[string, number]>) => ({
    data: {
      structures: [{ dimensions: { observation: [{ id: 'TIME_PERIOD', values: rows.map(([period]) => ({ id: period })) }] } }],
      dataSets: [{ observations: Object.fromEntries(rows.map(([, value], i) => [String(i), [value]])) }],
    },
  });
  const answer = (payload: unknown) => async () => ({ ok: true, status: 200, json: async () => payload, text: async () => '' }) as never;

  it('jobs growth is employed persons against the same month a year earlier', async () => {
    const def = CONTEXT_SERIES.find((s) => s.id === 'jobsGrowth')!;
    expect(def.source).toMatchObject({ agency: 'ABS', dataflow: 'LF', key: 'M3.3.1599.20.AUS.M', yearChange: true });
    const got = await fetchAbsSeries(def.source as never, {
      fetchImpl: answer(sdmx([['2025-09', 14000], ['2025-10', 14100], ['2026-09', 14280], ['2026-10', 14241]])),
    });
    expect(got).toEqual([{ period: '2026-09', value: 2 }, { period: '2026-10', value: 1 }]);
  });

  it('house prices are the mean dwelling price against the same quarter a year earlier, none when a year is missing', async () => {
    const def = CONTEXT_SERIES.find((s) => s.id === 'housePrices')!;
    expect(def.source).toMatchObject({ agency: 'ABS', dataflow: 'RES_DWELL_ST', key: '5.AUS.Q', yearChange: true });
    const got = await fetchAbsSeries(def.source as never, {
      fetchImpl: answer(sdmx([['2025-Q3', 1050.9], ['2026-Q2', 1089.6], ['2026-Q3', 1050.2]])),
    });
    expect(got).toEqual([{ period: '2026-Q3', value: -0.07 }]);
  });

  it('a series not asked for as a change keeps its published values', async () => {
    const got = await fetchAbsSeries({ agency: 'ABS', dataflow: 'LF', version: '1.0.0', key: 'M13.3.1599.20.AUS.M', startPeriod: '2025-01' }, {
      fetchImpl: answer(sdmx([['2025-09', 4.3], ['2026-09', 4.4]])),
    });
    expect(got).toEqual([{ period: '2025-09', value: 4.3 }, { period: '2026-09', value: 4.4 }]);
  });
});

describe('context tiles', () => {
  it('are separate from the verdict series, and each names a real RBA table', () => {
    expect(CONTEXT_SERIES.map((s) => s.id)).toEqual(['jobsGrowth', 'housePrices', 'bondYield10', 'homeLoanRate', 'creditGrowth', 'dollar', 'commodityPrices', 'termsOfTrade', 'currentAccount']);
    const absOnes = ['jobsGrowth', 'housePrices'];
    for (const def of CONTEXT_SERIES) {
      expect(def.source.agency).toBe(absOnes.includes(def.id) ? 'ABS' : 'RBA');
      expect(ECONOMY_SERIES.some((s) => s.id === def.id)).toBe(false);
      expect(economySeriesById(def.id)).toBe(def);
      expect(def.sourceUrl).toMatch(absOnes.includes(def.id) ? /^https:\/\/www\.abs\.gov\.au\// : /^https:\/\/www\.rba\.gov\.au\//);
    }
  });

  it('are carried as context, never in a question, and cannot set the read', () => {
    const dollar = indicator('dollar', { value: 0.64, previous: 0.65, period: '2026-12-17', unit: 'usd', agency: 'RBA' });
    const read = readEconomy([dollar]);
    expect(read.context.map((i) => i.id)).toEqual(['dollar']);
    expect(read.questions.flatMap((q) => q.indicators).some((i) => i.id === 'dollar')).toBe(false);
    expect(read.empty).toBe(true);
    expect(read.asOf).toBe('');
    expect(CONTEXT_IDS.has('dollar')).toBe(true);
  });
});

describe('where a series is published', () => {
  it('names a publication for every series the page reads, so no chart is credited to a code', () => {
    const unnamed = [...ECONOMY_SERIES, ...CONTEXT_SERIES].filter((def) => !publicationOf(def)).map((def) => def.id);
    expect(unnamed).toEqual([]);
  });

  it('names the ABS release in words and the RBA table by its number', () => {
    expect(publicationOf(economySeriesById('cpi')!)).toBe('Monthly CPI Indicator');
    expect(publicationOf(economySeriesById('unemployment')!)).toBe('Labour Force');
    expect(publicationOf(economySeriesById('dollar')!)).toBe('statistical table F11.1');
    expect(publicationOf(economySeriesById('cashRate')!)).toBe('statistical table F1.1');
  });
});

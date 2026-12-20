import { describe, expect, it } from 'vitest';
import { CHART_PACK, CHART_PACK_EDITION } from '../chart-pack-map';
import { CONTEXT_SERIES, ECONOMY_SERIES } from '../series';

const charts = CHART_PACK.flatMap((s) => s.charts);

describe('the Chart Pack map', () => {
  it('holds the 17 sections and 110 charts of the 9 Dec 2026 edition', () => {
    expect(CHART_PACK).toHaveLength(17);
    expect(charts).toHaveLength(CHART_PACK_EDITION.charts);
    expect(new Set(CHART_PACK.map((s) => s.slug)).size).toBe(17);
  });

  it('draws a chart only from a series Lyra really reads', () => {
    const known = new Set([...ECONOMY_SERIES, ...CONTEXT_SERIES].map((s) => s.id));
    for (const chart of charts) for (const id of chart.drawn) expect(known.has(id), `${chart.title}: ${id}`).toBe(true);
  });

  it('never draws a chart the RBA built on private data', () => {
    expect(charts.filter((c) => c.private && c.drawn.length > 0)).toEqual([]);
  });

  it('claims no more than the series it draws: eighteen charts today', () => {
    expect(charts.filter((c) => c.drawn.length > 0)).toHaveLength(18);
  });

  it('says in a note where the series Lyra draws is not what the RBA title names', () => {
    const noted = CHART_PACK.flatMap((section) => section.charts).filter((chart) => chart.note);
    expect(noted.map((chart) => chart.title)).toEqual(expect.arrayContaining(['Australian Cash Rate Target', 'Unit Labour Costs Growth']));
    for (const chart of noted) expect(chart.drawn.length, chart.title).toBeGreaterThan(0);
  });
});

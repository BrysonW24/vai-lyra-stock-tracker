import type { DayRow, Run, SummaryRow } from '../read';
import type { ChartEntry, FundEntry } from '../registry';

/** A small registry of the same shape: two markets, one of them cut in two, and three funds. */
export const chart = (id: string, name: string, more: Partial<ChartEntry> = {}): ChartEntry => ({ id, name, class: 'shares', source: 'yahoo', series: id, unit: 'percent', kind: 'index', exchange: 'US', ...more });
export const charts = [
  chart('A', 'Alpha index', { short: 'Alpha' }),
  chart('B', 'Beta index', { exchange: 'DE' }),
  chart('C', 'US energy fund', { short: 'Energy', alone: 'US energy', part: 'us_sectors' }),
  chart('D', 'Ten year yield', { class: 'bonds_rates', source: 'rba', unit: 'points', kind: 'yield', exchange: 'AU' }),
  chart('E', 'Yuan', { class: 'currencies', kind: 'fx', exchange: null }),
];
export const classes = ['shares', 'currencies', 'bonds_rates'];
export const funds: FundEntry[] = [
  { id: 'F1', name: 'Alpha fund', series: 'ALP', exchange: 'US', unit: 'percent', same_as: 'A' },
  { id: 'F2', name: 'Beta fund', series: 'BET', exchange: 'US', unit: 'percent', same_as: null },
  { id: 'F3', name: 'Gamma fund', series: 'GAM.AX', exchange: 'AU', unit: 'percent', same_as: null },
];

export const row = (chart_id: string, more: Partial<DayRow> = {}): DayRow => ({
  chart_id, as_of: '2026-12-24', close: 100, unit: 'percent', trend_d: 'up', trend_w: 'flat', trend_m: 'down', vs50: 'above', vs200: 'below', gap50: 0.3, gap200: -2, from_high: -5,
  chg20: 3.5, divergence: null, changed_today: [], stale: null, held_as_roll: false, written_at: '2026-12-24T21:12:00Z', ...more,
});
export const summary = (more: Partial<SummaryRow> = {}, inside: SummaryRow['summary'] = {}): SummaryRow => ({
  as_of: '2026-12-24', charts: 5, current: 5, compiled_at: '2026-12-24T21:12:05Z', ...more, summary: { enough_for_a_read: true, ...inside },
});
export const run = (rows: DayRow[], of: SummaryRow = summary()): Run => ({ summary: of, rows: new Map(rows.map((one) => [one.chart_id, one])) });
export const record = (verdict: string, n = 44, right = 30, rate = 68, usual = 60) => ({ n, right, rate, usual, verdict });

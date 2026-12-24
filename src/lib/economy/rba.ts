/**
 * RBA statistical tables client - the cash rate, from the RBA's own published CSV.
 *
 * The RBA has no JSON API; its statistical tables are CSVs at
 * https://www.rba.gov.au/statistics/tables/csv/<table>-data.csv with a header block
 * (Title / Description / Frequency / Type / Units / Source / Publication date), then a
 * "Series ID" row naming each column, then one row per observation dated dd/mm/yyyy.
 *
 * We locate the column by its SERIES ID, never by position: the RBA adds and reorders
 * columns, and a positional read would quietly start returning a different rate.
 *
 * Same degrade contract as the ABS client: any failure returns [] and the indicator is
 * reported as unavailable. Never a stale constant in its place.
 */
import { withRetry } from '@/lib/ai/resilience';
import type { FetchImpl } from './abs';
import type { AbsSeriesSpec, RbaSeriesSpec } from './series';
import { yearEarlier } from './period';
import type { EconomyObservation } from './types';

const RBA_TABLES = 'https://www.rba.gov.au/statistics/tables/csv';

export function rbaTableUrl(spec: RbaSeriesSpec): string {
  return `${RBA_TABLES}/${spec.table}-data.csv`;
}

/** Split one CSV line. RBA tables quote nothing in the data rows, but titles can - handle both. */
function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (ch === ',' && !quoted) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

const DATE_ROW = /^(\d{2})\/(\d{2})\/(\d{4})$/;
// Some tables (bond yields, exchange rates, lending rates) date rows "30-Nov-2026" instead.
const DATE_ROW_NAMED = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/;
const MONTH_NUMBER: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

/** A row's date as [year, month, day], or null for a header or note row. */
function rowDate(cell: string): [string, string, string] | null {
  const slash = DATE_ROW.exec(cell);
  if (slash) return [slash[3] as string, slash[2] as string, slash[1] as string];
  const named = DATE_ROW_NAMED.exec(cell);
  const month = named ? MONTH_NUMBER[(named[2] as string).toLowerCase()] : undefined;
  return named && month ? [named[3] as string, month, (named[1] as string).padStart(2, '0')] : null;
}

/**
 * Parse an RBA table CSV into observations for one series id, oldest first.
 * Monthly tables are dated on the last day of the month; the period becomes "yyyy-mm" so it
 * sorts and compares alongside the ABS's monthly labels.
 */
export function parseRbaSeries(csv: string, seriesId: string, frequency?: RbaSeriesSpec['frequency']): EconomyObservation[] {
  const lines = csv.replace(/^﻿/, '').split(/\r?\n/);
  let column = -1;
  const out: EconomyObservation[] = [];

  for (const line of lines) {
    if (!line) continue;
    const cells = splitCsvLine(line);
    if (column < 0) {
      if (cells[0] === 'Series ID') column = cells.indexOf(seriesId);
      continue;
    }
    const date = rowDate(cells[0] ?? '');
    if (!date) continue;
    const raw = cells[column];
    if (raw === undefined || raw === '') continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    const [year, month, day] = date;
    const period = frequency === 'daily' ? `${year}-${month}-${day}`
      : frequency === 'quarterly' ? `${year}-Q${Math.ceil(Number(month) / 3)}`
      : `${year}-${month}`;
    out.push({ period, value });
  }

  // No "Series ID" row, or the id is not in it: report nothing rather than a wrong column.
  if (column < 0) return [];
  out.sort((a, b) => (a.period < b.period ? -1 : a.period > b.period ? 1 : 0));
  return out;
}

/**
 * For a level column the tile shows the change over a year: each observation against the one
 * a year earlier, matched by period (never by array offset, so a gap cannot compare the wrong
 * months). An observation with no year-earlier partner is dropped, not shown as zero.
 */
export function withYearChange(levels: EconomyObservation[], spec: RbaSeriesSpec | AbsSeriesSpec): EconomyObservation[] {
  if (!spec.yearChange) return levels;
  const byPeriod = new Map(levels.map((o) => [o.period, o.value]));
  const out: EconomyObservation[] = [];
  for (const o of levels) {
    const earlier = byPeriod.get(yearEarlier(o.period) ?? '');
    if (earlier === undefined || earlier === 0) continue;
    out.push({ period: o.period, value: Math.round((o.value / earlier - 1) * 10000) / 100 });
  }
  return out;
}

/** The day the RBA published a column (ISO), from the table's own "Publication date" row. Null when it is not there. */
export function parseRbaPublished(csv: string, seriesId: string): string | null {
  let dates: string[] | null = null;
  for (const line of csv.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const cells = splitCsvLine(line);
    if (cells[0] === 'Publication date') dates = cells;
    if (cells[0] !== 'Series ID') continue;
    const column = cells.indexOf(seriesId);
    return column > 0 ? rowDate(dates?.[column] ?? '')?.join('-') ?? null : null;
  }
  return null;
}

/** One column as read: its observations, and the day the RBA published them. */
export interface RbaColumn {
  observations: EconomyObservation[];
  published: string | null;
}

export interface RbaFetchOptions {
  fetchImpl?: FetchImpl;
  timeoutMs?: number;
  maxAttempts?: number;
  sleep?: (ms: number) => Promise<void>;
}

/** Fetch one RBA series. [] on any failure. */
export async function fetchRbaSeries(spec: RbaSeriesSpec, options: RbaFetchOptions = {}): Promise<EconomyObservation[]> {
  return (await fetchRbaColumn(spec, options)).observations;
}

/** Fetch one RBA column with the day it was published. No observations on any failure. */
export async function fetchRbaColumn(spec: RbaSeriesSpec, options: RbaFetchOptions = {}): Promise<RbaColumn> {
  const doFetch: FetchImpl =
    options.fetchImpl ?? ((url, init) => fetch(url, init) as unknown as ReturnType<FetchImpl>);
  const timeoutMs = options.timeoutMs ?? 8000;

  try {
    const { observations, published } = await withRetry(
      async (): Promise<RbaColumn> => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const res = await doFetch(rbaTableUrl(spec), { signal: controller.signal });
          if (!res.ok) {
            if (res.status === 404) return { observations: [], published: null };
            throw new Error(`RBA ${spec.table} HTTP ${res.status}`);
          }
          const csv = await res.text();
          return {
            observations: withYearChange(parseRbaSeries(csv, spec.seriesId, spec.frequency), spec),
            published: parseRbaPublished(csv, spec.seriesId),
          };
        } catch (err) {
          if (controller.signal.aborted) throw new Error(`RBA ${spec.table} timeout`);
          throw err;
        } finally {
          clearTimeout(timer);
        }
      },
      { policy: { maxAttempts: options.maxAttempts ?? 2 }, sleep: options.sleep },
    );
    // Keep up to ten years of monthly points plus the starting point for the chart; a daily series keeps about a year.
    return { observations: observations.slice(spec.frequency === 'daily' ? -260 : -121), published };
  } catch {
    return { observations: [], published: null };
  }
}

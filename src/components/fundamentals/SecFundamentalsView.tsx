'use client';

import { useMemo, useState } from 'react';
import { LocalDay } from '@/components/LocalTime';
import { TickerLogo } from '@/components/TickerLogo';
import { formatSignedPercent } from '@/lib/format';
import { QUALITY_MAX, qualityScore } from '@/lib/fundamentals';
import type { FundamentalsRow } from '@/lib/sec/read';
import { pageTitleClass, panelClass, panelSoftClass } from '@/lib/ui';

/**
 * The fundamentals screen: each name's latest annual figures from SEC EDGAR, beside the fiscal year
 * they cover and the day the report was filed. A figure the report does not carry reads "-"; a name
 * with no figures says "data unavailable". No share price is in a filing, so no market value and no
 * price multiple is shown.
 */

type Ok = Extract<FundamentalsRow, { state: 'ok' }>;

/** "$130.5B", "-$420M", "-". */
export function usd(value: number | null): string {
  if (value === null) return '-';
  const size = Math.abs(value);
  const [scale, suffix] = size >= 1e9 ? [1e9, 'B'] : size >= 1e6 ? [1e6, 'M'] : [1e3, 'K'];
  return `${value < 0 ? '-' : ''}$${(size / scale).toLocaleString('en-US', { maximumFractionDigits: size / scale >= 100 ? 0 : 1 })}${suffix}`;
}

const percent = (value: number | null) => (value === null ? '-' : `${value.toFixed(1)}%`);
const growth = (value: number | null) => (value === null ? '-' : formatSignedPercent(value, 1));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "25 Jan 2026". Written out here: server and browser abbreviate months differently, which breaks hydration. */
const date = (day: string) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;

function quality({ figures }: Ok): number | null {
  const { revenue, revenueGrowth, grossMargin, freeCashFlow } = figures;
  if (revenue === null || revenue <= 0 || revenueGrowth === null || grossMargin === null || freeCashFlow === null) return null;
  return qualityScore({ revenueGrowthYoY: revenueGrowth, grossMargin, freeCashFlow, revenue });
}

const COLUMNS: ReadonlyArray<{ label: string; value: (row: Ok) => number | null; text: (row: Ok) => string }> = [
  { label: 'Revenue', value: (row) => row.figures.revenue, text: (row) => usd(row.figures.revenue) },
  { label: 'Growth', value: (row) => row.figures.revenueGrowth, text: (row) => growth(row.figures.revenueGrowth) },
  { label: 'Gross margin', value: (row) => row.figures.grossMargin, text: (row) => percent(row.figures.grossMargin) },
  { label: 'Op margin', value: (row) => row.figures.operatingMargin, text: (row) => percent(row.figures.operatingMargin) },
  { label: 'Net income', value: (row) => row.figures.netIncome, text: (row) => usd(row.figures.netIncome) },
  { label: 'Free cash flow', value: (row) => row.figures.freeCashFlow, text: (row) => usd(row.figures.freeCashFlow) },
  { label: 'Cash', value: (row) => row.figures.cash, text: (row) => usd(row.figures.cash) },
  { label: 'Long-term debt', value: (row) => row.figures.longTermDebt, text: (row) => usd(row.figures.longTermDebt) },
  {
    label: 'Quality',
    value: quality,
    text: (row) => {
      const score = quality(row);
      return score === null ? '-' : String(Math.round(score));
    },
  },
];

const filedLine = (row: Ok) => `Year to ${date(row.figures.periodEnd)} · ${row.figures.form} filed ${date(row.figures.filed)}`;

/** Where the figures came from: the company's own filing list at SEC, found by ticker. */
export const secFilingsUrl = (symbol: string) =>
  `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${encodeURIComponent(symbol)}&type=10-K&dateb=&owner=include&count=10`;

/** The source link and the day it was read, on the row where the figure appears (row 579). */
function SourceLine({ row }: { row: Ok }) {
  return (
    <span className="block text-[10px] text-ink-3">
      <a href={secFilingsUrl(row.symbol)} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline underline-offset-2">
        See the filings at SEC
      </a>
      {' · read '}
      <LocalDay iso={row.readAt} />
    </span>
  );
}

const names = (rows: FundamentalsRow[], state: FundamentalsRow['state']) => rows.filter((row) => row.state === state).map((row) => row.symbol);

export function SecFundamentalsView({ rows }: { rows: FundamentalsRow[] }) {
  const [sort, setSort] = useState<{ column: number; down: boolean }>({ column: 0, down: true });
  const sorted = useMemo(() => {
    const value = COLUMNS[sort.column]!.value;
    return rows
      .filter((row): row is Ok => row.state === 'ok')
      .sort((a, b) => {
        const [x, y] = [value(a), value(b)];
        // A missing figure goes last whichever way the column is sorted.
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        return sort.down ? y - x : x - y;
      });
  }, [rows, sort]);

  const oldestRead = sorted.map((row) => row.readAt).sort()[0] ?? null;
  const [none, failed, pending] = [names(rows, 'none'), names(rows, 'failed'), names(rows, 'pending')];
  const pick = (column: number) => setSort((current) => ({ column, down: current.column === column ? !current.down : true }));

  return (
    <div className="space-y-3 pb-20 md:pb-0">
      <div className="space-y-1">
        <h1 className={pageTitleClass}>Fundamentals</h1>
        <p className="text-xs leading-relaxed text-ink-muted">
          Latest annual figures from SEC EDGAR, in US dollars, as each company filed them
          {oldestRead ? <>. Read from SEC <LocalDay iso={oldestRead} /> or later</> : ''}. Every row names its fiscal year and filing date.
        </p>
        <p className="text-[11px] leading-relaxed text-ink-3">
          Quality is Lyra&apos;s blend, from 0 to {QUALITY_MAX}: revenue growth 40% (counted up to 50%), gross margin 30%, free cash flow margin 30%. Filings carry no share price,
          so no market value or price ratios are shown.
        </p>
      </div>

      {sorted.length ? (
        <>
          <div className={`${panelClass} hidden overflow-x-auto md:block`}>
            <table className="w-full text-left text-xs">
              <thead className="text-[10px] uppercase tracking-wide text-ink-3">
                <tr>
                  <th scope="col" className="px-3 py-2">Company</th>
                  {COLUMNS.map((column, index) => (
                    <th key={column.label} scope="col" className="px-2 py-2 text-right" aria-sort={sort.column === index ? (sort.down ? 'descending' : 'ascending') : 'none'}>
                      <button type="button" onClick={() => pick(index)} className="uppercase hover:text-ink">
                        {column.label}
                        {sort.column === index ? (sort.down ? ' ↓' : ' ↑') : ''}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sorted.map((row) => (
                  <tr key={row.symbol}>
                    <th scope="row" className="px-3 py-2 font-normal">
                      <span className="flex items-center gap-1.5 font-semibold text-ink">
                        <TickerLogo symbol={row.symbol} companyName={row.name} size={16} />
                        {row.symbol}
                      </span>
                      <span className="block text-[10px] text-ink-3">{filedLine(row)}</span>
                      <SourceLine row={row} />
                    </th>
                    {COLUMNS.map((column) => (
                      <td key={column.label} className="px-2 py-2 text-right tabular-nums text-ink-2">
                        {column.text(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="space-y-2 md:hidden">
            {sorted.map((row) => (
              <li key={row.symbol} className={`${panelClass} p-3`}>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <TickerLogo symbol={row.symbol} companyName={row.name} size={20} />
                  {row.symbol}
                  <span className="truncate text-xs font-normal text-ink-3">{row.name}</span>
                </h2>
                <p className="mt-1 text-xs text-ink-3">{filedLine(row)}</p>
                <SourceLine row={row} />
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  {COLUMNS.map((column) => (
                    <div key={column.label} className="flex justify-between gap-2">
                      <dt className="text-ink-3">{column.label}</dt>
                      <dd className="tabular-nums text-ink">{column.text(row)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {none.length || failed.length || pending.length ? (
        <div className={`${panelSoftClass} space-y-1 p-3 text-xs leading-relaxed text-ink-muted`}>
          {none.length ? <p>Data unavailable - no recent US-dollar annual figures at SEC for: {none.join(', ')}.</p> : null}
          {failed.length ? <p>Data unavailable - SEC did not answer for: {failed.join(', ')}.</p> : null}
          {pending.length ? <p>Not read yet: {pending.join(', ')}. Reload in a minute.</p> : null}
        </div>
      ) : null}
    </div>
  );
}

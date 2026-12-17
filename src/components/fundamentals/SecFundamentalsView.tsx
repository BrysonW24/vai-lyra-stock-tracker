'use client';

import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { SourceLink } from '@/components/SourceLink';
import { FALLBACK_ZONE, LocalDay, formatDay } from '@/components/LocalTime';
import { TickerLogo } from '@/components/TickerLogo';
import { TableHeading } from '@/components/tables/heading';
import { formatSignedPercent } from '@/lib/format';
import { QUALITY_MAX, qualityScore } from '@/lib/fundamentals';
import type { FundamentalsRow } from '@/lib/sec/read';
import { Action } from '@/components/ScreenKit';
import { Chips, PageHeader } from '@/components/ScreenKitForms';
import { panelClass, panelSoftClass } from '@/lib/ui';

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

/** The shared Source link, on the row where the figure appears: SEC, the filing list, when it was read (row 579). */
const sourceOf = (row: Ok, pageRead: string | null) => (
  <SourceLink
    name="SEC EDGAR"
    href={secFilingsUrl(row.symbol)}
    // The page says once when it read SEC; a row says its own read time only when that is another day.
    // Days are compared in one fixed zone (Sydney, the first-paint zone), so server and browser always agree.
    readAt={pageRead && formatDay(row.readAt, FALLBACK_ZONE) === formatDay(pageRead, FALLBACK_ZONE) ? null : row.readAt}
    className="-ml-2 max-w-full flex-wrap !text-xs"
  />
);

/** The phone list opens on this many companies; Show more opens the rest. */
const PHONE_FIRST = 10;

const names = (rows: FundamentalsRow[], state: FundamentalsRow['state']) => rows.filter((row) => row.state === state).map((row) => row.symbol);

export function SecFundamentalsView({ rows }: { rows: FundamentalsRow[] }) {
  const [sort, setSort] = useState<{ column: number; down: boolean }>({ column: 0, down: true });
  const [phoneAll, setPhoneAll] = useState(false);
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

  const leader = sorted.reduce<Ok | null>((best, row) =>
    row.figures.revenue !== null && (best === null || row.figures.revenue > (best.figures.revenue ?? -Infinity)) ? row : best, null);
  const oldestRead = sorted.map((row) => row.readAt).sort()[0] ?? null;
  const [none, failed, pending] = [names(rows, 'none'), names(rows, 'failed'), names(rows, 'pending')];
  const pick = (column: number) => setSort((current) => ({ column, down: current.column === column ? !current.down : true }));

  const metric = COLUMNS[sort.column]!;
  return (
    <div className="space-y-3 pb-20 md:pb-0">
      <div className="space-y-1">
        <PageHeader title="Company figures" sub="Latest annual figures, as filed" />
        {leader && (
          <div className="terminal-panel my-3 rounded-panel p-4">
            <p className="text-sub font-semibold text-ink-2">Largest annual revenue in this read</p>
            <p className="flex flex-wrap items-baseline gap-2 text-body font-semibold text-ink">
              <span className="text-figure font-bold tabular-nums">{usd(leader.figures.revenue)}</span>
              {leader.symbol}
            </p>
            <p className="text-xs text-ink-3">SEC EDGAR · Read <LocalDay iso={leader.readAt} /></p>
          </div>
        )}
        <p className="text-xs leading-relaxed text-ink-muted">
          Latest annual figures from SEC EDGAR, in US dollars, as each company filed them
          {oldestRead ? <>. Read from SEC <LocalDay iso={oldestRead} /> or later</> : ''}. Every row names its fiscal year and filing date.
        </p>
        <details>
          <summary className="min-h-11 cursor-pointer py-3 text-sub font-semibold text-blue-info">How quality is scored</summary>
          <p className="text-sub leading-relaxed text-ink-2">
          Quality is Lyra&apos;s blend, from 0 to {QUALITY_MAX}: revenue growth 40% (counted up to 50%), gross margin 30%, free cash flow margin 30%. Filings carry no share price,
          so no market value or price ratios are shown.
          </p>
        </details>
      </div>

      {sorted.length ? (
        <>
          <div className={`${panelClass} hidden overflow-x-auto md:block`}>
            <table className="w-full text-left text-xs">
              <thead className="text-xs uppercase tracking-wide text-ink-3">
                <tr>
                  <TableHeading label="Company" help="Ticker and fiscal year of the latest SEC annual filing." className="px-3 py-2" />
                  {COLUMNS.map((column, index) => (
                    <TableHeading key={column.label} label={column.label} help={`${column.label} from the latest SEC annual filing; missing values sort last.`} className="px-1 py-2 text-right lg:px-2" sortKey={String(index)} sort={{ key: String(sort.column), direction: sort.down ? 'descending' : 'ascending' }} onSort={(key) => pick(Number(key))} />
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sorted.map((row) => (
                  <tr key={row.symbol}>
                    {/* Row 644: at 768 the company cell was 136px and wrapped each row to 192px (page 12,400px). */}
                    <th scope="row" className="min-w-[11rem] px-3 py-2 font-normal">
                      <span className="flex items-center gap-1.5 font-semibold text-ink">
                        <TickerLogo symbol={row.symbol} companyName={row.name} size={16} />
                        {row.symbol}
                      </span>
                      <span className="block text-xs text-ink-3">{filedLine(row)}</span>
                      {sourceOf(row, oldestRead)}
                    </th>
                    {COLUMNS.map((column) => (
                      <td key={column.label} className="px-1 py-2 text-right tabular-nums text-ink-2 lg:px-2">
                        {column.text(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 md:hidden">
            <Chips label="Rank companies by" value={String(sort.column)}
              options={[0, 1, 2, 8].map((index) => ({
                value: String(index), label: index === 2 ? 'Margin' : COLUMNS[index]!.label,
              }))}
              onChange={(index) => setSort({column: Number(index), down: true})} />
            <p className="text-xs text-ink-3" role="status">{metric.label} · {sort.down ? 'Highest' : 'Lowest'} first</p>
            <ul className={`${panelClass} divide-y divide-line px-4`}>
              {(phoneAll ? sorted : sorted.slice(0, PHONE_FIRST)).map((row) => (
                <li key={row.symbol}>
                  <details className="group">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-3 [&::-webkit-details-marker]:hidden">
                      <TickerLogo symbol={row.symbol} companyName={row.name} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-body font-semibold text-ink">{row.symbol}</span>
                        <span className="block text-xs text-ink-3">{row.name}</span>
                      </span>
                      <span className="text-right tabular-nums">
                        <span className="block text-body font-semibold text-ink">{metric.text(row)}</span>
                        {sort.column === 0 && <span className="block text-xs text-ink-2">{growth(row.figures.revenueGrowth)}</span>}
                      </span>
                      <ChevronDown aria-hidden size={16} className="shrink-0 text-ink-3 group-open:rotate-180" />
                    </summary>
                    <p className="text-xs text-ink-3">{filedLine(row)}</p>
                    {sourceOf(row, oldestRead)}
                    <dl className="space-y-1.5 pb-4 text-sub">
                      {COLUMNS.map((column) => (
                        <div key={column.label} className="flex justify-between gap-2">
                          <dt className="text-ink-3">{column.label}</dt>
                          <dd className="tabular-nums text-ink">{column.text(row)}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                </li>
              ))}
            </ul>
            {!phoneAll && sorted.length > PHONE_FIRST && <Action quiet wide onClick={() => setPhoneAll(true)}>{`Show all ${sorted.length}`}</Action>}
          </div>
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

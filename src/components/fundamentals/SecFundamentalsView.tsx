'use client';

import { useEffect, useMemo, useState } from 'react';
import { HealthChecks } from '@/components/fundamentals/HealthChecks';
import { SourceLink } from '@/components/SourceLink';
import { FALLBACK_ZONE, formatDay } from '@/components/LocalTime';
import { TickerLogo } from '@/components/TickerLogo';
import { TableHeading } from '@/components/tables/heading';
import { formatSignedPercent } from '@/lib/format';
import { QUALITY_MAX, qualityScore } from '@/lib/fundamentals';
import type { FundamentalsRow } from '@/lib/sec/read';
import { Action, HeadlineFigure, ListCard, SourceLine } from '@/components/ScreenKit';
import { Chips, OpeningRow, PageHeader, Sheet } from '@/components/ScreenKitForms';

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
/** Green for a rise and red for a fall, as figures are everywhere else. */
const growthTone = (value: number | null) => ((value ?? 0) > 0 ? 'text-positive' : (value ?? 0) < 0 ? 'text-negative-soft' : 'text-ink-2');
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

/**
 * Where the figures came from: the company's own filing list at SEC for the form it files, found by
 * SEC's company number (the ticker only where no number is cached; SEC does not know every ticker).
 */
export const secFilingsUrl = (row: Pick<Ok, 'symbol' | 'cik' | 'figures'>) =>
  `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${encodeURIComponent(row.cik ?? row.symbol)}&type=${encodeURIComponent(row.figures.form.replace(/\/A$/, ''))}&dateb=&owner=include&count=10`;

/** The shared Source link, on the row where the figure appears: SEC, the filing list, when it was read (row 579). */
const sourceOf = (row: Ok, pageRead: string | null, zone: string) => (
  <SourceLink
    name="SEC EDGAR"
    href={secFilingsUrl(row)}
    // The page says once when it read SEC; a row says its own read time only when that is another day.
    // Days are the reader's own, as the read times are (Sydney on the first paint, so server and browser agree).
    readAt={pageRead && formatDay(row.readAt, zone) === formatDay(pageRead, zone) ? null : row.readAt}
    className="-ml-2 max-w-full flex-wrap !text-xs"
  />
);

/** The phone list opens on this many companies; Show more opens the rest (explore-fundamentals.html). */
const PHONE_FIRST = 4;

/** Alphabet lists two share classes with one set of figures: one row, naming both tickers. */
const SHARE_CLASSES: ReadonlyArray<readonly [string, string]> = [['GOOGL', 'GOOG']];

const names = (rows: FundamentalsRow[], state: FundamentalsRow['state']) => rows.filter((row) => row.state === state).map((row) => row.symbol);

export function SecFundamentalsView({ rows, industries = {} }: { rows: FundamentalsRow[]; industries?: Record<string, string> }) {
  const [sort, setSort] = useState<{ column: number; down: boolean }>({ column: 0, down: true });
  const [phoneAll, setPhoneAll] = useState(false);
  const [openSymbol, setOpenSymbol] = useState<string | null>(null);
  // The second class of a pair is left out when the first has figures, and the first names both.
  const [shown, tickers] = useMemo(() => {
    const ok = new Set(rows.filter((row) => row.state === 'ok').map((row) => row.symbol));
    const pairs = SHARE_CLASSES.filter(([first, second]) => ok.has(first) && ok.has(second));
    const label: Record<string, string> = Object.fromEntries(pairs.map(([first, second]) => [first, `${first}, ${second}`]));
    const joined = rows
      .filter((row) => !pairs.some(([, second]) => row.symbol === second))
      // The joined row is the company, not the one class: "Alphabet", never "Alphabet Class A".
      .map((row) => (label[row.symbol] ? { ...row, name: row.name.replace(/ Class [A-Z]$/, '') } : row));
    return [joined, label];
  }, [rows]);
  // The first paint is Sydney time on server and browser; then the reader's own zone.
  const [zone, setZone] = useState(FALLBACK_ZONE);
  useEffect(() => setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || FALLBACK_ZONE), []);
  const tickersOf = (row: Ok) => tickers[row.symbol] ?? row.symbol;
  const sorted = useMemo(() => {
    const value = COLUMNS[sort.column]!.value;
    return shown
      .filter((row): row is Ok => row.state === 'ok')
      .sort((a, b) => {
        const [x, y] = [value(a), value(b)];
        // A missing figure goes last whichever way the column is sorted.
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        return sort.down ? y - x : x - y;
      });
  }, [shown, sort]);

  const leader = sorted.reduce<Ok | null>((best, row) =>
    row.figures.revenue !== null && (best === null || row.figures.revenue > (best.figures.revenue ?? -Infinity)) ? row : best, null);
  const oldestRead = sorted.map((row) => row.readAt).sort()[0] ?? null;
  const oneReadDay = oldestRead !== null && sorted.every((row) => formatDay(row.readAt, zone) === formatDay(oldestRead, zone));
  const [none, failed, pending, unclear] = [names(shown, 'none'), names(shown, 'failed'), names(shown, 'pending'), names(shown, 'unclear')];
  const pick = (column: number) => setSort((current) => ({ column, down: current.column === column ? !current.down : true }));

  const metric = COLUMNS[sort.column]!;
  const opened = sorted.find((row) => row.symbol === openSymbol) ?? null;
  return (
    <div className="mx-auto max-w-xl space-y-3 pb-20 md:max-w-none md:pb-0">
      <PageHeader title="Company figures" sub="Latest annual figures, as filed" />

      {leader && (
        <section aria-label="Largest by revenue" className="terminal-panel rounded-panel p-4">
          <HeadlineFigure label="Largest by revenue" value={usd(leader.figures.revenue)} note={`${leader.name} · year to ${date(leader.figures.periodEnd)}`} />
        </section>
      )}

      {sorted.length ? (
        <>
          <div className="md:hidden">
            <Chips oneRow label="Rank companies by" value={String(sort.column)}
              options={[0, 1, 2, 8].map((index) => ({
                value: String(index), label: index === 2 ? 'Margin' : COLUMNS[index]!.label,
              }))}
              onChange={(index) => setSort({column: Number(index), down: true})} />
          </div>
          <p className="sr-only" role="status">{metric.label} · {sort.down ? 'Highest' : 'Lowest'} first</p>

          <div className="terminal-panel hidden overflow-x-auto rounded-panel md:block">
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
                        {tickersOf(row)}
                      </span>
                      <span className="block text-xs text-ink-3">{filedLine(row)}</span>
                      {sourceOf(row, oldestRead, zone)}
                    </th>
                    {COLUMNS.map((column) => (
                      <td key={column.label} className={`px-1 py-2 text-right tabular-nums lg:px-2 ${column.label === 'Growth' && (row.figures.revenueGrowth ?? 0) < 0 ? 'text-negative-soft' : 'text-ink-2'}`}>
                        {column.text(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 md:hidden">
            <ListCard label="Companies">
              {(phoneAll ? sorted : sorted.slice(0, PHONE_FIRST)).map((row) => (
                <li key={row.symbol} className="border-b border-line last:border-b-0">
                  <button type="button" onClick={() => setOpenSymbol(row.symbol)} className="flex min-h-[52px] w-full items-center gap-2 py-3 text-left">
                    <TickerLogo symbol={row.symbol} companyName={row.name} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-body font-semibold text-ink">{tickersOf(row)}</span>
                      <span className="block text-xs text-ink-3">{[row.name, industries[row.symbol]].filter(Boolean).join(' · ')}</span>
                      <span className="block text-xs text-ink-3">Year to {date(row.figures.periodEnd)}</span>
                    </span>
                    <span className="text-right tabular-nums">
                      {sort.column === 0 && row.figures.revenue === null ? (
                        <span className="block text-xs text-ink-2">No revenue reported</span>
                      ) : (
                        <>
                          <span className={`block text-body font-semibold ${sort.column === 1 ? growthTone(row.figures.revenueGrowth) : 'text-ink'}`}>{metric.text(row)}</span>
                          {sort.column === 0 && row.figures.revenueGrowth !== null && <span className={`block text-xs ${growthTone(row.figures.revenueGrowth)}`}>{growth(row.figures.revenueGrowth)}</span>}
                        </>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ListCard>
            {!phoneAll && sorted.length > PHONE_FIRST && <Action quiet wide onClick={() => setPhoneAll(true)}>Show more</Action>}
          </div>
        </>
      ) : null}

      {/* A read that failed or has not happened is said on the page; the rest is one tap deeper. */}
      {failed.length || pending.length ? (
        <div className="space-y-1 px-1 text-xs leading-relaxed text-ink-3">
          {failed.length ? <p>Data unavailable - SEC did not answer for: {failed.join(', ')}.</p> : null}
          {pending.length ? <p>Not read yet: {pending.join(', ')}. Reload in a minute.</p> : null}
        </div>
      ) : null}
      {!sorted.length && !failed.length && !pending.length ? (
        <p className="px-1 text-sub text-ink-2">SEC has no recent US-dollar annual figures for any of these names</p>
      ) : null}

      <ListCard label="About these figures">
        <OpeningRow name="How quality is worked out">
          <p className="pb-3 text-sub leading-relaxed text-ink-2">
            Quality is Lyra&apos;s blend, from 0 to {QUALITY_MAX}: revenue growth 40% (counted up to 50%), gross margin 30%, free cash flow margin 30%. Filings carry no share price,
            so no market value or price ratios are shown.
          </p>
        </OpeningRow>
        {none.length ? (
          <OpeningRow name="Names without figures">
            <p className="pb-3 text-sub leading-relaxed text-ink-2">No recent US-dollar annual figures at SEC for: {none.join(', ')}.</p>
          </OpeningRow>
        ) : null}
        {unclear.length ? (
          <OpeningRow name="Tickers the SEC does not tie to one company">
            <p className="pb-3 text-sub leading-relaxed text-ink-2">The SEC lists each of these for two companies, or answered with another company&apos;s file, so Lyra shows no figures for them: {unclear.join(', ')}.</p>
          </OpeningRow>
        ) : null}
      </ListCard>

      <SourceLine words={[
        'Figures: SEC EDGAR, in US dollars, as each company filed them',
        oldestRead ? `read ${formatDay(oldestRead, zone)}${oneReadDay ? '' : ' or later'}` : '',
        'No share price, so no price ratios',
      ].filter(Boolean).join(' · ')} />

      <Sheet open={opened !== null} title={opened ? tickersOf(opened) : ''} onClose={() => setOpenSymbol(null)}>
        {opened && (
          <div className="space-y-3">
            <p className="text-sub text-ink-3">{[opened.name, industries[opened.symbol]].filter(Boolean).join(' · ')}</p>
            {opened.figures.revenue === null ? (
              <p className="text-body font-semibold text-ink">No revenue reported · year to {date(opened.figures.periodEnd)}</p>
            ) : (
              <HeadlineFigure label="Revenue" value={usd(opened.figures.revenue)}
                change={opened.figures.revenueGrowth === null ? undefined : `${growth(opened.figures.revenueGrowth)} on the year`}
                tone={(opened.figures.revenueGrowth ?? 0) > 0 ? 'up' : (opened.figures.revenueGrowth ?? 0) < 0 ? 'down' : 'flat'}
                note={`Year to ${date(opened.figures.periodEnd)}`} />
            )}
            <dl className="space-y-1.5 text-sub">
              {COLUMNS.slice(2).map((column) => (
                <div key={column.label} className="flex justify-between gap-2">
                  <dt className="text-ink-3">{column.label === 'Op margin' ? 'Operating margin' : column.label === 'Quality' ? `Quality, out of ${QUALITY_MAX}` : column.label}</dt>
                  <dd className="tabular-nums text-ink">{column.text(opened)}</dd>
                </div>
              ))}
            </dl>
            <HealthChecks figures={opened.figures} />
            <p className="text-xs text-ink-3">{filedLine(opened)}</p>
            {/* This sheet is the one place a row's source is read, so it always says when. */}
            {sourceOf(opened, null, zone)}
            <Action quiet wide external href={secFilingsUrl(opened)}>{`Open the ${opened.figures.form}`}</Action>
          </div>
        )}
      </Sheet>
    </div>
  );
}

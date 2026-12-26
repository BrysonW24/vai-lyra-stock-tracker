import { StepBars, StepsCard } from '@/components/charts/StepBars';
import { KeyValueRow } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { writtenDay } from '@/lib/local-day';
import type { ProfitYear } from '@/lib/sec/profit-steps';
import type { CompanyMoney } from '@/lib/sec/read';
import { addUp, type StepRow } from '@/lib/steps';

type Known = ProfitYear & { sales: number; profit: number };
const known = (year: ProfitYear | undefined): year is Known => Boolean(year && year.sales !== null && year.sales > 0 && year.profit !== null);

const UNITS = [[1e12, 'tn', 0.01], [1e9, 'bn', 0.1], [1e6, 'm', 0.1]] as const;

/** The costs between sales and profit, in the report's order. One line when the report does not give both parts. */
function costs(year: Known): Array<{ name: string; means?: string; value: number }> {
  const { sales, gross, operating, profit } = year;
  if (gross === null || operating === null) return [{ name: 'All costs', value: profit - sales }];
  return [
    { name: 'Making it', means: 'The cost of what it sold', value: gross - sales },
    { name: 'Running it', means: 'Selling, offices and the rest', value: operating - gross },
    { name: 'Tax, other', means: 'Tax, interest and the rest', value: profit - operating },
  ];
}

/** Sales stepping down to profit, all in one unit, so what is printed adds up. */
export function salesSteps(year: Known): StepRow[] {
  const [size, mark, part] = UNITS.find(([least]) => year.sales >= least) ?? [1, '', 1];
  const digits = part === 1 ? 0 : part === 0.1 ? 1 : 2;
  const parts = costs(year);
  const added = addUp(parts.map(({ value }) => value), year.profit, size * part, year.sales);
  if (!added) return [];
  const words = (units: number, step = false) => `${units < 0 ? '-' : step && units > 0 ? '+' : ''}US$${(Math.abs(units) * part).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}${mark}`;
  const sales = Math.round(year.sales / (size * part));
  return [
    { name: 'Sales', value: sales, text: words(sales), total: true },
    ...parts.map(({ name }, at) => ({ name, value: added.steps[at]!, text: words(added.steps[at]!, true) })),
    { name: added.total < 0 ? 'Loss' : 'Profit', value: added.total, text: words(added.total), total: true },
  ];
}

const cents = (year: Known) => Math.round((year.profit / year.sales) * 100) || 0;
/** "Oct 2026": the drawing names a year by the month it ends in. */
const month = (day: string) => writtenDay(day).split(' ').slice(-2).join(' ');
const AGO = ['This year', 'The year before', 'Two years before'];

function EachDollar({ year }: { year: Known }) {
  const parts = costs(year);
  const added = addUp(parts.map(({ value }) => value), year.profit, year.sales / 100, year.sales);
  if (!added) return null;
  return (
    <ul aria-label="Where each $1 of sales went">
      {parts.map(({ name, means }, at) => {
        const spent = -added.steps[at]!;
        return <KeyValueRow key={name} label={name} second={means} value={spent < 0 ? `+${-spent}c` : `${spent}c`} />;
      })}
      <KeyValueRow label={added.total < 0 ? 'Lost' : 'Kept as profit'} value={`${Math.abs(added.total)}c`} />
    </ul>
  );
}

/**
 * What a company keeps from each $1 of sales, with the steps from sales to profit (chart-waterfall-v3.html, frames 3
 * and 4). Nothing when the accounts were not read: the card beside it, How it makes money, says why.
 */
export function SalesStepsCard({ read }: { read: CompanyMoney }) {
  if (read.state !== 'ok' || !read.money?.profit) return null;
  const years = read.money.profit;
  const [year] = years;
  if (!known(year)) {
    return (
      <section aria-label="Kept from each $1 of sales" className="terminal-panel rounded-panel p-[16px]">
        <p className="text-sub text-ink-3">Its newest yearly report does not give Lyra both sales and profit, so what it keeps from each $1 of sales is not shown.</p>
      </section>
    );
  }
  const kept = cents(year);
  const loss = year.profit < 0;
  const earlier = years.filter(known);
  return (
    <StepsCard label={loss ? 'Lost on each $1 of sales' : 'Kept from each $1 of sales'} figure={`${Math.abs(kept)}c`} tone={loss ? 'down' : 'flat'} second={`Year to ${month(year.periodEnd)}`}>
      <StepBars rows={salesSteps(year)} label="From sales to profit" />
      {year.gross === null || year.operating === null ? <p className="text-small text-ink-3">Lyra cannot split the costs for this company yet.</p> : null}
      <ul className="border-t border-line">
        <OpeningRow name="Where each $1 of sales went"><EachDollar year={year} /></OpeningRow>
        {earlier.length > 1 ? (
          <OpeningRow name="Kept, against earlier years">
            <ul aria-label="Kept, against earlier years">
              {earlier.map((each) => <KeyValueRow key={each.periodEnd} label={AGO[years.indexOf(each)]!} second={`To ${month(each.periodEnd)}`} value={each.profit < 0 ? `${Math.abs(cents(each))}c lost` : `${cents(each)}c`} />)}
            </ul>
          </OpeningRow>
        ) : null}
      </ul>
      <p className="text-xs text-ink-3">Company report filed with the SEC, {writtenDay(year.filing!.filed)} · US dollars</p>
    </StepsCard>
  );
}

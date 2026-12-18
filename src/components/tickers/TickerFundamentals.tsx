import { formatSessionDay } from '@/lib/format';
import { getTickerFundamentals, type FundamentalsRead, type TickerFundamentals as Figures } from '@/lib/fundamentals-live';
import { panelClass, statCellClass, statLabelClass, statValueClass } from '@/lib/ui';

interface Line {
  label: string;
  /** One plain sentence for a reader new to the term. */
  hint: string;
  value: string;
}

const pct = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
const plainPct = (value: number) => `${value.toFixed(1)}%`;
const times = (value: number) => `${value.toFixed(1)}x`;

function marketCap(billions: number): string {
  if (billions >= 1000) return `$${(billions / 1000).toFixed(2)}T`;
  if (billions >= 1) return `$${billions.toFixed(1)}B`;
  return `$${(billions * 1000).toFixed(0)}M`;
}

/** A price-to-earnings figure only means something while the company earns: a loss makes it not meaningful. */
function earningsMultiple(value: number): string {
  return value > 0 ? times(value) : 'Not meaningful (loss)';
}

/** The figures the snapshot carries, in reading order, each with its plain meaning. Blanks are left out. */
export function fundamentalsLines(f: Figures): Line[] {
  const lines: Array<Line | null> = [
    f.marketCapBillions !== null ? { label: 'Market cap', hint: 'What the whole company is valued at on the market.', value: marketCap(f.marketCapBillions) } : null,
    f.revenueGrowthPct !== null ? { label: 'Revenue growth', hint: 'Sales over the last 12 months against the 12 before.', value: pct(f.revenueGrowthPct) } : null,
    f.grossMarginPct !== null ? { label: 'Gross margin', hint: 'Of each dollar of sales, what is left after the cost of making it.', value: plainPct(f.grossMarginPct) } : null,
    f.operatingMarginPct !== null ? { label: 'Operating margin', hint: 'Of each dollar of sales, what is left after running the business.', value: plainPct(f.operatingMarginPct) } : null,
    f.epsGrowthPct !== null ? { label: 'Earnings growth', hint: 'Earnings per share over 12 months against the 12 before.', value: pct(f.epsGrowthPct) } : null,
    f.pe !== null ? { label: 'P/E', hint: 'Share price divided by the last 12 months of earnings per share.', value: earningsMultiple(f.pe) } : null,
    f.forwardPe !== null ? { label: 'Forward P/E', hint: 'Share price divided by the earnings expected over the next 12 months.', value: earningsMultiple(f.forwardPe) } : null,
    f.priceToSales !== null ? { label: 'Price / sales', hint: 'Market cap divided by the last 12 months of sales.', value: times(f.priceToSales) } : null,
    f.evToEbitda !== null ? { label: 'EV / EBITDA', hint: 'Company value including debt, divided by operating earnings before non-cash costs.', value: times(f.evToEbitda) } : null,
  ];
  return lines.filter((line): line is Line => line !== null);
}

/** The panel for a read that has already happened (pure, so it can be tested). */
export function FundamentalsPanel({ symbol, read }: { symbol: string; read: FundamentalsRead }) {
  // Solo has no database and stores no company figures: say nothing rather than an empty panel.
  if (read.status === 'no_database') return null;
  const title = (
    <h2 id="fundamentals-title" className="text-sm font-semibold text-ink">
      Company figures
    </h2>
  );
  if (read.status !== 'ok') {
    return (
      <section className={`${panelClass} space-y-1 p-3`} aria-labelledby="fundamentals-title" data-testid="ticker-fundamentals">
        {title}
        <p className="text-[12px] text-ink-dim">
          {read.status === 'none' ? `No company figures are stored for ${symbol} yet.` : 'Company figures could not be read just now.'}
        </p>
      </section>
    );
  }
  const f = read.fundamentals;
  const day = formatSessionDay(f.snapshotDate);
  return (
    <section className={`${panelClass} space-y-2 p-3`} aria-labelledby="fundamentals-title" data-testid="ticker-fundamentals">
      {title}
      <p className="text-[12px] leading-snug text-ink-dim">The company behind the chart, in reported figures. Research context, not a reason on its own to act.</p>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {fundamentalsLines(f).map((line) => (
          <div key={line.label} className={statCellClass}>
            <dt className={statLabelClass}>{line.label}</dt>
            <dd className={`${statValueClass} text-sm`}>{line.value}</dd>
            <dd className="mt-0.5 text-xs leading-snug text-ink-3">{line.hint}</dd>
          </div>
        ))}
      </dl>
      <p className="break-words text-xs leading-snug text-ink-3" data-testid="fundamentals-source">
        Source:{' '}
        {f.source?.url ? (
          <a href={f.source.url} target="_blank" rel="noopener noreferrer" className="inline-block py-[calc((44px-1lh)/2)] -my-[calc((44px-1lh)/2)] underline">
            {f.source.name}
          </a>
        ) : (
          (f.source?.name ?? 'the nightly company-figures read')
        )}
        {day ? ` - snapshot for ${day}` : ''}
      </p>
    </section>
  );
}

/** Server component: reads the newest stored snapshot for the name and draws it. */
export async function TickerFundamentals({ symbol }: { symbol: string }) {
  const read = await getTickerFundamentals(symbol);
  return <FundamentalsPanel symbol={symbol.toUpperCase()} read={read} />;
}

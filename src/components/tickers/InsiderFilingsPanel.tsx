import { LocalTime } from '@/components/LocalTime';
import { SourceLink } from '@/components/SourceLink';
import type { InsiderFilingsRead } from '@/lib/emerging-winner/insider-filings';

const date = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const number = new Intl.NumberFormat('en-AU', { maximumFractionDigits: 2 });
const usd = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });

function printedDate(value: string | null): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Date not recorded';
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? "Date not recorded" : date.format(parsed);
}

export function InsiderFilingsPanel({ read }: { read: InsiderFilingsRead }) {
  return (
    <section aria-labelledby="ticker-form4" className="terminal-panel rounded-panel p-4">
      <h2 id="ticker-form4" className="text-sm font-semibold text-ink">Insider Form 4 trades</h2>
      <p className="mt-1 text-xs text-ink-3">Open-market purchases and sales from up to six recent filings in the 90-day worker window. Other transaction codes are excluded.</p>
      {read.status === 'unavailable' ? (
        <p className="mt-2 text-xs text-ink-3">Form 4 trade details are unavailable for this name.</p>
      ) : (
        <>
          <p className="mt-1 text-xs text-ink-3">Read for the scan <LocalTime iso={read.predictedAt} /></p>
          {read.filings.length === 0 ? (
            <p className="mt-2 text-xs text-ink-3">No open-market Form 4 trades were recorded in the 90-day window.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {read.filings.map((filing) => (
                <li className="py-2" key={filing.url}>
                  <p className="text-xs text-ink-3">Filed {printedDate(filing.filed)}</p>
                  <ul className="mt-1 space-y-1">
                    {filing.transactions.map((trade, index) => (
                      <li className="text-sm text-ink" key={`${filing.url}-${index}`}>
                        {printedDate(trade.date)} - {trade.side === 'buy' ? 'Bought' : 'Sold'} {number.format(trade.shares)} shares at {usd.format(trade.price_usd)} ({usd.format(trade.value_usd)})
                      </li>
                    ))}
                  </ul>
                  <SourceLink name="SEC EDGAR Form 4" href={filing.url} readAt={filing.read_at} className="max-w-full flex-wrap !text-xs" />
                  {!filing.read_at && <p className="text-xs text-ink-3">Source read time not recorded.</p>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

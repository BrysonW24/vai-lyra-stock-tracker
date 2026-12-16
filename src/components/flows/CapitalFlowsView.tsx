'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Action, HeadlineFigure } from '@/components/ScreenKit';
import { Chips } from '@/components/ScreenKitForms';
import { TickerLogo } from '@/components/TickerLogo';
import { SourceLink } from '@/components/SourceLink';
import { LocalTime } from '@/components/LocalTime';
import { formatCompactCurrency, formatCurrency, formatShares } from '@/lib/format';
import type { InsiderFeed } from '@/lib/emerging-winner/flow';

const date = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const price = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
const filters = [
  { value: 'all', label: 'All' },
  { value: 'buy', label: 'Buys' },
  { value: 'sell', label: 'Sells' },
  { value: 'expansion', label: 'Expansion' },
];
const pageSize = 12;

export function CapitalFlowsView({ feed = { status: 'empty' } }: { feed?: InsiderFeed }) {
  const [filter, setFilter] = useState('all');
  const [limit, setLimit] = useState(pageSize);
  const rows = feed.status === 'ready' ? feed.trades.filter(tx => filter === 'all' || tx.side === filter) : [];

  return (
    <div className="space-y-3">
      {feed.status === 'ready' && (
        <>
          <HeadlineFigure label="Insider trades reported in 30 days" value={String(feed.trades.length)}
            note={`Form 4 coverage · ${feed.covered} of ${feed.candidates} companies in this scan`} />
          <p className="text-xs text-ink-3">Scanned <LocalTime iso={feed.scanned} /> · US dollars</p>
          {feed.partial && <p className="text-xs text-ink-2">Records with incomplete details are excluded.</p>}
          <Chips label="Filter activity" value={filter} options={filters} onChange={(next) => { setFilter(next); setLimit(pageSize); }} />
          {filter === 'expansion' ? (
            <p className="terminal-panel rounded-panel p-4 text-sub text-ink-2">Company expansion reports are not connected yet.</p>
          ) : rows.length === 0 ? (
            <p role="status" className="text-sub text-ink-2">No matching trades in the filings Lyra read.</p>
          ) : (
            <>
              <ul className="terminal-panel divide-y divide-line rounded-panel px-3">
                {rows.slice(0, limit).map((tx, i) => (
                  <li key={`${filter}-${tx.url}-${i}`}>
                    <details className="group">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-3 [&::-webkit-details-marker]:hidden">
                        <TickerLogo symbol={tx.symbol} size={30} drawn />
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-body font-semibold text-ink">{tx.symbol}</span>
                          <span className="block text-xs text-ink-3">Filed {date.format(new Date(tx.filed))}</span>
                        </span>
                        <span className="text-right">
                          <span className="block text-sub font-semibold tabular-nums text-ink">US{formatCompactCurrency(tx.value_usd)}</span>
                          {tx.side === 'buy' ? <span className="text-xs text-positive">Bought</span> : <span className="text-xs text-negative-soft">Sold</span>}
                        </span>
                        <ChevronDown aria-hidden size={16} className="shrink-0 text-ink-3 group-open:rotate-180" />
                      </summary>
                      <div className="space-y-1 pb-3 text-sub text-ink-2">
                        <p>{tx.date ? `Traded ${date.format(new Date(tx.date))}` : 'Trade date not recorded'}</p>
                        <p>{formatShares(tx.shares)} shares at US${price.format(tx.price_usd)}</p>
                        <p>Trade value US{formatCurrency(tx.value_usd)}</p>
                        <SourceLink name="SEC EDGAR Form 4" href={tx.url} readAt={tx.readAt} className="max-w-full flex-wrap !text-xs" />
                        {!tx.readAt && <p className="text-xs text-ink-3">Source read time not recorded.</p>}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
              {limit < rows.length && (
                <Action quiet wide onClick={() => setLimit(limit + pageSize)}>Show more trades</Action>
              )}
            </>
          )}
          <details className="text-sub text-ink-2">
            <summary className="min-h-11 cursor-pointer py-3 font-semibold text-blue-info">How it works</summary>
            <p>Lyra checks up to six recent Form 4 filings per company in the Rising names scan.</p>
            <p>Each row is one reported purchase or sale.</p>
            <p>Lyra uses the filing date to count the 30 days ending on the scan date.</p>
            <p>The filing alone cannot tell you why someone traded.</p>
            <p>Company expansion reports are not connected yet.</p>
          </details>
        </>
      )}
      {feed.status === 'unavailable' && (
        <div role="alert" className="terminal-panel space-y-2 rounded-panel p-4 text-sub">
          <p>Lyra could not load the insider records for this scan.</p>
          <Action onClick={() => window.location.reload()}>Try again</Action>
        </div>
      )}
      {feed.status === 'empty' && (
        <div role="note" className="terminal-panel space-y-1 rounded-panel p-4 text-sub text-ink-2">
          <p className="text-body font-semibold text-ink">No data yet</p>
          <p>Example data is withheld until verified insider or expansion records are available.</p>
        </div>
      )}
      <section className="terminal-panel space-y-3 rounded-panel p-4">
        <h2 className="text-body font-semibold text-ink">More from the SEC</h2>
        <Action href="/filings" wide>Company filings</Action>
        <Action href="/investors" quiet wide>Fund managers</Action>
      </section>
    </div>
  );
}

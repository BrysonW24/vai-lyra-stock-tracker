'use client';

import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Action, GroupLabel, HeadlineFigure } from '@/components/ScreenKit';
import { Chips } from '@/components/ScreenKitForms';
import { TickerLogo } from '@/components/TickerLogo';
import { SourceLink } from '@/components/SourceLink';
import { LocalTime } from '@/components/LocalTime';
import { formatCompactCurrency, formatCurrency, formatShares } from '@/lib/format';
import type { InsiderFeed } from '@/lib/emerging-winner/flow';

/**
 * Insiders and expansion as explore-flows.html draws it: the count in a card, the chips, then one feed
 * grouped by week. Every row is a trade from a stored SEC Form 4, so nothing here carries the render's
 * "Example data" label: its first frame is invented, and this page shows only what was filed.
 */

const date = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const day = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const price = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
const filters = [
  { value: 'all', label: 'All' },
  { value: 'buy', label: 'Buys' },
  { value: 'sell', label: 'Sells' },
  { value: 'expansion', label: 'Expansion' },
];
const pageSize = 12;
/** The kit notice's look, for the two states that are not a feed. */
const BOX = 'rounded-card px-[16px] py-[12px] text-sub text-ink-2';

type Trade = Extract<InsiderFeed, { status: 'ready' }>['trades'][number];

/** "This week" is the seven days of filings up to the scan day; the rest of the 30 days is "Earlier". */
function weekOf(scanned: string) {
  const start = new Date(scanned);
  start.setUTCDate(start.getUTCDate() - 6);
  return start.toISOString().slice(0, 10);
}

export function CapitalFlowsView({
  feed = { status: 'empty' },
  companies = {},
  industries = {},
}: {
  feed?: InsiderFeed;
  /** Company name by ticker, from the scan, for the row's second line. */
  companies?: Record<string, string>;
  /** Industry by ticker, from the scan list. */
  industries?: Record<string, string>;
}) {
  const [filter, setFilter] = useState('all');
  const [limit, setLimit] = useState(pageSize);
  const rows = feed.status === 'ready' ? feed.trades.filter((tx) => filter === 'all' || tx.side === filter) : [];
  const shown = rows.slice(0, limit);
  const since = feed.status === 'ready' ? weekOf(feed.scanned) : '';
  const groups = [
    { label: 'This week', trades: shown.filter((tx) => tx.filed >= since) },
    { label: 'Earlier', trades: shown.filter((tx) => tx.filed < since) },
  ].filter((group) => group.trades.length);
  // Lyra's own name for a scanned company, else the issuer's name as SEC lists it on the filing.
  const nameOf = (tx: Trade) => companies[tx.symbol] ?? tx.company;
  const who = (tx: Trade) => [tx.symbol, nameOf(tx), industries[tx.symbol]].filter(Boolean).join(' · ');

  return (
    <div className="space-y-[12px]">
      {feed.status === 'ready' && (
        <>
          <div className="terminal-panel rounded-panel p-[16px]">
            <HeadlineFigure
              label="Insider trades reported in 30 days"
              value={String(feed.trades.length)}
              note={`Form 4 coverage · ${feed.covered} of ${feed.candidates} companies in this scan`}
            />
          </div>
          {feed.partial && <p className="text-xs text-ink-2">Records with incomplete details are excluded.</p>}
          <Chips label="Filter activity" value={filter} options={filters} onChange={(next) => { setFilter(next); setLimit(pageSize); }} />
          {filter === 'expansion' ? (
            <p className={`${BOX} bg-blue-tint`}>Company expansion reports are not connected yet.</p>
          ) : rows.length === 0 ? (
            <p role="status" className="text-sub text-ink-2">No matching trades in the filings Lyra read.</p>
          ) : (
            <>
              {groups.map((group) => (
                <section key={group.label} aria-label={group.label} className="space-y-[8px]">
                  <GroupLabel>{group.label}</GroupLabel>
                  <ul className="terminal-panel rounded-panel px-4">
                    {group.trades.map((tx, i) => (
                      <li key={`${filter}-${tx.url}-${i}`} className="border-b border-line last:border-b-0">
                        <details className="group">
                          <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-[12px] py-[8px] [&::-webkit-details-marker]:hidden">
                            <TickerLogo symbol={tx.symbol} companyName={nameOf(tx)} size={36} drawn />
                            <span className="min-w-0 flex-1">
                              <span className="block text-body font-semibold text-ink">{tx.side === 'buy' ? 'Insider bought' : 'Insider sold'}</span>
                              <span className="block break-words text-xs text-ink-3">{who(tx)}</span>
                            </span>
                            <span className="shrink-0 text-right font-mono tabular-nums">
                              {/* Green for a purchase and red for a sale, with the word in the row's title as well. */}
                              <span className={`block text-body font-semibold ${tx.side === 'buy' ? 'text-positive' : 'text-negative-soft'}`}>
                                US{formatCompactCurrency(tx.value_usd)}
                              </span>
                              <span className="block font-sans text-xs text-ink-3">{day.format(new Date(tx.filed))}</span>
                            </span>
                            <ChevronDown aria-hidden size={16} className="shrink-0 text-ink-3 group-open:rotate-180" />
                          </summary>
                          <div className="mb-[12px] grid gap-[6px] rounded-control bg-ground p-[12px] text-sub text-ink">
                            <p>Filed {date.format(new Date(tx.filed))}</p>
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
                </section>
              ))}
              {limit < rows.length && (
                <Action quiet wide onClick={() => setLimit(limit + pageSize)}>Show more trades</Action>
              )}
            </>
          )}
          <p className="text-xs leading-relaxed text-ink-3">
            Insider trades: SEC Form 4, scanned <LocalTime iso={feed.scanned} /> · US dollars
          </p>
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
        <>
          <div role="alert" className={`${BOX} bg-negative-tint`}>
            <h2 className="text-body font-semibold text-ink">Insider records did not load</h2>
            <p className="mt-0.5">Lyra could not load the insider records for this scan.</p>
            <p className="mt-0.5">Nothing is shown rather than something out of date.</p>
          </div>
          <Action quiet wide onClick={() => window.location.reload()}>Try again</Action>
        </>
      )}
      {feed.status === 'empty' && (
        <>
          <div role="note" className={`${BOX} bg-blue-tint`}>
            <h2 className="text-body font-semibold text-ink">No data yet</h2>
            <p className="mt-0.5">Insider and expansion records are not connected.</p>
          </div>
          <p className="text-xs text-ink-3">Nothing is shown here until it is real.</p>
        </>
      )}
      <section className="terminal-panel space-y-3 rounded-panel p-4">
        <h2 className="text-body font-semibold text-ink">More from the SEC</h2>
        <Action href="/filings" quiet wide>Company filings</Action>
        <Action href="/investors" quiet wide>Fund managers</Action>
      </section>
    </div>
  );
}

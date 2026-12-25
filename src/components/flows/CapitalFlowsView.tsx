'use client';

import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Action, GroupLabel, HeadlineFigure, Notice, SourceLine } from '@/components/ScreenKit';
import { Chips } from '@/components/ScreenKitForms';
import { TickerLogo } from '@/components/TickerLogo';
import { SourceLink } from '@/components/SourceLink';
import { howItWorks } from '@/lib/how-it-works-links';
import { formatCompactCurrency, formatCurrency, formatShares } from '@/lib/format';
import type { InsiderFeed } from '@/lib/emerging-winner/flow';
import { insiderRoleLine, insiderWord } from '@/lib/emerging-winner/insider-words';

/**
 * Insiders and expansion as explore-flows.html draws it: the count in a card, the chips, then one feed
 * grouped by week. A row leads with who traded where the filing says ("Director bought"), else "Insider".
 * Every row is a trade from a stored SEC Form 4, so nothing here carries the render's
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
  read = '',
}: {
  feed?: InsiderFeed;
  /** Company name by ticker, from the scan, for the row's second line. */
  companies?: Record<string, string>;
  /** Industry by ticker, from the scan list. */
  industries?: Record<string, string>;
  /** When the filings were scanned, in the reader's zone: "5:35pm, 13 Dec". */
  read?: string;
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
              note={`Filings read for ${feed.covered} of the ${feed.candidates} companies in the Rising names scan`}
            />
          </div>
          {feed.partial && <p className="text-xs text-ink-2">Records with incomplete details are excluded.</p>}
          <Chips label="Filter activity" value={filter} options={filters} onChange={(next) => { setFilter(next); setLimit(pageSize); }} />
          {filter === 'expansion' ? (
            <Notice headline="No data yet." lines={['Company expansion records are not connected.']} />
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
                            {/* A word is never broken: where the longest one does not fit beside the amount, the amount goes under. */}
                            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-[12px]">
                              <span className="min-w-min flex-1">
                                <span className="block text-body font-semibold text-ink">{insiderWord(tx.role)} {tx.side === 'buy' ? 'bought' : 'sold'}</span>
                                <span className="block break-words text-xs text-ink-3">{who(tx)}</span>
                              </span>
                              <span className="ml-auto shrink-0 text-right font-mono tabular-nums">
                                {/* Green for a purchase and red for a sale, with the word in the row's title as well. */}
                                <span className={`block text-body font-semibold ${tx.side === 'buy' ? 'text-positive' : 'text-negative-soft'}`}>
                                  US{formatCompactCurrency(tx.value_usd)}
                                </span>
                                <span className="block font-sans text-xs text-ink-3">Filed {day.format(new Date(tx.filed))}</span>
                              </span>
                            </div>
                            <ChevronDown aria-hidden size={16} className="shrink-0 text-ink-3 group-open:rotate-180" />
                          </summary>
                          <div className="mb-[12px] grid gap-[6px] rounded-control bg-ground p-[12px] text-sub text-ink">
                            {insiderRoleLine(tx.role) && <p>{insiderRoleLine(tx.role)}</p>}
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
          <SourceLine words={`Insider trades: SEC Form 4${read ? `, scanned ${read}` : ''} · US dollars`} href={howItWorks('insiders')} />
        </>
      )}
      {feed.status === 'unavailable' && (
        <>
          <Notice kind="trouble" headline="This page did not load." lines={['Nothing is shown rather than something out of date.']} />
          <Action quiet wide onClick={() => window.location.reload()}>Try again</Action>
          <SourceLine words="Insider trades: SEC Form 4, no earlier read kept" href={howItWorks('insiders')} />
        </>
      )}
      {feed.status === 'empty' && (
        <>
          <Notice headline="No data yet." lines={['Insider and expansion records are not connected.']} />
          <SourceLine words="Nothing is shown here until it is real" href={howItWorks('insiders')} />
        </>
      )}
    </div>
  );
}

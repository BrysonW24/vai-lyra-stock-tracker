'use client';

/**
 * Dividends and splits for the names in the reader's book, from Yahoo's price history. In Solo the
 * book is read from this browser; only ticker symbols are asked about.
 */
import { useEffect, useState } from 'react';
import { clockTime } from '@/lib/format';
import { localDayIso } from '@/lib/local-day';
import { holdingSplit, splitNote } from '@/lib/holding-splits';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import type { Dividend } from '@/lib/market/corporate-actions';
import { holdingsKey, requestHoldingActions, type ActionsBySymbol } from '@/lib/request-holding-actions';
import { panelClass } from '@/lib/ui';
import type { DashboardData } from '@/types/scanner';

interface Held {
  symbol: string;
  quantity: number;
  averagePrice: number;
  purchaseDate?: string | null;
  splitNote?: string;
}

const DAY_MS = 86_400_000;
const date = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const money = (dividend: Dividend, currency: string | null) =>
  `${currency ? `${currency} ` : ''}${dividend.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

/** The day a stored read was made, in the reader's own time, e.g. "11 Dec 2026". */
const readDay = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Australia/Sydney' });

/** The zone ex-dividend dates are stated in. */
const EX_DATE_ZONE = 'America/New_York';

export function DividendsPanel({ data }: { data: Pick<DashboardData, 'mode' | 'portfolio'> }) {
  const [held, setHeld] = useState<Held[]>([]);
  const [actions, setActions] = useState<ActionsBySymbol | null | 'loading'>('loading');
  const account = data.mode === 'supabase';

  useEffect(() => {
    const sync = () => {
      const local = account ? [] : loadLocalHoldings().map((h) => ({ symbol: h.symbol, quantity: h.quantity, averagePrice: h.averageBuyPrice, purchaseDate: h.purchaseDate }));
      // The demo tour shows its sample book until the visitor saves a holding of their own.
      setHeld(account || (data.mode !== 'solo' && local.length === 0) ? data.portfolio : local);
    };
    sync();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    return () => window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
  }, [account, data.mode, data.portfolio]);

  const key = holdingsKey(held);
  useEffect(() => {
    if (!key) return;
    let live = true;
    setActions('loading');
    void requestHoldingActions(key, account).then((result) => {
      if (live) setActions(result);
    });
    return () => {
      live = false;
    };
  }, [account, key]);

  if (!held.length) return null;

  // Ex-dividend dates are New York dates, so upcoming and recent split on the New York day, not the UTC day.
  const now = new Date();
  const today = localDayIso(now, EX_DATE_ZONE);
  const yearAgo = localDayIso(new Date(now.getTime() - 365 * DAY_MS), EX_DATE_ZONE);
  const loaded = actions !== null && actions !== 'loading' ? actions : null;
  const readAt = loaded ? Object.values(loaded).flatMap((entry) => (entry ? [entry.readAt] : [])).sort()[0] : undefined;
  const stored = loaded ? Object.values(loaded).some((entry) => entry?.source === 'stored') : false;
  const sourceLabels = [...new Set(Object.values(loaded ?? {}).flatMap((entry) => entry
    ? [entry.provider ?? (entry.source === 'stored' ? 'Dividends stored from Yahoo Finance price history' : 'Yahoo Finance price history')]
    : []))];
  const symbols = [...new Set(held.map((h) => h.symbol))].sort();
  const notes = held.flatMap((holding) => {
    if (account) return holding.splitNote ? [holding.splitNote] : [];
    const known = loaded?.[holding.symbol];
    const note = known ? splitNote(holding.symbol, holding.quantity, holdingSplit(holding, known, holding.symbol.endsWith('.AX') ? localDayIso(now, 'Australia/Sydney') : today)) : null;
    return note ? [note] : [];
  });

  return (
    <section className={`${panelClass} mb-28 space-y-2 p-3 xl:mb-6`} aria-labelledby="dividends-title">
      <h2 id="dividends-title" className="text-sm font-semibold text-ink">
        Dividends and splits
      </h2>
      {actions === 'loading' ? (
        <p className="text-xs text-ink-3">Reading dividend and split history…</p>
      ) : !loaded ? (
        <p className="text-xs text-ink-muted">Dividends and splits: data unavailable.</p>
      ) : (
        <>
          <p className="text-[11px] max-md:text-xs leading-relaxed text-ink-3">
            {sourceLabels.join(' and ') || 'Dividend and split history'}
            {readAt ? `, read ${stored ? readDay(readAt) : clockTime(readAt)}` : ''}. Amounts are per share, in today&apos;s shares.
          </p>
          {Object.values(loaded).some((entry) => entry?.splitsKnown === false) && (
            <p className="text-[11px] max-md:text-xs leading-relaxed text-ink-muted">Splits could not be read this time, so a recent split may not be shown.</p>
          )}
          <p className="text-[11px] max-md:text-xs leading-relaxed text-ink-muted">
            {Object.values(loaded).some((entry) => entry?.dividends.some((d) => d.exDate > today))
              ? 'This source does not list every upcoming dividend date. Those it has are marked Upcoming.'
              : 'Upcoming dividend dates are not available from this source. A dividend appears here from its ex-date.'}
          </p>
          {notes.map((note) => (
            <p key={note} className="rounded-cell border border-accent-border bg-accent-tint px-2 py-1.5 text-xs leading-relaxed text-accent">
              {note}
            </p>
          ))}
          <ul className="divide-y divide-line">
            {symbols.map((symbol) => {
              const known = loaded[symbol];
              const exchangeToday = symbol.endsWith('.AX') ? localDayIso(now, 'Australia/Sydney') : today;
              const upcoming = known?.dividends.filter((d) => d.exDate > exchangeToday) ?? [];
              const recent = known?.dividends.filter((d) => d.exDate <= exchangeToday && d.exDate >= yearAgo).reverse() ?? [];
              const splits = known?.splits.filter((split) => split.date >= yearAgo) ?? [];
              return (
                <li key={symbol} className="py-1.5 text-xs leading-relaxed text-ink-muted">
                  <span className="font-semibold text-ink">{symbol}</span>{' '}
                  {!known ? (
                    'data unavailable.'
                  ) : (
                    <>
                      {upcoming.map((d) => (
                        <span key={d.exDate} className="block text-ink">
                          Upcoming: ex-date {date(d.exDate)}, {money(d, known.currency)}
                        </span>
                      ))}
                      <span className="block">
                        {recent.length
                          ? `Last 12 months: ${recent.map((d) => `${money(d, known.currency)} (ex ${date(d.exDate)})`).join(' · ')}`
                          : 'No dividend listed in the last 12 months.'}
                      </span>
                      {splits.map((split) => (
                        <span key={split.date} className="block">
                          Split {split.label} on {date(split.date)}
                        </span>
                      ))}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

'use client';

/**
 * Dividends and splits for the resolved holdings shown by Portfolio. Only ticker symbols are
 * requested from Yahoo; split explanations come from the same holdings as the displayed values.
 */
import { useEffect, useState } from 'react';
import { CircleDollarSign } from 'lucide-react';
import { OpeningRow } from '@/components/ScreenKitForms';
import { clockTime, formatSharePrice, formatShares } from '@/lib/format';
import { localDayIso } from '@/lib/local-day';
import type { Dividend } from '@/lib/market/corporate-actions';
import { EX_DATE_ZONE, yearOfDividends, yearPaid } from '@/lib/portfolio-figures';
import { holdingsKey, requestHoldingActions, type ActionsBySymbol } from '@/lib/request-holding-actions';
import { panelClass } from '@/lib/ui';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';

const date = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const money = (dividend: Dividend, currency: string | null) =>
  `${currency ? `${currency} ` : ''}${dividend.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

/** The day a stored read was made, in the reader's own time, e.g. "11 Dec 2026". */
const readDay = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Australia/Sydney' });

/** Where these dividends came from and when they were read: "Yahoo Finance price history, read 9:05 am". Empty when none were. */
export function dividendSource(actions: ActionsBySymbol): string {
  const read = Object.values(actions).flatMap((entry) => (entry ? [entry] : []));
  const readAt = read.map((entry) => entry.readAt).sort()[0];
  if (!readAt) return '';
  const names = [...new Set(read.map((entry) => entry.provider ?? (entry.source === 'stored' ? 'Dividends stored from Yahoo Finance price history' : 'Yahoo Finance price history')))];
  return `${names.join(' and ')}, read ${read.some((entry) => entry.source === 'stored') ? readDay(readAt) : clockTime(readAt)}`;
}

/** The dividends and splits read for these holdings: null when the read failed. */
export function useHoldingActions(held: ReadonlyArray<{ symbol: string }>, account: boolean): ActionsBySymbol | null | 'loading' {
  const [actions, setActions] = useState<ActionsBySymbol | null | 'loading'>('loading');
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
  return actions;
}

/**
 * What a holding's last 12 months of dividends come to on the shares held now: "$0.80 a year". Words, never
 * a figure, when the read failed, the share count is in doubt or the currency is not one Lyra can name.
 */
export function yearlyDividendWords(holding: Pick<PortfolioHolding, 'symbol' | 'quantity' | 'splitCheck' | 'splitUnclear'>, actions: ActionsBySymbol | null | 'loading', now: Date = new Date()): { text: string; counted: boolean } {
  const said = (text: string) => ({ text, counted: false });
  if (actions === 'loading') return said('Reading dividends');
  const year = yearPaid(holding, actions, now);
  if (!year) return said('Data unavailable');
  if (!year.times) return said('None in the last 12 months');
  if (year.amount === null) return said(`${year.times} in the last 12 months`);
  return { text: `${formatSharePrice(year.amount, year.currency)} a year`, counted: true };
}

/** One holding's Dividends row, opening in place to each payment. */
export function HoldingDividends({ holding, account, sample = false }: { holding: PortfolioHolding; account: boolean; sample?: boolean }) {
  const actions = useHoldingActions([holding], account);
  const words = yearlyDividendWords(holding, actions);
  const source = actions && actions !== 'loading' ? dividendSource(actions) : '';
  return (
    <OpeningRow name="Dividends" second={source ? `${words.text} · ${source}` : words.text} secondWraps icon={CircleDollarSign} group="discover" chevron="right">
      {words.counted && <p className="mb-2 text-ink-3">The last 12 months of dividends, on {sample ? `the ${formatShares(holding.quantity)} sample shares` : `the ${formatShares(holding.quantity)} shares you hold now`}, before tax.</p>}
      <DividendsPanel data={{ mode: account ? 'supabase' : 'solo', portfolio: [holding] }} />
    </OpeningRow>
  );
}

export function DividendsPanel({ data }: { data: Pick<DashboardData, 'mode' | 'portfolio'> }) {
  const held = data.portfolio;
  const actions = useHoldingActions(held, data.mode === 'supabase');

  if (!held.length) return null;

  const now = new Date();
  const today = localDayIso(now, EX_DATE_ZONE);
  const loaded = actions !== null && actions !== 'loading' ? actions : null;
  const symbols = [...new Set(held.map((h) => h.symbol))].sort();
  const notes = held.flatMap((holding) => holding.splitNote ? [holding.splitNote] : []);

  return (
    <section className={`${panelClass} space-y-2 p-3`} aria-labelledby="dividends-title">
      <h2 id="dividends-title" className="text-sm font-semibold text-ink">
        Dividends and splits
      </h2>
      {notes.map((note) => (
        <p key={note} className="rounded-cell border border-accent-border bg-accent-tint px-2 py-1.5 text-xs leading-relaxed text-accent">
          {note}
        </p>
      ))}
      {actions === 'loading' ? (
        <p className="text-xs text-ink-3">Reading dividend and split history…</p>
      ) : !loaded ? (
        <p className="text-xs text-ink-muted">Dividends and splits: data unavailable.</p>
      ) : (
        <>
          <p className="text-xs leading-relaxed text-ink-3">
            {dividendSource(loaded) || 'Dividend and split history'}. Amounts are per share, in today&apos;s shares, before tax.
          </p>
          {Object.values(loaded).some((entry) => entry?.splitsKnown === false) && (
            <p className="text-xs leading-relaxed text-ink-muted">Splits could not be read this time, so a recent split may not be shown.</p>
          )}
          <p className="text-xs leading-relaxed text-ink-muted">
            {Object.values(loaded).some((entry) => entry?.dividends.some((d) => d.exDate > today))
              ? 'This source does not list every upcoming dividend date. Those it has are marked Upcoming.'
              : 'Upcoming dividend dates are not available from this source. A dividend appears here from its ex-date.'}
          </p>
          <ul className="divide-y divide-line">
            {symbols.map((symbol) => {
              const known = loaded[symbol];
              const { upcoming, recent, splits } = yearOfDividends(known, symbol, now);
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

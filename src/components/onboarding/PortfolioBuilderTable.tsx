'use client';

import { NO_SHARE_COUNT } from '@/lib/onboarding-save';
import { PortfolioHolding } from '@/lib/onboarding';
import { TickerLogo } from '@/components/TickerLogo';
import { TickerLookupInput, priceAsOfLabel, type TickerLookup } from '@/components/onboarding/TickerLookupInput';
import { priceSources } from '@/lib/price-as-of';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { X } from 'lucide-react';
import Link from 'next/link';

interface PortfolioBuilderTableProps {
  portfolio: PortfolioHolding[];
  onChange: (portfolio: PortfolioHolding[]) => void;
  onNext: () => void;
  /** When composed into a combined step, hide the local Continue button. */
  hideContinue?: boolean;
  /**
   * The tickers the account already holds. Setup only adds to a book, so a held ticker is not saved
   * from here: its row says so and asks for no figures.
   */
  held?: Set<string> | null;
  /** Show the device's existing holdings separately from the rows this question saves. */
  showSavedHoldings?: boolean;
}

function formatPrice(price?: number, currency?: string): string {
  if (price == null) return '';
  const sym = currency === 'AUD' ? 'A$' : currency === 'USD' ? 'US$' : '';
  return `${sym}${price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function PortfolioBuilderTable({ portfolio, onChange, onNext, hideContinue, held, showSavedHoldings }: PortfolioBuilderTableProps) {
  const priced = portfolio.filter((h) => h.lastPrice != null);
  const savedSymbols = showSavedHoldings && held ? Array.from(held) : [];
  const isHeld = (symbol: string) => Boolean(held?.has(symbol.toUpperCase().trim()));
  const add = (r: TickerLookup) => {
    onChange([
      ...portfolio,
      { symbol: r.symbol, name: r.name ?? undefined, lastPrice: r.price ?? undefined, currency: r.currency ?? undefined, priceAsOf: r.asOf ?? undefined, priceSource: r.source },
    ]);
  };
  const update = (idx: number, patch: Partial<PortfolioHolding>) =>
    onChange(portfolio.map((h, i) => (i === idx ? { ...h, ...patch } : h)));
  const remove = (idx: number) => onChange(portfolio.filter((_, i) => i !== idx));

  const num = (v: string): number | undefined => {
    if (v.trim() === '') return undefined;
    const n = parseFloat(v);
    return Number.isNaN(n) ? undefined : n;
  };

  return (
    <div data-setup-form className="space-y-3">
      <p className="text-xs leading-snug text-ink-2">
        Add what you own - type any ticker (US or ASX) and we&apos;ll pull it live. Quantity and average price are
        required for portfolio value{isSupabaseConfigured() ? ' and performance alerts' : ' and profit or loss'}.
      </p>

      {savedSymbols.length > 0 && (
        <section className="rounded-cell border border-line-strong bg-panel px-2.5 py-2" aria-label="Saved holdings">
          <p className="text-xs font-semibold text-ink">Already in your portfolio</p>
          <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink">
            {savedSymbols.map((symbol) => <li key={symbol}>{symbol}</li>)}
          </ul>
          <Link href="/portfolio" className="inline-flex min-h-11 items-center text-sm text-accent underline underline-offset-2">
            Edit saved holdings in Portfolio
          </Link>
        </section>
      )}

      <TickerLookupInput onAdd={add} existing={portfolio.map((h) => h.symbol)} ctaLabel="Add" />

      {portfolio.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-3">Holdings ({portfolio.length})</p>
          <div className="grid gap-1.5">
            {portfolio.map((h, idx) => {
              const cost = h.quantity != null && h.averageBuyPrice != null && h.averageBuyPrice > 0 ? h.quantity * h.averageBuyPrice : null;
              const marketValue = h.quantity != null && h.lastPrice != null ? h.quantity * h.lastPrice : null;
              const pnl = cost != null && marketValue != null ? marketValue - cost : null;
              const pnlPct = pnl != null && cost ? (pnl / cost) * 100 : null;
              return (
              <div key={idx} className="rounded-cell border border-line-strong bg-panel px-2.5 py-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <TickerLogo symbol={h.symbol} size={18} />
                    <p className="truncate font-mono text-[13px] font-semibold text-ink">
                      {h.symbol}
                      {h.name && <span className="ml-1.5 font-sans text-xs font-normal text-ink-3">{h.name}</span>}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {h.lastPrice != null && (
                      <span data-price className="font-mono text-[12px] tabular-nums text-ink-2">
                        {formatPrice(h.lastPrice, h.currency)}
                        {h.priceAsOf && <span className="ml-1 font-sans text-xs text-ink-3">{priceAsOfLabel(h.priceAsOf, h.symbol)}</span>}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => remove(idx)}
                      aria-label={`Remove ${h.symbol}`}
                      className="-m-2 grid h-11 w-11 place-items-center text-ink-3 transition hover:text-negative md:h-7 md:w-7 md:[@media(pointer:coarse)]:h-11 md:[@media(pointer:coarse)]:w-11"
                    >
                      <X size={15} />
                    </button>
                  </div>
                </div>
                {isHeld(h.symbol) && (
                  <p className="mt-1.5 text-xs leading-snug text-ink-2">You already hold {h.symbol}. Change it in Portfolio.</p>
                )}
                <div className={isHeld(h.symbol) ? 'hidden' : 'mt-1.5 flex gap-2'}>
                  <input
                    inputMode="decimal"
                    placeholder="Qty"
                    aria-label={`Shares of ${h.symbol}`}
                    aria-describedby={h.quantity != null && h.quantity > 0 ? undefined : `no-count-${idx}`}
                    value={h.quantity ?? ''}
                    onChange={(e) => update(idx, { quantity: num(e.target.value) })}
                    className="h-11 md:h-7 md:[@media(pointer:coarse)]:h-11 w-full rounded-cell border border-line-strong bg-well px-2 font-mono text-[12px] tabular-nums text-ink-title placeholder:text-ink-dim outline-none focus:border-accent/50"
                  />
                  <input
                    inputMode="decimal"
                    placeholder="Avg buy price"
                    aria-label={`Average buy price of ${h.symbol}`}
                    value={h.averageBuyPrice ?? ''}
                    onChange={(e) => update(idx, { averageBuyPrice: num(e.target.value) })}
                    className="h-11 md:h-7 md:[@media(pointer:coarse)]:h-11 w-full rounded-cell border border-line-strong bg-well px-2 font-mono text-[12px] tabular-nums text-ink-title placeholder:text-ink-dim outline-none focus:border-accent/50"
                  />
                </div>
                {!isHeld(h.symbol) && !(h.quantity != null && h.quantity > 0) && (
                  <p id={`no-count-${idx}`} className="mt-1.5 text-xs leading-snug text-ink-2">
                    {NO_SHARE_COUNT}
                  </p>
                )}
                {!isHeld(h.symbol) && (cost != null || marketValue != null) && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-line pt-1.5 font-mono text-xs tabular-nums">
                    {cost != null && (
                      <span className="text-ink-3">Cost <span className="font-semibold text-ink-title">{formatPrice(cost, h.currency)}</span></span>
                    )}
                    {marketValue != null && (
                      <span className="text-ink-3">Value <span className="font-semibold text-ink-title">{formatPrice(marketValue, h.currency)}</span></span>
                    )}
                    {cost == null && marketValue != null && <span className="text-ink-3">No cost saved</span>}
                    {pnl != null && (
                      <span className={pnl >= 0 ? 'text-positive' : 'text-negative'}>
                        {pnl >= 0 ? '+' : '-'}{formatPrice(Math.abs(pnl), h.currency)}
                        {pnlPct != null && ` (${pnl >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%)`}
                      </span>
                    )}
                  </div>
                )}
              </div>
              );
            })}
          </div>
          {priced.length > 0 && <p className="text-xs text-ink-3">Prices: {priceSources(priced)}</p>}
        </div>
      ) : savedSymbols.length === 0 ? (
        <p className="text-xs text-ink-dim">No holdings yet - add what you own, or skip and add them later.</p>
      ) : null}

      {!hideContinue && (
        <button
          data-setup-primary
          onClick={onNext}
          disabled={!portfolio.every(h => isHeld(h.symbol) || (h.quantity != null && h.quantity > 0 && h.averageBuyPrice != null && h.averageBuyPrice > 0))}
          className="min-h-[44px] w-full rounded-cell bg-[image:var(--lyra-cta-gradient)] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_-10px_rgba(67,209,139,0.55)] transition hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Continue
        </button>
      )}
    </div>
  );
}

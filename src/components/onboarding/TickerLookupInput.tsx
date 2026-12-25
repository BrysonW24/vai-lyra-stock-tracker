'use client';

import { localDayIso } from '@/lib/local-day';
import { listingOf } from '@/lib/price-as-of';
import { requestTickerLookup } from '@/lib/request-quote';
import { useEffect, useState } from 'react';
import { Search, Loader2, X } from 'lucide-react';
import { SuggestionNote } from '@/components/SuggestionNote';
import { useUniverseSearch } from '@/lib/use-universe-search';
import { ambiguousListings } from '@/lib/universe';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { TickerLogo } from '@/components/TickerLogo';

export interface TickerLookup {
  valid: boolean;
  symbol: string;
  name?: string | null;
  price?: number | null;
  currency?: string | null;
  exchange?: string | null;
  changePercent?: number | null;
  /** When the market set that price (ISO time); the lookup sends it. */
  asOf?: string | null;
  /** The exchange's own trading day (YYYY-MM-DD), for a close that comes with no time. */
  sessionDate?: string;
  /** Who set that price, as the lookup names it. */
  source?: string;
  error?: string;
}

const DAY_MONTH = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * "as of 9 Dec" for a looked-up price, so a price is never shown without its date. The day is its exchange's own:
 * a New York close is already the next day in Sydney. Empty when unknown.
 */
export function priceAsOfLabel(asOf: string | null | undefined, symbol: string): string {
  if (!asOf || Number.isNaN(Date.parse(asOf))) return '';
  return `as of ${DAY_MONTH.format(new Date(`${localDayIso(new Date(asOf), listingOf(symbol).zone)}T12:00:00Z`))}`;
}

/** What a looked-up price leaves on the row it is added to: the price, its currency, its day and who it came from. */
export const pricedFrom = (r: TickerLookup) => ({
  lastPrice: r.price ?? undefined,
  currency: r.currency ?? undefined,
  priceAsOf: r.asOf ?? undefined,
  priceSessionDate: r.sessionDate,
  priceSource: r.source,
});

/** The day under a row's price. A close with no time has its trading day, which is said as written and never moved to another zone. */
export function rowPriceDay(row: { symbol: string; priceAsOf?: string; priceSessionDate?: string }): string {
  if (row.priceAsOf || !/^\d{4}-\d{2}-\d{2}$/.test(row.priceSessionDate ?? '')) return priceAsOfLabel(row.priceAsOf, row.symbol);
  return `as of ${DAY_MONTH.format(new Date(`${row.priceSessionDate}T12:00:00Z`))}`;
}

interface TickerLookupInputProps {
  /** Called with the validated, live-fetched ticker when the user adds one. */
  onAdd: (result: TickerLookup) => void;
  /** Symbols already added, to block duplicates. */
  existing?: string[];
  placeholder?: string;
  /** Button label - e.g. "Add" / "Add holding". */
  ctaLabel?: string;
}

/**
 * Ticker entry with type-ahead: as the user types we suggest matches from a built-in
 * list (one tap to add); not every name on it is scanned. Anything not in that list still works - they
 * type the exact symbol and /api/ticker-lookup fetches it live (US or ASX). The
 * real company name + price are confirmed before it is added.
 */
export function TickerLookupInput({
  onAdd,
  existing = [],
  placeholder = 'Search or type a ticker - NVDA, CBA, BHP.AX...',
  ctaLabel = 'Add',
}: TickerLookupInputProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  // The dot comes from the current active scan switch, not the most recent stored signal. A disabled
  // name may still have a score in history. Solo and an unreadable scan switch show no dot.
  const account = isSupabaseConfigured();
  const [scanned, setScanned] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!account) return;
    let live = true;
    fetch('/api/names-scored?active=1')
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { activeSymbols?: string[] | null } | null) => live && body?.activeSymbols && setScanned(new Set(body.activeSymbols)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [account]);

  const query = input.trim();
  const suggestions = useUniverseSearch(query);
  const showSuggestions = focused && query.length > 0 && suggestions.length > 0;
  const showFetchHint = focused && query.length >= 1 && suggestions.length === 0;

  // Reset the keyboard highlight whenever the query changes.
  useEffect(() => {
    setActiveIdx(-1);
  }, [query]);

  const submit = async (symbolOverride?: string) => {
    const sym = (symbolOverride ?? input).toUpperCase().trim();
    if (!sym || loading) return;
    if (!symbolOverride) {
      // "bhp" is both the New York line (US dollars) and BHP.AX (Australian dollars): never pick one silently.
      const both = ambiguousListings(sym, suggestions);
      if (both.length) {
        setError(`${sym} is listed in more than one place: pick ${both.map((t) => `${t.symbol} (${t.exchange ?? 'exchange not stated'}, ${t.currency ?? 'currency not stated'})`).join(' or ')}.`);
        setFocused(true);
        return;
      }
    }
    setError(null);
    setLoading(true);
    setFocused(false);
    try {
      const res = await requestTickerLookup(sym, account);
      const data = (await res.json()) as TickerLookup;
      if (!data.valid) {
        setError(data.error ?? `Couldn't find ${sym}.`);
        return;
      }
      if (existing.includes(data.symbol)) {
        setError(`${data.symbol} is already added.`);
        setInput('');
        return;
      }
      onAdd(data);
      setInput('');
    } catch {
      setError('Lookup failed - check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-dim" />
          <input
            aria-label="Ticker or company name"
            value={input}
            onChange={(e) => {
              setInput(e.target.value.toUpperCase());
              if (error) setError(null);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => window.setTimeout(() => setFocused(false), 150)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && showSuggestions) {
                e.preventDefault();
                setActiveIdx((i) => Math.min(i + 1, suggestions.length - 1));
              } else if (e.key === 'ArrowUp' && showSuggestions) {
                e.preventDefault();
                setActiveIdx((i) => Math.max(i - 1, -1));
              } else if (e.key === 'Enter') {
                // Enter picks the highlighted suggestion if one is active, else submits the typed text.
                if (showSuggestions && activeIdx >= 0) {
                  e.preventDefault();
                  submit(suggestions[activeIdx].symbol);
                } else {
                  submit();
                }
              } else if (e.key === 'Escape') {
                setFocused(false);
                setActiveIdx(-1);
              }
            }}
            placeholder={placeholder}
            className="h-11 w-full rounded-cell border border-line-strong bg-panel pl-8 pr-3 font-mono text-[13px] text-ink-title placeholder:text-ink-dim outline-none focus:border-accent/50"
          />

          {/* Type-ahead suggestions */}
          {showSuggestions && (
            <div className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-cell border border-line-strong bg-panel-deep shadow-2xl ring-1 ring-black/40">
              {suggestions.map((s, i) => (
                <button
                  key={s.symbol}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    submit(s.symbol);
                  }}
                  onMouseEnter={() => setActiveIdx(i)}
                  className={`flex min-h-11 w-full items-center gap-2.5 px-2.5 py-1.5 text-left transition ${i === activeIdx ? 'bg-blue-tint' : ''}`}
                >
                  <TickerLogo symbol={s.symbol} companyName={s.name} size={20} />
                  <span className="font-mono text-[13px] font-semibold text-ink">{s.symbol}</span>
                  <span className="truncate text-xs text-ink-3">{s.name}</span>
                  {(s.exchange || s.currency) && <span className="shrink-0 font-mono text-xs text-ink-3" data-testid="listing">{[s.exchange, s.currency].filter(Boolean).join(' · ')}</span>}
                  <SuggestionNote stock={s} />
                  {scanned?.has(s.symbol) && <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-positive" title="Enabled in the scan schedule at last check" />}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => submit()}
          disabled={loading || !input.trim()}
          className="inline-flex min-h-11 min-w-[60px] items-center justify-center gap-1.5 rounded-cell bg-blue px-3 text-xs font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? <Loader2 size={13} className="animate-spin" /> : ctaLabel}
        </button>
      </div>

      {error ? (
        <p role="status" className="flex items-center gap-1 text-xs text-negative">
          <X size={12} className="shrink-0" /> {error}
        </p>
      ) : showFetchHint ? (
        <p data-lookup-hint className="text-xs text-ink-2">Press Add to look up {query}.</p>
      ) : null}
    </div>
  );
}

'use client';

import { SCORE_BANDS_SENTENCE, WATCH_SCORE } from '@/lib/score-bands';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { accountSave } from '@/lib/account-save';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { Search } from 'lucide-react';
import { outsideScan, SOLO_NOT_SCORED_SHORT } from '@/lib/solo-not-scored';
import { SuggestionNote } from '@/components/SuggestionNote';
import { useUniverseSearch } from '@/lib/use-universe-search';
import { addLocalWatchItem, loadLocalWatchlist, WATCHLIST_EDIT_EVENT, type LocalWatchItem } from '@/lib/local-watchlist';
import { TickerLogo } from '@/components/TickerLogo';
import { requestTickerLookup } from '@/lib/request-quote';
import { formatCurrency } from '@/lib/format';
import { currencyForSymbol } from '@/lib/symbols';

export function AddWatchRuleForm() {
  const router = useRouter();
  const [formData, setFormData] = useState({
    symbol: '',
    targetPrice: '',
    // 60 = a genuine strong setup. A bare rule fires on the score, not on every scan; the
    // user can raise it or add a target price below. (0 used to mean "trigger always".)
    targetSignalScore: '60',
    rsiMin: '0',
    rsiMax: '100',
    requireMacdHistogramRising: false,
    requireVolumeRatio: '0.0',
    notes: '',
  });
  const [status, setStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error'; message?: string }>({
    type: 'idle',
  });
  const [focused, setFocused] = useState(false);
  const [more, setMore] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  // A level that would be thrown away is refused in words beside its box, never saved as no level.
  const [errors, setErrors] = useState<{ symbol?: string; targetPrice?: string; targetSignalScore?: string }>({});

  useEffect(() => {
    const edit = (event: Event) => {
      const item = (event as CustomEvent<LocalWatchItem>).detail;
      if (!item?.symbol) return;
      setFormData((current) => ({ ...current, symbol: item.symbol, targetPrice: item.targetBuyPrice?.toString() ?? '', targetSignalScore: item.targetSignalScore?.toString() ?? '60', notes: item.notes ?? '' }));
      setErrors({});
      setStatus({ type: 'idle' });
      window.requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#watch-rule input[name="targetPrice"]')?.focus());
    };
    window.addEventListener(WATCHLIST_EDIT_EVENT, edit);
    return () => window.removeEventListener(WATCHLIST_EDIT_EVENT, edit);
  }, []);

  const query = formData.symbol.trim().toUpperCase();
  const suggestions = useUniverseSearch(query);
  // The price the app already reads for this name, shown beside the level field (V4-108).
  const [quote, setQuote] = useState<{ symbol: string; price: number | null; currency: string | null; readAt: Date } | null>(null);
  const shapeOk = /^[A-Z0-9][A-Z0-9.\-]{0,9}$/.test(query);
  useEffect(() => {
    if (!shapeOk) return;
    let live = true;
    const timer = window.setTimeout(async () => {
      let price: number | null = null;
      let currency: string | null = null;
      try {
        const body = (await (await requestTickerLookup(query, isSupabaseConfigured())).json()) as { valid?: boolean; price?: number | null; currency?: string | null };
        if (body.valid && typeof body.price === 'number') {
          price = body.price;
          currency = body.currency ?? null;
        }
      } catch {
        /* no price: said in words below */
      }
      if (live) setQuote({ symbol: query, price, currency, readAt: new Date() });
    }, 450);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [query, shapeOk]);
  const priceNote = (() => {
    if (!shapeOk || !quote || quote.symbol !== query) return null;
    const when = quote.readAt.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Sydney' });
    if (quote.price === null) return `No price available for ${query} right now.`;
    const level = Number(formData.targetPrice);
    const now = `${query} is ${formatCurrency(quote.price, quote.currency ?? 'USD')} now (read ${when} Sydney time)`;
    const price = Number.isFinite(level) && level > 0 && quote.price <= level ? `${now}, already under ${level}.` : `${now}.`;
    return !isSupabaseConfigured() && outsideScan(query) ? `${price} ${SOLO_NOT_SCORED_SHORT}` : price;
  })();
  const showSuggestions = focused && query.length > 0 && suggestions.length > 0;

  function pickSuggestion(sym: string) {
    const upper = sym.toUpperCase();
    setFormData((prev) => ({ ...prev, symbol: upper }));
    setFocused(false);
    setActiveIdx(-1);
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next: typeof errors = {};
    // A ticker is letters, digits, dots and dashes, up to 10 (BRK.B, BHP.AX): anything else is a typo, not a name to watch.
    if (!/^[A-Z0-9][A-Z0-9.\-]{0,9}$/.test(formData.symbol.trim().toUpperCase())) next.symbol = 'Type a ticker such as AMD or BHP.AX: letters and numbers only, up to 10 characters.';
    const price = formData.targetPrice.trim();
    if (price !== '' && !(Number.isFinite(Number(price)) && Number(price) > 0)) next.targetPrice = 'The alert price must be above 0. Leave it empty for no price level.';
    const score = formData.targetSignalScore.trim();
    if (score !== '' && !(Number.isFinite(Number(score)) && Number(score) >= 1 && Number(score) <= 100)) next.targetSignalScore = 'Score must be from 1 to 100. Leave it empty to use ' + WATCH_SCORE + '.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    const replaced = !isSupabaseConfigured() && loadLocalWatchlist().some((w) => w.symbol === formData.symbol.trim().toUpperCase());
    setStatus({ type: 'loading' });

    try {
      const response = await accountSave('/api/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      const result = (await response.json()) as {
        ok: boolean;
        demo?: boolean;
        error?: string;
      };

      // Solo/demo deployments (no Supabase) answer {ok:false, demo:true}. That is not an
      // error - it means "no server to save to", so the item goes to the browser's local
      // watchlist instead of being silently dropped (the onboarding flow already did this;
      // this form was the surface that forgot - items entered here evaporated).
      if (!result.ok && result.demo) {
        // The local store checks syntax only. Confirm the listing at submit time so a
        // made-up name cannot receive a green saved message (or survive a reload).
        // A valid listing outside Lyra's scan remains watchable without a score.
        let lookup: { valid?: boolean; error?: string };
        try {
          const response = await requestTickerLookup(formData.symbol, false);
          if (!response.ok) throw new Error('lookup unavailable');
          lookup = (await response.json()) as typeof lookup;
        } catch {
          setStatus({ type: 'error', message: 'Could not check this ticker right now. Try again before saving.' });
          return;
        }
        if (!lookup.valid) {
          setErrors((current) => ({ ...current, symbol: lookup.error || 'No market listing found for this ticker.' }));
          setStatus({ type: 'error', message: 'This ticker was not saved.' });
          return;
        }
        const saved = addLocalWatchItem({
          symbol: formData.symbol,
          targetBuyPrice: Number(formData.targetPrice) || undefined,
          // Persist the user's threshold - dropping it made the trigger board narrate a
          // "your 70 target" the user never set (2026-08-11 audit finding).
          targetSignalScore: Number(formData.targetSignalScore) || undefined,
          notes: formData.notes || undefined,
        });
        if (!saved) {
          setStatus({
            type: 'error',
            message: 'Could not save on this device. Check browser storage permissions and try again.',
          });
          return;
        }
        setStatus({
          type: 'success',
          message: `${replaced ? `Replaced your earlier rule for ${formData.symbol.trim().toUpperCase()} - saved on this device` : `Watching ${formData.symbol} - saved on this device`}${outsideScan(formData.symbol) ? `. ${SOLO_NOT_SCORED_SHORT}` : ''}`,
        });
      } else if (!result.ok) {
        setStatus({
          type: 'error',
          message: result.error || 'Failed to add watch rule',
        });
        return;
      } else {
        setStatus({
          type: 'success',
          message: `Watching ${formData.symbol}`,
        });
      }

      // Reset form (back to the same stated default the form opens with)
      setFormData({
        symbol: '',
        targetPrice: '',
        targetSignalScore: '60',
        rsiMin: '0',
        rsiMax: '100',
        requireMacdHistogramRising: false,
        requireVolumeRatio: '0.0',
        notes: '',
      });

      // Refresh data
      router.refresh();

      // Clear success message after 2 seconds
      setTimeout(() => {
        setStatus({ type: 'idle' });
      }, 2000);
    } catch (err) {
      setStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-2">
      <label className="grid gap-1 relative">
        <span className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Ticker</span>
        <div className="relative">
          <input
            className="h-9 w-full rounded-cell border border-line-strong bg-panel pl-8 pr-2 font-mono text-sm text-ink-title outline-none focus:border-blue-focus/50 focus:ring-1 focus:ring-blue-focus/30 transition-all"
            placeholder="Start typing - e.g. AMD"
            name="symbol"
            autoComplete="off"
            value={formData.symbol}
            onChange={(e) => {
              setFormData((prev) => ({ ...prev, symbol: e.target.value.toUpperCase() }));
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => window.setTimeout(() => setFocused(false), 150)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && showSuggestions) { e.preventDefault(); setActiveIdx(i => Math.min(i + 1, suggestions.length - 1)); }
              else if (e.key === 'ArrowUp' && showSuggestions) { e.preventDefault(); setActiveIdx(i => Math.max(i - 1, -1)); }
              else if (e.key === 'Enter' && showSuggestions && activeIdx >= 0) { e.preventDefault(); pickSuggestion(suggestions[activeIdx].symbol); }
              else if (e.key === 'Escape') setFocused(false);
            }}
            aria-invalid={Boolean(errors.symbol)}
            required
          />
          <div className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2">
            <Search size={12} className="text-ink-dim" />
          </div>
        </div>

        {/* Suggestion list */}
        {showSuggestions && (
          <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-panel border border-line-strong bg-well shadow-[0_10px_30px_rgba(0,0,0,0.8)]">
            {suggestions.slice(0, 5).map((s, i) => (
              <button
                key={s.symbol}
                type="button"
                onMouseDown={(e) => { e.preventDefault(); pickSuggestion(s.symbol); }}
                onMouseEnter={() => setActiveIdx(i)}
                className={`flex w-full items-center gap-2 px-2.5 py-1.5 text-left transition-colors ${i === activeIdx ? 'bg-blue-tint' : 'hover:bg-panel'}`}
              >
                <TickerLogo symbol={s.symbol} companyName={s.name} size={20} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[12px] font-bold text-ink">{s.symbol}</span>
                    <span className="truncate text-[9px] text-ink-dim">{s.name}</span>
                    <SuggestionNote stock={s} />
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </label>
      {errors.symbol && <p role="alert" className="text-[11px] leading-snug text-negative">{errors.symbol}</p>}
      
      {/* Trigger thresholds - what turns this rule from 'watching' into 'triggered'. Both
          optional: leave them and the rule fires when the score reaches 60 (worth watching; strong starts at 75). */}
      <div className="grid grid-cols-2 gap-2 [&>label]:min-w-0 [&_input]:w-full [&_input]:min-w-0">
        <label className="grid gap-1">
          <span className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Alert me if the price falls to ({currencyForSymbol(query, quote?.symbol === query ? quote.currency : null)})</span>
          <input
            className="w-full min-w-0 h-9 rounded-cell border border-line-strong bg-panel px-2.5 font-mono text-sm text-ink-title outline-none focus:border-blue-focus/50 focus:ring-1 focus:ring-blue-focus/30 transition-all"
            placeholder="optional"
            name="targetPrice"
            inputMode="decimal"
            aria-invalid={Boolean(errors.targetPrice)}
            value={formData.targetPrice}
            onChange={handleChange}
          />
          {priceNote && <span data-price-note className="text-[11px] leading-snug text-ink-2">{priceNote}</span>}
          {errors.targetPrice && <span role="alert" className="text-[11px] leading-snug text-negative">{errors.targetPrice}</span>}
        </label>
        <label className="grid gap-1">
          <span className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Alert me when the setup score reaches</span>
          <input
            className="w-full min-w-0 h-9 rounded-cell border border-line-strong bg-panel px-2.5 font-mono text-sm text-ink-title outline-none focus:border-blue-focus/50 focus:ring-1 focus:ring-blue-focus/30 transition-all"
            placeholder="60"
            name="targetSignalScore"
            inputMode="numeric"
            aria-invalid={Boolean(errors.targetSignalScore)}
            value={formData.targetSignalScore}
            onChange={handleChange}
          />
          {errors.targetSignalScore && <span role="alert" className="text-[11px] leading-snug text-negative">{errors.targetSignalScore}</span>}
        </label>
      </div>
      <p className="text-[10px] leading-relaxed text-ink-dim">
        {isSupabaseConfigured()
          ? `Triggers when the signal score reaches your threshold${formData.targetPrice ? ' and price is at/under your buy level' : ''}. Leave as-is to fire at ${WATCH_SCORE}. ${SCORE_BANDS_SENTENCE}`
          : `Your threshold is saved with the name. Left as-is it is ${WATCH_SCORE}. ${SCORE_BANDS_SENTENCE} This build sends no alerts.`}
      </p>

      <button
        type="button"
        onClick={() => setMore((v) => !v)}
        aria-expanded={more}
        className="min-h-[44px] text-left text-sm text-blue-info sm:hidden"
      >
        {more ? 'Hide' : 'Add'} a note (optional)
      </button>
      <div className={more ? 'grid gap-2' : 'hidden gap-2 sm:grid'}>
      <label className="grid gap-1">
        <span className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Note</span>
        <input
          className="h-9 rounded-cell border border-line-strong bg-panel px-2.5 font-mono text-sm text-ink-title outline-none focus:border-blue-focus/50 focus:ring-1 focus:ring-blue-focus/30 transition-all"
          placeholder="Review add zone"
          name="notes"
          value={formData.notes}
          onChange={handleChange}
        />
      </label>
      </div>

      <button
        className="mt-1 rounded-cell border border-accent-border bg-accent-tint px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-accent transition hover:brightness-110 disabled:opacity-50"
        type="submit"
        disabled={status.type === 'loading'}
      >
        {status.type === 'loading' ? 'Adding...' : 'Add watch rule'}
      </button>
      {status.message && (
        <p
          className={`mt-1 text-xs ${
            status.type === 'success' ? 'text-positive' : status.type === 'error' ? 'text-negative' : 'text-ink-3'
          }`}
        >
          {status.message}
        </p>
      )}
    </form>
  );
}

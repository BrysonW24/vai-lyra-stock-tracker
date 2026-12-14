'use client';

import { WATCH_SCORE } from '@/lib/score-bands';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { accountSave } from '@/lib/account-save';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { Action } from '@/components/ScreenKit';
import { Search } from 'lucide-react';
import { outsideScan, SOLO_NOT_SCORED_SHORT } from '@/lib/solo-not-scored';
import { SuggestionNote } from '@/components/SuggestionNote';
import { useUniverseSearch } from '@/lib/use-universe-search';
import { addLocalWatchItem, loadLocalWatchlist, WATCHLIST_EDIT_EVENT, type LocalWatchItem } from '@/lib/local-watchlist';
import { TickerLogo } from '@/components/TickerLogo';
import { requestTickerLookup } from '@/lib/request-quote';
import { formatCurrency } from '@/lib/format';
import { currencyForSymbol } from '@/lib/symbols';
import { WATCH_FORM_MORE_EVENT } from '@/components/watchlist/WatchlistIntro';

/** The kit's field look: its TextField has no name, error state or suggestion list yet. */
const FIELD = 'h-11 w-full min-w-0 rounded-cell border border-line-strong bg-panel px-3 text-base text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-focus';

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
  // Edit level on an account row saves to that row; typing another ticker makes it an add again.
  const [editing, setEditing] = useState<{ id: string; symbol: string } | null>(null);
  const [focused, setFocused] = useState(false);
  const [more, setMore] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  // While More is open the line under the list names the score bands (the render's "Adding" frame).
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(WATCH_FORM_MORE_EVENT, { detail: { open: more } }));
    return () => {
      window.dispatchEvent(new CustomEvent(WATCH_FORM_MORE_EVENT, { detail: { open: false } }));
    };
  }, [more]);
  // A level that would be thrown away is refused in words beside its box, never saved as no level.
  const [errors, setErrors] = useState<{ symbol?: string; targetPrice?: string; targetSignalScore?: string }>({});

  useEffect(() => {
    const edit = (event: Event) => {
      const item = (event as CustomEvent<LocalWatchItem & { id?: string }>).detail;
      if (!item?.symbol) return;
      setEditing(item.id ? { id: item.id, symbol: item.symbol } : null);
      setFormData((current) => ({ ...current, symbol: item.symbol, targetPrice: item.targetBuyPrice?.toString() ?? '', targetSignalScore: item.targetSignalScore?.toString() ?? '60', notes: item.notes ?? '' }));
      // A saved score or note is behind "More": open it so an edit shows everything that is saved.
      if (item.notes || (item.targetSignalScore != null && item.targetSignalScore !== WATCH_SCORE)) setMore(true);
      setErrors({});
      setStatus({ type: 'idle' });
      window.requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#watch-rule input[name="targetPrice"]')?.focus());
    };
    window.addEventListener(WATCHLIST_EDIT_EVENT, edit);
    return () => window.removeEventListener(WATCHLIST_EDIT_EVENT, edit);
  }, []);

  const query = formData.symbol.trim().toUpperCase();
  const editingId = editing && editing.symbol === query ? editing.id : null;
  const suggestions = useUniverseSearch(query);
  // The price the app already reads for this name, shown beside the level field (V4-108).
  const [quote, setQuote] = useState<{ symbol: string; price: number | null; currency: string | null } | null>(null);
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
      if (live) setQuote({ symbol: query, price, currency });
    }, 450);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [query, shapeOk]);
  // The render's one line under the add row: "NVDA is $127.53 now."
  const priceNote = (() => {
    if (!shapeOk || !quote || quote.symbol !== query) return null;
    if (quote.price === null) return `No price available for ${query} right now.`;
    const price = `${query} is ${formatCurrency(quote.price, quote.currency ?? 'USD')} now.`;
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
    if (next.targetSignalScore) setMore(true);
    if (Object.keys(next).length > 0) return;
    const replaced = !isSupabaseConfigured() && loadLocalWatchlist().some((w) => w.symbol === formData.symbol.trim().toUpperCase());
    setStatus({ type: 'loading' });

    try {
      const response = await accountSave('/api/watchlist', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingId ? { id: editingId, ...formData } : formData),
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
          message: editingId ? `Saved ${formData.symbol}` : `Watching ${formData.symbol}`,
        });
      }

      setEditing(null);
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
      {/* One line: the ticker, an optional price level and Add. The boxes name themselves; their labels
          are kept for screen readers. The score and the note sit behind More. */}
      <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] items-end gap-2">
      <label className="grid gap-1 relative">
        <span className="sr-only">Ticker</span>
        <div className="relative">
          <input
            className={`${FIELD} pl-8`}
            placeholder="Ticker"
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
        <label className="grid gap-1">
          <span className="sr-only">Price level ({currencyForSymbol(query, quote?.symbol === query ? quote.currency : null)})</span>
          <input
            className={FIELD}
            placeholder="Price level"
            name="targetPrice"
            inputMode="decimal"
            aria-invalid={Boolean(errors.targetPrice)}
            value={formData.targetPrice}
            onChange={handleChange}
          />
        </label>
        <Action type="submit" disabled={status.type === 'loading'}>
          {status.type === 'loading' ? (editingId ? 'Saving...' : 'Adding...') : editingId ? 'Save' : 'Add'}
        </Action>
      </div>
      {errors.symbol && <p role="alert" className="text-xs leading-snug text-negative">{errors.symbol}</p>}
      {priceNote && <p data-price-note className="text-xs leading-snug text-ink-2">{priceNote}</p>}
      {errors.targetPrice && <p role="alert" className="text-xs leading-snug text-negative">{errors.targetPrice}</p>}

      {/* Closed, More sits under the add row; open, its fields come first and Less closes them. */}
      <div id="watch-rule-more" className={more ? 'grid gap-2 sm:grid-cols-2' : 'hidden'}>
        <label className="grid gap-1">
          <span className="text-sm font-semibold text-ink">Setup score to watch for</span>
          <input
            className={FIELD}
            placeholder="60"
            name="targetSignalScore"
            inputMode="numeric"
            aria-invalid={Boolean(errors.targetSignalScore)}
            value={formData.targetSignalScore}
            onChange={handleChange}
          />
          {errors.targetSignalScore && <span role="alert" className="text-xs leading-snug text-negative">{errors.targetSignalScore}</span>}
        </label>
      <label className="grid gap-1">
        <span className="text-sm font-semibold text-ink">Note</span>
        <input
          className={FIELD}
          placeholder="Optional"
          name="notes"
          value={formData.notes}
          onChange={handleChange}
        />
      </label>
      </div>
      <button
        type="button"
        onClick={() => setMore((v) => !v)}
        aria-expanded={more}
        aria-controls="watch-rule-more"
        className="min-h-11 justify-self-start text-left text-sm text-blue-info"
      >
        {more ? 'Less' : 'More'}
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

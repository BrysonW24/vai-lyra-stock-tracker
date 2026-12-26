'use client';

import { WATCH_SCORE } from '@/lib/score-bands';
import { currencyLabel } from '@/lib/money-named';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { accountSave } from '@/lib/account-save';
import { takeHandOver } from '@/lib/hand-over';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { Action, TextAction } from '@/components/ScreenKit';
import { TextField } from '@/components/ScreenKitForms';
import { outsideScan as outsideList, SOLO_NOT_SCORED_SHORT } from '@/lib/solo-not-scored';
import { SuggestionNote } from '@/components/SuggestionNote';
import { useUniverseSearch } from '@/lib/use-universe-search';
import { addLocalWatchItem, loadLocalWatchlist, WATCHLIST_EDIT_EVENT, type LocalWatchItem } from '@/lib/local-watchlist';
import { TickerLogo } from '@/components/TickerLogo';
import { checkListing } from '@/lib/listing-check';
import { watchNumber, watchPrice } from '@/lib/watchlist-rule';
import { requestTickerLookup } from '@/lib/request-quote';
import { formatCurrency, formatNumber } from '@/lib/format';
import { tradeCurrency } from '@/lib/symbols';
import { quoteWhen, quotedPriceLine, type QuoteWhen } from '@/lib/price-as-of';
import { WATCH_FORM_MORE_EVENT } from '@/components/watchlist/WatchlistIntro';
import { useAlertSheetOpen, useLevelHeld } from '@/components/watchlist/BookAlerts';
import { holdInView } from '@/components/hold-in-view';
import { savedButHeld } from '@/lib/alert-status';
import { WATCHLIST_ALERTS_SENT } from '@/lib/notifications/watchlist-sending';
import type { WatchlistRow } from '@/types/scanner';

/**
 * "NVDA is $127.53 now." only for a price from the session open now; otherwise when it is from
 * ("NVDA was $141.22 at Friday's close."). In the quote's own code, else the listing's; a name Lyra
 * cannot place shows a plain number, never dollars.
 */
export function quoteLine(symbol: string, price: number, quotedCurrency: string | null | undefined, when: QuoteWhen): string {
  const currency = tradeCurrency(symbol, quotedCurrency);
  return quotedPriceLine(symbol, currency === 'unknown' ? formatNumber(price, 2) : formatCurrency(price, currency), when);
}

/** `scored` is Solo's own list of the names its scan scores. Without one, the form says nothing about scoring. */
export function AddWatchRuleForm({ scored, watched, onTour = false }: { scored?: readonly string[]; /** The account's own rows: a name handed over that is already watched opens as an edit of its row. */ watched?: readonly WatchlistRow[]; /** Look around: a name is kept on this device, as a holding is, and comes along when an account is made. */ onTour?: boolean }) {
  const router = useRouter();
  const outsideScan = (symbol: string) => scored !== undefined && outsideList(symbol, scored);
  // The alert sheet has its own gradient button, so Add goes quiet behind it: one gradient on the screen.
  const alertSheetOpen = useAlertSheetOpen();
  const [formData, setFormData] = useState({
    symbol: '',
    targetPrice: '',
    // 60 = worth watching. A bare rule fires on the score, not on every scan; the
    // user can raise it or add a target price below. (0 used to mean "trigger always".)
    targetSignalScore: '60',
    rsiMin: '0',
    rsiMax: '100',
    requireMacdHistogramRising: false,
    requireVolumeRatio: '0.0',
    notes: '',
  });
  const levelHeld = useLevelHeld(formData.symbol);
  const [status, setStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error'; message?: string }>({
    type: 'idle',
  });
  // Edit level on an account row saves to that row; typing another ticker makes it an add again.
  const [editing, setEditing] = useState<{ id: string; symbol: string } | null>(null);
  const [focused, setFocused] = useState(false);
  const [more, setMore] = useState(false);
  // How many edits were asked for: each one brings the form into view, the same name twice included.
  const [edits, setEdits] = useState(0);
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

  const openOn = useCallback((item: LocalWatchItem & { id?: string }) => {
    setEditing(item.id ? { id: item.id, symbol: item.symbol } : null);
    setFormData((current) => ({ ...current, symbol: item.symbol, targetPrice: item.targetBuyPrice?.toString() ?? '', targetSignalScore: item.targetSignalScore?.toString() ?? '60', notes: item.notes ?? '' }));
    // A saved score or note is behind "More": open it so an edit shows everything that is saved.
    if (item.notes || (item.targetSignalScore != null && item.targetSignalScore !== WATCH_SCORE)) setMore(true);
    setErrors({});
    setStatus({ type: 'idle' });
    setEdits((count) => count + 1);
  }, []);

  useEffect(() => {
    const edit = (event: Event) => {
      const item = (event as CustomEvent<LocalWatchItem & { id?: string }>).detail;
      if (item?.symbol) openOn(item);
    };
    window.addEventListener(WATCHLIST_EDIT_EVENT, edit);
    return () => window.removeEventListener(WATCHLIST_EDIT_EVENT, edit);
  }, [openOn]);

  // "Set an alert" on Home leads here with a name, once. A name already watched is an edit of its row: the server
  // refuses to add it twice, and its saved score and note stay as they are.
  useEffect(() => {
    const symbol = takeHandOver('price-level');
    if (!symbol) return;
    const row = watched?.find((each) => each.symbol.toUpperCase() === symbol);
    openOn(row ? { id: row.id, symbol: row.symbol, targetBuyPrice: row.targetBuyZone ?? undefined, targetSignalScore: row.targetSignalScore, notes: row.notes } : { symbol });
  }, [watched, openOn]);

  // The form is under the list. Once the edit is drawn, the price box takes focus without moving the page, then the
  // form's top goes under the page's top bar and stays there while the rows above it are still filling in.
  useEffect(() => {
    const form = document.getElementById('watch-rule');
    if (edits === 0 || !form) return;
    form.querySelector<HTMLInputElement>('input[name="targetPrice"]')?.focus({ preventScroll: true });
    return holdInView(form);
  }, [edits]);

  const query = formData.symbol.trim().toUpperCase();
  const editingId = editing && editing.symbol === query ? editing.id : null;
  const suggestions = useUniverseSearch(query).slice(0, 5);
  // The price the app already reads for this name, shown beside the level field (V4-108).
  const [quote, setQuote] = useState<{ symbol: string; price: number | null; currency: string | null; asOf?: string | null; sessionDate?: string } | null>(null);
  // With no ticker typed yet the label keeps its US default; a typed name Lyra cannot place gets no code in it.
  const priceCode = query ? currencyLabel(tradeCurrency(query, quote?.symbol === query ? quote.currency : null)) : 'USD';
  const shapeOk = /^[A-Z0-9][A-Z0-9.\-]{0,9}$/.test(query);
  useEffect(() => {
    if (!shapeOk) return;
    let live = true;
    const timer = window.setTimeout(async () => {
      let price: number | null = null;
      let currency: string | null = null;
      let asOf: string | null = null;
      let sessionDate: string | undefined;
      try {
        const body = (await (await requestTickerLookup(query, isSupabaseConfigured())).json()) as { valid?: boolean; price?: number | null; currency?: string | null; asOf?: string | null; sessionDate?: string };
        if (body.valid && typeof body.price === 'number') {
          price = body.price;
          currency = body.currency ?? null;
          asOf = body.asOf ?? null;
          sessionDate = body.sessionDate;
        }
      } catch {
        /* no price: said in words below */
      }
      if (live) setQuote({ symbol: query, price, currency, asOf, sessionDate });
    }, 450);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [query, shapeOk]);
  // The render's one line under the add row: "NVDA is $127.53 now.", or when the price is from.
  const priceNote = (() => {
    if (!shapeOk || !quote || quote.symbol !== query) return null;
    if (quote.price === null) return `No price available for ${query} right now.`;
    const price = quoteLine(query, quote.price, quote.currency, quoteWhen({ symbol: query, asOf: quote.asOf, sessionDate: quote.sessionDate }));
    return !isSupabaseConfigured() && outsideScan(query) ? `${price} ${SOLO_NOT_SCORED_SHORT}` : price;
  })();
  const showSuggestions = focused && query.length > 0 && suggestions.length > 0;

  function pickSuggestion(sym: string) {
    const upper = sym.toUpperCase();
    setFormData((prev) => ({ ...prev, symbol: upper }));
    setFocused(false);
    setActiveIdx(-1);
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next: typeof errors = {};
    // A ticker is letters, digits, dots and dashes, up to 10 (BRK.B, BHP.AX): anything else is a typo, not a name to watch.
    if (!/^[A-Z0-9][A-Z0-9.\-]{0,9}$/.test(formData.symbol.trim().toUpperCase())) next.symbol = 'Type a ticker such as AMD or BHP.AX: letters and numbers only, up to 10 characters.';
    const price = formData.targetPrice.trim();
    if (price !== '' && !(Number.isFinite(Number(price)) && Number(price) > 0)) next.targetPrice = 'The alert price must be above 0. Leave it empty for no price level.';
    else {
      // The server's own reading: "1e3" is a number to JavaScript, so on this device it was kept as a level of 1000.
      const read = watchPrice(price, 'The alert price');
      if ('error' in read) next.targetPrice = read.error;
    }
    const score = formData.targetSignalScore.trim();
    if (score !== '' && !(Number.isFinite(Number(score)) && Number(score) >= 1 && Number(score) <= 100)) next.targetSignalScore = 'Score must be from 1 to 100. Leave it empty to use ' + WATCH_SCORE + '.';
    else if (score !== '') {
      const read = watchNumber(score, 'Score', { min: 1, max: 100 });
      if ('error' in read) next.targetSignalScore = read.error;
    }
    setErrors(next);
    if (next.targetSignalScore) setMore(true);
    if (Object.keys(next).length > 0) return;
    const replaced = (onTour || !isSupabaseConfigured()) && loadLocalWatchlist().some((w) => w.symbol === formData.symbol.trim().toUpperCase());
    setStatus({ type: 'loading' });

    try {
      const response = await accountSave('/api/watchlist', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingId ? { id: editingId, ...formData } : formData),
      }, onTour ? 'device' : undefined);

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
        // A valid listing outside Lyra's scan remains watchable without a score. The check gives
        // up after twelve seconds, so the button is never left on "Adding...".
        const listing = await checkListing(requestTickerLookup, formData.symbol);
        if (listing.listed === null) {
          setStatus({ type: 'error', message: 'Could not check this ticker right now. Try again before saving.' });
          return;
        }
        if (!listing.listed) {
          setErrors((current) => ({ ...current, symbol: listing.why }));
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
    <form onSubmit={handleSubmit} noValidate className="grid gap-[8px]">
      {/* One line: the ticker, an optional price level and Add. The boxes name themselves; their labels
          are kept for screen readers. The score and the note sit behind More. */}
      <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(98px,1fr)_auto] items-start gap-[8px]">
        <TextField
          label="Ticker"
          placeholder="Ticker"
          compact
          hideLabel
          value={formData.symbol}
          error={errors.symbol}
          onChange={(symbol) => {
            setActiveIdx(-1);
            setFormData((prev) => ({ ...prev, symbol: symbol.toUpperCase() }));
          }}
          input={{
            name: 'symbol',
            autoComplete: 'off',
            required: true,
            onFocus: () => setFocused(true),
            onBlur: () => window.setTimeout(() => setFocused(false), 150),
            onKeyDown: (e) => {
              if (e.key === 'ArrowDown' && showSuggestions) { e.preventDefault(); setActiveIdx(i => Math.min(i + 1, suggestions.length - 1)); }
              else if (e.key === 'ArrowUp' && showSuggestions) { e.preventDefault(); setActiveIdx(i => Math.max(i - 1, -1)); }
              else if (e.key === 'Enter' && showSuggestions && suggestions[activeIdx]) { e.preventDefault(); pickSuggestion(suggestions[activeIdx].symbol); }
              else if (e.key === 'Escape') setFocused(false);
            },
          }}
          below={showSuggestions && (
            <span className="absolute left-0 top-full z-30 mt-1 block w-[min(16rem,70vw)] overflow-hidden rounded-panel border border-line-strong bg-well shadow-lg">
              {suggestions.map((s, i) => (
                <button
                  key={s.symbol}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pickSuggestion(s.symbol)}
                  onMouseEnter={() => setActiveIdx(i)}
                  className={`flex min-h-11 w-full items-center gap-2 px-2.5 py-1.5 text-left transition-colors ${i === activeIdx ? 'bg-blue-tint' : 'hover:bg-panel'}`}
                >
                  <TickerLogo symbol={s.symbol} companyName={s.name} size={20} />
                  <span className="font-mono text-xs font-bold text-ink">{s.symbol}</span>
                  <span className="truncate text-xs text-ink-3">{s.name}</span>
                  <SuggestionNote stock={s} />
                </button>
              ))}
            </span>
          )}
        />
        <TextField
          label={`Price level${priceCode ? ` (${priceCode})` : ''}`}
          placeholder="Price level"
          compact
          hideLabel
          input={{ name: 'targetPrice' }}
          inputMode="decimal"
          error={errors.targetPrice}
          value={formData.targetPrice}
          onChange={(targetPrice) => setFormData((prev) => ({ ...prev, targetPrice }))}
        />
        <Action type="submit" quiet={alertSheetOpen} disabled={status.type === 'loading'}>
          {status.type === 'loading' ? (editingId ? 'Saving...' : 'Adding...') : editingId ? 'Save' : 'Add'}
        </Action>
      </div>
      {/* Said while a level is in the box, before it is saved. */}
      {levelHeld && formData.targetPrice.trim() !== '' && (
        <p data-level-held role="status" className="text-sub text-ink-2">
          {savedButHeld(levelHeld.line)}{levelHeld.settings && <> <TextAction label="Settings" href="/account/notifications" /></>}
        </p>
      )}
      {priceNote && <p data-price-note className="text-sub text-ink-3">{priceNote}</p>}

      {/* Closed, More sits under the add row; open, its fields come first and Less closes them. */}
      <div id="watch-rule-more" className={more ? 'grid gap-[12px] sm:grid-cols-2' : 'hidden'}>
        <TextField
          label="Setup score to watch for"
          input={{ name: 'targetSignalScore' }}
          inputMode="numeric"
          compact
          placeholder="60"
          hint={WATCHLIST_ALERTS_SENT ? undefined : 'No alert is sent for this yet.'}
          error={errors.targetSignalScore}
          value={formData.targetSignalScore}
          onChange={(targetSignalScore) => setFormData((prev) => ({ ...prev, targetSignalScore }))}
        />
        <TextField
          label="Note"
          input={{ name: 'notes' }}
          compact
          placeholder="Optional"
          value={formData.notes}
          onChange={(notes) => setFormData((prev) => ({ ...prev, notes }))}
        />
      </div>
      <button
        type="button"
        onClick={() => setMore((v) => !v)}
        aria-expanded={more}
        aria-controls="watch-rule-more"
        className="-mt-[2px] min-h-11 min-w-11 justify-self-start text-left text-sub font-medium text-blue-info"
      >
        {more ? 'Less' : 'More'}
      </button>
      {status.message && (
        <p
          className={`mb-[10px] text-xs ${
            status.type === 'success' ? 'text-positive' : status.type === 'error' ? 'text-negative' : 'text-ink-3'
          }`}
        >
          {status.message}
        </p>
      )}
    </form>
  );
}

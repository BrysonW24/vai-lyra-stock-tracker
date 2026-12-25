'use client';

import { refusedPaste } from '@/lib/pasted-number';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { accountSave } from '@/lib/account-save';
import { longDate } from '@/lib/holding-splits';
import { addLocalHolding, loadLocalHoldings, NOTE_LIMIT, type LocalHolding } from '@/lib/local-portfolio';
import { formatShares } from '@/lib/format';
import { readSplits } from '@/lib/local-trades';
import { addToHolding, joinNotes } from '@/lib/merge-lots';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { Action } from '@/components/ScreenKit';
import { compactFieldClass as FIELD, fieldLabelClass as LABEL } from '@/components/ScreenKitForms';
import { SuggestionNote } from '@/components/SuggestionNote';
import { useUniverseSearch } from '@/lib/use-universe-search';
import { TickerLogo } from '@/components/TickerLogo';
import { FIELD_INVALID_CLASS, FieldError, fieldErrorProps } from '@/components/forms/FieldError';
import { holdingProblems, type HoldingFields } from '@/components/forms/checks';
import { checkListing } from '@/lib/listing-check';
import { requestTickerLookup } from '@/lib/request-quote';

/** The order the boxes sit in, so the first wrong one takes the cursor. */
const ORDER: Array<keyof HoldingFields> = ['symbol', 'quantity', 'averageBuyPrice', 'brokerageFee', 'purchaseDate'];

/** The reader's own day, as a date input writes it. */
function localToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/**
 * What was typed into the ticker box. While the box shows "MSFT · Microsoft" a key adds to or takes from
 * that whole line: anything added after it carries on the ticker, and otherwise the ticker is what is
 * left before the dot, so the company's name is never read as part of a ticker.
 */
export function typedTicker(value: string, shown: string, symbol: string): string {
  if (shown === symbol) return value;
  if (value.startsWith(shown)) return symbol + value.slice(shown.length);
  return value.split('·')[0]!.trim();
}

/** `quiet` hands the screen's one gradient to the import's own Save while that is open. */
export function AddHoldingForm({ onAdded, quiet = false }: { onAdded?: (message: string) => void; quiet?: boolean } = {}) {
  const router = useRouter();
  const [formData, setFormData] = useState({
    symbol: '',
    quantity: '',
    averageBuyPrice: '',
    brokerageFee: '',
    purchaseDate: '',
    notes: '',
  });
  // Solo only: a holding can be kept with no cost (shown as "No cost saved", never as a free position).
  // An account save still needs a cost, so the route is not offered there.
  const canSkipCost = !isSupabaseConfigured();
  const [noCost, setNoCost] = useState(false);
  const [status, setStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error'; message?: string }>({
    type: 'idle',
  });
  const [focused, setFocused] = useState(false);
  // Whether the ticker box shows the company after the ticker; never while it is being typed in.
  const [named, setNamed] = useState(false);
  const [more, setMore] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  // Nothing is marked wrong before the first try to add. After it, each sentence clears as its box is fixed.
  const [tried, setTried] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  // A name already in the book: ask whether the new shares are added to it or replace it.
  const [pending, setPending] = useState<{ held: number; noDay: boolean; notes?: string } | null>(null);
  // A number box holds '' for a half-typed value such as "1e" (validity.badInput). That is not a blank: remember it.
  const badInput = useRef<Record<string, boolean>>({});
  const [pasted, setPasted] = useState<Record<string, string | null>>({});
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const { name } = e.currentTarget;
    const note = refusedPaste(e);
    setPasted((prev) => ({ ...prev, [name]: note }));
  };
  /** What is wrong with the boxes. With "I don't know my cost" ticked the price box is off, so it is never wrong. */
  const check = () => {
    const found = holdingProblems(formData, localToday());
    if (noCost) {
      // Row 539 (V6-014): with no cost there is no fee either - the box is off and its value is not sent.
      delete found.averageBuyPrice;
      delete found.brokerageFee;
    }
    if (!noCost && !found.brokerageFee && badInput.current.brokerageFee && formData.brokerageFee.trim() === '') found.brokerageFee = 'Fees cannot be below 0. Enter the amount, or leave it empty.';
    return found;
  };
  const problems = tried ? { ...check(), ...(lookupError ? { symbol: lookupError } : {}) } : {};
  const cls = (name: keyof HoldingFields, base = FIELD) => (problems[name] ? `${base} ${FIELD_INVALID_CLASS}` : base);

  const query = formData.symbol.trim().toUpperCase();
  const matches = useUniverseSearch(query);
  const suggestions = matches.slice(0, 5);
  const showSuggestions = focused && query.length > 0 && suggestions.length > 0;
  // The render's filled box, "MSFT · Microsoft": once a name is picked or the box is left, and only for a
  // ticker Lyra can put a company to. While it is typed in, the box holds the ticker alone.
  const company = matches.find((match) => match.symbol.toUpperCase() === query)?.name;
  const tickerShown = named && company ? `${query} · ${company}` : formData.symbol;

  function pickSuggestion(sym: string) {
    const upper = sym.toUpperCase();
    setFormData((prev) => ({ ...prev, symbol: upper }));
    setLookupError(null);
    setFocused(false);
    setNamed(true);
    setActiveIdx(-1);
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    badInput.current[name] = e.target.validity?.badInput === true;
    setPasted((prev) => ({ ...prev, [name]: null }));
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>, decision?: 'add' | 'replace') => {
    e.preventDefault();
    const found = check();
    const firstWrong = ORDER.find((name) => found[name]);
    if (firstWrong) {
      setTried(true);
      setStatus({ type: 'idle' });
      const focus = () => form.current?.querySelector<HTMLInputElement>(`[name="${firstWrong}"]`)?.focus();
      if (!more && (firstWrong === 'brokerageFee' || firstWrong === 'purchaseDate')) {
        setMore(true);
        window.requestAnimationFrame(focus);
      } else focus();
      return;
    }
    // Solo: a name already held asks before anything is changed.
    if (canSkipCost && !decision) {
      const held = loadLocalHoldings().find((h) => h.symbol === formData.symbol.trim().toUpperCase());
      if (held) {
        setPending({ held: held.quantity, noDay: !held.purchaseDate, notes: held.notes });
        return;
      }
    }
    setPending(null);
    setStatus({ type: 'loading' });
    /** Said after an add that counted a share split. */
    let countedWords = '';

    try {
      const response = await accountSave('/api/portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(noCost ? { ...formData, averageBuyPrice: '', brokerageFee: '' } : formData),
      }, 'device');

      const result = (await response.json()) as {
        ok: boolean;
        demo?: boolean;
        error?: string;
      };

      if (!result.ok) {
        if (result.demo) {
          // Solo's local store checks syntax only. Confirm a market listing before saving. The check
          // gives up after twelve seconds, so the button is never left on "Adding...".
          const listing = await checkListing(requestTickerLookup, formData.symbol);
          if (listing.listed === null) {
            setStatus({ type: 'error', message: 'Could not check this ticker right now. Try again before saving.' });
            return;
          }
          if (!listing.listed) {
            setLookupError(listing.why);
            setTried(true);
            setStatus({ type: 'idle' });
            form.current?.querySelector<HTMLInputElement>('[name="symbol"]')?.focus();
            return;
          }
          // A note kept on this device holds NOTE_LIMIT letters and a longer one would be cut when it is read back.
          // Nothing is saved until it fits, and the reader is told how long theirs is.
          if (formData.notes.length > NOTE_LIMIT) {
            setMore(true);
            setStatus({ type: 'error', message: `Your note is ${formData.notes.length} letters and a note holds ${NOTE_LIMIT}, so nothing was added: shorten it and add again.` });
            window.requestAnimationFrame(() => form.current?.querySelector<HTMLInputElement>('[name="notes"]')?.focus());
            return;
          }
          // Demo mode (no Supabase): persist locally so the holding shows in the book.
          const feeInput = noCost ? Number.NaN : parseFloat(formData.brokerageFee);
          const typedQuantity = Number(formData.quantity);
          const typedPrice = noCost ? 0 : Number(formData.averageBuyPrice);
          const symbol = formData.symbol.trim().toUpperCase();
          const splits = decision === 'add' ? await readSplits(symbol) : null;
          // A save here takes the place of the name's record. Solo asked before sending; a tour is asked now.
          const held = loadLocalHoldings().find((h) => h.symbol === symbol);
          if (held && !decision) {
            setPending({ held: held.quantity, noDay: !held.purchaseDate, notes: held.notes });
            setStatus({ type: 'idle' });
            return;
          }
          const typed = {
            symbol: formData.symbol,
            quantity: typedQuantity,
            averageBuyPrice: typedPrice,
            brokerageFee: Number.isFinite(feeInput) && feeInput > 0 ? feeInput : undefined,
            purchaseDate: formData.purchaseDate || undefined,
            notes: formData.notes || undefined,
          };
          let next: LocalHolding = typed;
          if (decision === 'add' && held) {
            if (!splits) {
              setStatus({ type: 'error', message: `Could not check ${symbol} for share splits right now, so nothing was added: try again in a minute.` });
              return;
            }
            const sum = addToHolding(held, typed, splits, localToday(), listing.price);
            const split = sum.split?.splits.map((event) => `${event.label} split on ${longDate(event.date)}`).join(' and ');
            if ('unclear' in sum) {
              const why = `${symbol} had a ${split}, and Lyra can't tell if`;
              const message = sum.unclear === 'held' ? `${why} your ${formatShares(held.quantity)} saved ${held.quantity === 1 ? 'share is' : 'shares are'} from before that, so nothing was added: ${held.purchaseDate ? '' : 'add their purchase date in Holdings, or '}type your total in today's shares and choose Replace.`
                : `${why} the ${formData.quantity} you typed ${typedQuantity === 1 ? 'is' : 'are'} from before that, so nothing was added: ${typed.purchaseDate ? "type them in today's shares and price" : 'type their purchase date'}.`;
              if (sum.unclear === 'added' && !typed.purchaseDate) setMore(true);
              setStatus({ type: 'error', message });
              return;
            }
            next = sum.holding;
            if (split) countedWords = `, counted in today's shares after its ${split}, so you hold ${formatShares(next.quantity)} now`;
          }
          const saved = addLocalHolding(next);
          if (!saved) {
            setStatus({
              type: 'error',
              message: 'Could not save on this device. Your browser did not let Lyra store it. Check that storage is allowed for this site and try again.',
            });
            return;
          }
        } else {
          setStatus({
            type: 'error',
            message: result.error || 'Failed to add holding',
          });
          return;
        }
      }

      const message = decision === 'add' ? `Added ${formData.quantity} more ${formData.symbol}${countedWords}` : decision === 'replace' ? `Replaced your ${formData.symbol} with ${formData.quantity}` : `Added ${formData.symbol}`;
      setStatus(onAdded ? { type: 'idle' } : { type: 'success', message });
      setMore(false);
      onAdded?.(message);

      setNoCost(false);
      // Reset form
      setTried(false);
      setFormData({
        symbol: '',
        quantity: '',
        averageBuyPrice: '',
        brokerageFee: '',
        purchaseDate: '',
        notes: '',
      });

      // Refresh data
      router.refresh();

      // Clear the message after 2 seconds, or later when there is more to read
      if (!onAdded) window.setTimeout(() => {
        setStatus({ type: 'idle' });
      }, countedWords ? 10_000 : 2000);
    } catch (err) {
      setStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  };

  return (
    <form ref={form} onSubmit={(e) => void handleSubmit(e)} noValidate className="grid min-w-0 gap-[12px] rounded-panel border border-line bg-panel p-[16px]">
      <div>
      <div className="relative">
        <label htmlFor="holding-ticker" className={LABEL}>Ticker</label>
          <input
            id="holding-ticker"
            className={cls('symbol')}
            {...fieldErrorProps('add-holding-symbol-error', problems.symbol)}
            placeholder="Ticker"
            name="symbol"
            autoComplete="off"
            value={tickerShown}
            onChange={(e) => {
              const typed = typedTicker(e.target.value, tickerShown, formData.symbol).toUpperCase();
              setActiveIdx(-1);
              setNamed(false);
              setFormData((prev) => ({ ...prev, symbol: typed }));
              setLookupError(null);
            }}
            onFocus={() => {
              setFocused(true);
              setNamed(false);
            }}
            onBlur={() => window.setTimeout(() => {
              setFocused(false);
              setNamed(true);
            }, 150)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && showSuggestions) { e.preventDefault(); setActiveIdx(i => Math.min(i + 1, suggestions.length - 1)); }
              else if (e.key === 'ArrowUp' && showSuggestions) { e.preventDefault(); setActiveIdx(i => Math.max(i - 1, -1)); }
              else if (e.key === 'Enter' && showSuggestions && suggestions[activeIdx]) { e.preventDefault(); pickSuggestion(suggestions[activeIdx].symbol); }
              else if (e.key === 'Escape') setFocused(false);
            }}
            required
          />
        {/* Suggestion list */}
        {showSuggestions && (
          <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-panel border border-line-strong bg-well shadow-[0_10px_30px_rgba(0,0,0,0.8)]">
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
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-bold text-ink">{s.symbol}</span>
                    <span className="truncate text-xs text-ink-3">{s.name}</span>
                    <SuggestionNote stock={s} />
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
      <FieldError id="add-holding-symbol-error" message={problems.symbol} />
      </div>
      {/* Side by side, as portfolio.html draws them; one above the other where "Average buy price" would wrap. */}
      <div className="grid gap-[12px] min-[360px]:grid-cols-2 min-[360px]:gap-[8px]">
      <div className="min-w-0">
      <label className="grid min-w-0">
        <span className={LABEL}>Quantity</span>
        <input
          className={cls('quantity')}
          {...fieldErrorProps('add-holding-quantity-error', problems.quantity)}
          placeholder="Quantity"
          name="quantity"
          type="number"
          onPaste={onPaste}
          inputMode="decimal"
          step="any"
          value={formData.quantity}
          onChange={handleChange}
          required
        />
      </label>
      <FieldError id="add-holding-quantity-error" message={pasted.quantity ?? problems.quantity} />
      </div>
      <div className="min-w-0">
      <label className="grid min-w-0">
        <span className={LABEL}>Average buy price</span>
        <input
          className={cls('averageBuyPrice')}
          {...fieldErrorProps('add-holding-averageBuyPrice-error', problems.averageBuyPrice)}
          placeholder="Average buy price"
          name="averageBuyPrice"
          type="number"
          onPaste={onPaste}
          inputMode="decimal"
          step="any"
          value={noCost ? '' : formData.averageBuyPrice}
          onChange={handleChange}
          disabled={noCost}
          required={!noCost}
        />
      </label>
      <FieldError id="add-holding-averageBuyPrice-error" message={pasted.averageBuyPrice ?? problems.averageBuyPrice} />
      </div>
      </div>
      {canSkipCost && (
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sub text-ink">
          <input type="checkbox" checked={noCost} onChange={(e) => setNoCost(e.target.checked)} className="h-5 w-5 shrink-0 accent-blue" />
          I don&apos;t know my cost
        </label>
      )}
      <button
        type="button"
        onClick={() => setMore((v) => !v)}
        aria-expanded={more}
        aria-controls="holding-more"
        className="min-h-11 min-w-11 justify-self-start text-left text-sub font-medium text-blue-info"
      >
        {more ? 'Less' : 'More'}
      </button>
      <div id="holding-more" className={more ? 'grid min-w-0 gap-[12px]' : 'hidden'}>
      <div>
      <label className="grid min-w-0">
        <span className={LABEL}>Brokerage / fees</span>
        <input
          className={cls('brokerageFee')}
          {...fieldErrorProps('add-holding-brokerageFee-error', problems.brokerageFee)}
          placeholder="Brokerage / fees"
          name="brokerageFee"
          type="number"
          onPaste={onPaste}
          inputMode="decimal"
          step="any"
          value={noCost ? '' : formData.brokerageFee}
          disabled={noCost}
          onChange={handleChange}
        />
      </label>
      {noCost && <p className="text-xs text-ink-3" data-fee-off>With no cost saved, fees are left out too.</p>}
      <FieldError id="add-holding-brokerageFee-error" message={pasted.brokerageFee ?? problems.brokerageFee} />
      </div>
      <div>
      <label className="grid min-w-0">
        <span className={LABEL}>Purchase date</span>
        <input
          className={cls('purchaseDate')}
          {...fieldErrorProps('add-holding-purchaseDate-error', problems.purchaseDate)}
          placeholder="Purchase date"
          name="purchaseDate"
          type="date"
          value={formData.purchaseDate}
          onChange={handleChange}
        />
      </label>
      <FieldError id="add-holding-purchaseDate-error" message={problems.purchaseDate} />
      </div>
      <label className="grid min-w-0">
        <span className={LABEL}>Notes</span>
        <input
          className={FIELD}
          placeholder="Notes"
          name="notes"
          value={formData.notes}
          onChange={handleChange}
        />
      </label>
      </div>
      <Action wide quiet={quiet} type="submit" disabled={status.type === 'loading'}>
        {status.type === 'loading' ? 'Adding...' : 'Add holding'}
      </Action>
      {pending && (
        <div role="group" aria-label="This name is already in your book" className="grid gap-2 rounded-cell border border-accent-border/60 bg-accent-tint/50 p-2 text-sm text-ink-title">
          <p>You hold {pending.held} {formData.symbol.trim().toUpperCase()}. Add {formData.quantity} more, or replace with {formData.quantity}?</p>
          {pending.noDay && formData.purchaseDate && <p>The {pending.held} you hold have no purchase date saved, so adding will not save the date you typed.</p>}
          {joinNotes(pending.notes, formData.notes) === null && <p>Your saved note and the one you typed are too long to keep together, so adding will keep only the saved one.</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="min-h-[44px] rounded-cell border border-accent-border bg-accent-tint px-3 text-xs font-semibold text-accent" onClick={(e) => void handleSubmit(e as unknown as React.FormEvent<HTMLFormElement>, 'add')}>
              Add {formData.quantity} more
            </button>
            <button type="button" className="min-h-[44px] rounded-cell border border-line-strong bg-panel px-3 text-xs font-semibold text-ink-2" onClick={(e) => void handleSubmit(e as unknown as React.FormEvent<HTMLFormElement>, 'replace')}>
              Replace with {formData.quantity}
            </button>
            <button type="button" className="min-h-[44px] px-3 text-xs text-ink-3" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {status.message && (
        <p
          role={status.type === 'error' ? 'alert' : 'status'}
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

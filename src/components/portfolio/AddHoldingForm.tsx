'use client';

import { refusedPaste } from '@/lib/pasted-number';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { accountSave } from '@/lib/account-save';
import { addLocalHolding, loadLocalHoldings } from '@/lib/local-portfolio';
import { mergeLots } from '@/lib/merge-lots';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { Search } from 'lucide-react';
import { SuggestionNote } from '@/components/SuggestionNote';
import { useUniverseSearch } from '@/lib/use-universe-search';
import { TickerLogo } from '@/components/TickerLogo';
import { FIELD_INVALID_CLASS, FieldError, fieldErrorProps } from '@/components/forms/FieldError';
import { holdingProblems, type HoldingFields } from '@/components/forms/checks';
import { requestTickerLookup } from '@/lib/request-quote';

const FIELD = 'h-8 rounded-cell border border-line-strong bg-panel px-2 font-mono text-[13px] text-ink-title outline-none focus:border-blue-focus/50 focus:ring-1 focus:ring-blue-focus/30 transition-all max-md:h-11 max-md:text-base';
const LABEL = 'text-[10px] uppercase tracking-[0.14em] text-ink-3 max-md:text-xs';
/** The order the boxes sit in, so the first wrong one takes the cursor. */
const ORDER: Array<keyof HoldingFields> = ['symbol', 'quantity', 'averageBuyPrice', 'brokerageFee', 'purchaseDate'];

/** The reader's own day, as a date input writes it. */
function localToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function AddHoldingForm() {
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
  const [more, setMore] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  // Nothing is marked wrong before the first try to add. After it, each sentence clears as its box is fixed.
  const [tried, setTried] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  // A name already in the book: ask whether the new shares are added to it or replace it.
  const [pending, setPending] = useState<{ held: number } | null>(null);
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
  const suggestions = useUniverseSearch(query);
  const showSuggestions = focused && query.length > 0 && suggestions.length > 0;

  function pickSuggestion(sym: string) {
    const upper = sym.toUpperCase();
    setFormData((prev) => ({ ...prev, symbol: upper }));
    setLookupError(null);
    setFocused(false);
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
      if (firstWrong === 'brokerageFee' || firstWrong === 'purchaseDate') setMore(true);
      form.current?.querySelector<HTMLInputElement>(`[name="${firstWrong}"]`)?.focus();
      return;
    }
    // Solo: a name already held asks before anything is changed.
    if (canSkipCost && !decision) {
      const held = loadLocalHoldings().find((h) => h.symbol === formData.symbol.trim().toUpperCase());
      if (held) {
        setPending({ held: held.quantity });
        return;
      }
    }
    setPending(null);
    setStatus({ type: 'loading' });

    try {
      const response = await accountSave('/api/portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(noCost ? { ...formData, averageBuyPrice: '', brokerageFee: '' } : formData),
      });

      const result = (await response.json()) as {
        ok: boolean;
        demo?: boolean;
        error?: string;
      };

      if (!result.ok) {
        if (result.demo) {
          // Solo's local store checks syntax only. Confirm a market listing before saving.
          try {
            const lookupResponse = await requestTickerLookup(formData.symbol, false);
            if (!lookupResponse.ok) throw new Error('lookup unavailable');
            const lookup = (await lookupResponse.json()) as { valid?: boolean; error?: string };
            if (!lookup.valid) {
              setLookupError(lookup.error || 'No market listing found for this ticker.');
              setTried(true);
              setStatus({ type: 'idle' });
              form.current?.querySelector<HTMLInputElement>('[name="symbol"]')?.focus();
              return;
            }
          } catch {
            setStatus({ type: 'error', message: 'Could not check this ticker right now. Try again before saving.' });
            return;
          }
          // Demo mode (no Supabase): persist locally so the holding shows in the book.
          const feeInput = noCost ? Number.NaN : parseFloat(formData.brokerageFee);
          const typedQuantity = Number(formData.quantity);
          const typedPrice = noCost ? 0 : Number(formData.averageBuyPrice);
          const held = loadLocalHoldings().find((h) => h.symbol === formData.symbol.trim().toUpperCase());
          const lot = decision === 'add' && held ? mergeLots({ quantity: held.quantity, averageBuyPrice: held.averageBuyPrice }, { quantity: typedQuantity, averageBuyPrice: typedPrice }) : { quantity: typedQuantity, averageBuyPrice: typedPrice };
          const saved = addLocalHolding({
            symbol: formData.symbol,
            quantity: lot.quantity,
            averageBuyPrice: lot.averageBuyPrice,
            brokerageFee: Number.isFinite(feeInput) && feeInput > 0 ? feeInput : undefined,
            purchaseDate: formData.purchaseDate || undefined,
            notes: formData.notes || undefined,
          });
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

      setStatus({
        type: 'success',
        message: decision === 'add' ? `Added ${formData.quantity} more ${formData.symbol}` : decision === 'replace' ? `Replaced your ${formData.symbol} with ${formData.quantity}` : `Added ${formData.symbol}`,
      });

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
    <form ref={form} onSubmit={(e) => void handleSubmit(e)} noValidate className="grid gap-2">
      <div>
      <label className="grid gap-1 relative">
        <span className={LABEL}>Ticker</span>
        <div className="relative">
          <input
            className={cls('symbol', `${FIELD} w-full pl-8`)}
            {...fieldErrorProps('add-holding-symbol-error', problems.symbol)}
            placeholder="Ticker"
            name="symbol"
            autoComplete="off"
            value={formData.symbol}
            onChange={(e) => {
              setFormData((prev) => ({ ...prev, symbol: e.target.value.toUpperCase() }));
              setLookupError(null);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => window.setTimeout(() => setFocused(false), 150)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && showSuggestions) { e.preventDefault(); setActiveIdx(i => Math.min(i + 1, suggestions.length - 1)); }
              else if (e.key === 'ArrowUp' && showSuggestions) { e.preventDefault(); setActiveIdx(i => Math.max(i - 1, -1)); }
              else if (e.key === 'Enter' && showSuggestions && activeIdx >= 0) { e.preventDefault(); pickSuggestion(suggestions[activeIdx].symbol); }
              else if (e.key === 'Escape') setFocused(false);
            }}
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
                    <span className="font-mono text-[11px] max-md:text-xs font-bold text-ink">{s.symbol}</span>
                    <span className="truncate text-[9px] max-md:text-xs text-ink-dim">{s.name}</span>
                    <SuggestionNote stock={s} />
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </label>
      <FieldError id="add-holding-symbol-error" message={problems.symbol} />
      </div>
      <div>
      <label className="grid gap-1">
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
      <div>
      <label className="grid gap-1">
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
      {canSkipCost && (
        <label className="flex min-h-[44px] items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" checked={noCost} onChange={(e) => setNoCost(e.target.checked)} className="h-4 w-4" />
          I don&apos;t know my cost
        </label>
      )}
      <button
        type="button"
        onClick={() => setMore((v) => !v)}
        aria-expanded={more}
        className="min-h-[44px] text-left text-sm text-blue-info sm:hidden"
      >
        {more ? 'Hide' : 'Add'} fees, date or a note (optional)
      </button>
      <div className={more ? 'grid gap-2' : 'hidden gap-2 sm:grid'}>
      <div>
      <label className="grid gap-1">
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
      <label className="grid gap-1">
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
      <label className="grid gap-1">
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
      <button
        className="mt-1 rounded-cell border border-accent-border bg-accent-tint px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-accent transition hover:brightness-110 disabled:opacity-50 max-md:min-h-11"
        type="submit"
        disabled={status.type === 'loading'}
      >
        {status.type === 'loading' ? 'Adding...' : 'Add holding'}
      </button>
      {pending && (
        <div role="group" aria-label="This name is already in your book" className="grid gap-2 rounded-cell border border-accent-border/60 bg-accent-tint/50 p-2 text-sm text-ink-title">
          <p>You hold {pending.held} {formData.symbol.trim().toUpperCase()}. Add {formData.quantity} more, or replace with {formData.quantity}?</p>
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

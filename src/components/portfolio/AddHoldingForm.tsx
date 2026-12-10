'use client';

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

function FieldError({ id, text }: { id: string; text: string }) {
  return (
    <p id={id} role="alert" className="text-[11px] leading-snug text-negative">
      {text}
    </p>
  );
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
  // One message per box, beside the box. Nothing the reader typed is ever replaced by a guess.
  const [errors, setErrors] = useState<Partial<Record<'symbol' | 'quantity' | 'averageBuyPrice' | 'brokerageFee', string>>>({});
  // A name already in the book: ask whether the new shares are added to it or replace it.
  const [pending, setPending] = useState<{ held: number; heldCost: number } | null>(null);
  const [status, setStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error'; message?: string }>({
    type: 'idle',
  });
  const [focused, setFocused] = useState(false);
  const [more, setMore] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);

  const query = formData.symbol.trim().toUpperCase();
  const suggestions = useUniverseSearch(query);
  const showSuggestions = focused && query.length > 0 && suggestions.length > 0;

  function pickSuggestion(sym: string) {
    const upper = sym.toUpperCase();
    setFormData((prev) => ({ ...prev, symbol: upper }));
    setFocused(false);
    setActiveIdx(-1);
  }

  // A number box holds '' for a half-typed value such as "1e" (validity.badInput). That is not a blank: remember it.
  const badInput = useRef<Record<string, boolean>>({});
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    badInput.current[name] = e.target.validity?.badInput === true;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  function validate(): boolean {
    const next: typeof errors = {};
    if (!formData.symbol.trim()) next.symbol = 'Enter a ticker.';
    const qty = Number(formData.quantity);
    if (badInput.current.quantity || formData.quantity.trim() === '' || !Number.isFinite(qty) || qty <= 0) next.quantity = 'Enter how many shares you hold, more than 0.';
    if (!noCost) {
      const price = Number(formData.averageBuyPrice);
      if (badInput.current.averageBuyPrice || formData.averageBuyPrice.trim() === '' || !Number.isFinite(price) || price < 0) next.averageBuyPrice = canSkipCost ? 'Enter your average price, 0 or more, or tick I don\u2019t know my cost.' : 'Enter your average price, 0 or more.';
      else if (price === 0 && !canSkipCost) next.averageBuyPrice = 'Price must be more than 0.';
    }
    if (badInput.current.brokerageFee || (formData.brokerageFee.trim() !== '' && !(Number.isFinite(Number(formData.brokerageFee)) && Number(formData.brokerageFee) >= 0))) next.brokerageFee = 'Fees must be 0 or more.';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>, decision?: 'add' | 'replace') => {
    e.preventDefault();
    if (!validate()) return;
    // Solo: a name already held asks before anything is changed.
    if (canSkipCost && !decision) {
      const held = loadLocalHoldings().find((h) => h.symbol === formData.symbol.trim().toUpperCase());
      if (held) {
        setPending({ held: held.quantity, heldCost: held.averageBuyPrice });
        return;
      }
    }
    setPending(null);
    setStatus({ type: 'loading' });

    try {
      const response = await accountSave('/api/portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(noCost ? { ...formData, averageBuyPrice: '' } : formData),
      });

      const result = (await response.json()) as {
        ok: boolean;
        demo?: boolean;
        error?: string;
      };

      if (!result.ok) {
        if (result.demo) {
          // Demo mode (no Supabase): persist locally so the holding shows in the book.
          const feeInput = parseFloat(formData.brokerageFee);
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
              message: 'Could not save on this device. Check browser storage permissions and try again.',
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
      setErrors({});
      // Reset form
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
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="grid gap-2">
      <label className="grid gap-1 relative">
        <span className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Ticker</span>
        <div className="relative">
          <input
            className="h-8 w-full rounded-cell border border-line-strong bg-panel pl-8 pr-2 font-mono text-[13px] text-ink-title outline-none focus:border-blue-focus/50 focus:ring-1 focus:ring-blue-focus/30 transition-all"
            placeholder="Ticker"
            name="symbol"
            aria-invalid={Boolean(errors.symbol)}
            aria-describedby={errors.symbol ? 'add-holding-symbol-error' : undefined}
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
            required
          />
          <div className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2">
            <Search size={12} className="text-ink-dim" />
          </div>
        </div>

        {/* Suggestion list */}
        {errors.symbol && <FieldError id="add-holding-symbol-error" text={errors.symbol} />}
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
                    <span className="font-mono text-[11px] font-bold text-ink">{s.symbol}</span>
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
        <span className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Quantity</span>
        <input
          className="h-8 rounded-cell border border-line-strong bg-panel px-2 font-mono text-[13px] text-ink-title outline-none focus:border-blue-focus/50 focus:ring-1 focus:ring-blue-focus/30 transition-all"
          placeholder="Quantity"
          name="quantity"
          type="number"
          inputMode="decimal"
          step="any"
          value={formData.quantity}
          onChange={handleChange}
          aria-invalid={Boolean(errors.quantity)}
          aria-describedby={errors.quantity ? 'add-holding-quantity-error' : undefined}
        />
        {errors.quantity && <FieldError id="add-holding-quantity-error" text={errors.quantity} />}
      </label>
      <label className="grid gap-1">
        <span className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Average buy price</span>
        <input
          className="h-8 rounded-cell border border-line-strong bg-panel px-2 font-mono text-[13px] text-ink-title outline-none focus:border-blue-focus/50 focus:ring-1 focus:ring-blue-focus/30 transition-all"
          placeholder="Average buy price"
          name="averageBuyPrice"
          type="number"
          step="any"
          value={noCost ? '' : formData.averageBuyPrice}
          onChange={handleChange}
          disabled={noCost}
          inputMode="decimal"
          aria-invalid={Boolean(errors.averageBuyPrice)}
          aria-describedby={errors.averageBuyPrice ? 'add-holding-price-error' : undefined}
        />
        {errors.averageBuyPrice && <FieldError id="add-holding-price-error" text={errors.averageBuyPrice} />}
      </label>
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
      <label className="grid gap-1">
        <span className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Brokerage / fees</span>
        <input
          className="h-8 rounded-cell border border-line-strong bg-panel px-2 font-mono text-[13px] text-ink-title outline-none focus:border-blue-focus/50 focus:ring-1 focus:ring-blue-focus/30 transition-all"
          placeholder="Brokerage / fees"
          name="brokerageFee"
          type="number"
          inputMode="decimal"
          step="any"
          value={formData.brokerageFee}
          onChange={handleChange}
          aria-invalid={Boolean(errors.brokerageFee)}
          aria-describedby={errors.brokerageFee ? 'add-holding-fee-error' : undefined}
        />
        {errors.brokerageFee && <FieldError id="add-holding-fee-error" text={errors.brokerageFee} />}
      </label>
      <label className="grid gap-1">
        <span className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Purchase date</span>
        <input
          className="h-8 rounded-cell border border-line-strong bg-panel px-2 font-mono text-[13px] text-ink-title outline-none focus:border-blue-focus/50 focus:ring-1 focus:ring-blue-focus/30 transition-all"
          placeholder="Purchase date"
          name="purchaseDate"
          type="date"
          value={formData.purchaseDate}
          onChange={handleChange}
        />
      </label>
      <label className="grid gap-1">
        <span className="text-[10px] uppercase tracking-[0.14em] text-ink-3">Notes</span>
        <input
          className="h-8 rounded-cell border border-line-strong bg-panel px-2 font-mono text-[13px] text-ink-title outline-none focus:border-blue-focus/50 focus:ring-1 focus:ring-blue-focus/30 transition-all"
          placeholder="Notes"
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

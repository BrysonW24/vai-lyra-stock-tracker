'use client';

import { requestTickerLookup } from '@/lib/request-quote';
import { useEffect, useId, useState } from 'react';
import { compactFieldClass, fieldLabelClass } from '@/components/ScreenKitForms';
import { SuggestionNote } from '@/components/SuggestionNote';
import { useUniverseSearch } from '@/lib/use-universe-search';
import { TickerLogo } from '@/components/TickerLogo';

export interface MarketQuote {
  valid: boolean;
  symbol: string;
  name: string | null;
  price: number | null;
  currency: string | null;
  exchange: string | null;
  changePercent: number | null;
  /** ISO instant the price is from, when the source gives one. */
  asOf?: string | null;
  /** Exchange calendar day of a closing price that came with no instant. */
  sessionDate?: string;
  /** Who the price came from, as the reader is told. */
  source?: string;
  error?: string;
}

interface PaperTickerInputProps {
  symbol: string;
  quantity: number | null;
  quantityInput: string;
  quantityError?: string;
  onSymbolChange: (symbol: string) => void;
  onQuantityChange: (qty: string) => void;
  onQuoteResolved: (quote: MarketQuote | null) => void;
}

/**
 * Premium ticker input for the Paper Bot propose form.
 * Search + logo + live price card + animated order preview.
 */
export function PaperTickerInput({
  symbol,
  quantityInput,
  quantityError,
  onSymbolChange,
  onQuantityChange,
  onQuoteResolved,
}: PaperTickerInputProps) {
  const quantityErrorId = useId();
  const [input, setInput] = useState(symbol);
  const [focused, setFocused] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const query = input.trim().toUpperCase();
  const suggestions = useUniverseSearch(query);
  const showSuggestions = focused && query.length > 0 && suggestions.length > 0;

  useEffect(() => {
    let active = true;
    onQuoteResolved(null);
    setQuoteError(null);
    setActiveIdx(-1);
    setQuoteLoading(!!query);
    if (!query) return;
    const timer = setTimeout(async () => {
      try {
        const res = await requestTickerLookup(query);
        const data = (await res.json()) as MarketQuote;
        if (!active) return;
        if (data.valid) {
          onQuoteResolved(data);
          onSymbolChange(data.symbol);
          setInput(data.symbol);
        } else setQuoteError(data.error || `No market data for ${query}`);
      } catch {
        if (active) setQuoteError('Could not check the price, please try again.');
      } finally {
        if (active) setQuoteLoading(false);
      }
    }, 500);
    return () => { active = false; clearTimeout(timer); };
  }, [query, onQuoteResolved, onSymbolChange]);

  function pick(sym: string) {
    setInput(sym);
    onSymbolChange(sym);
    setFocused(false);
  }
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] gap-3">
        <label className={fieldLabelClass}>Ticker
          <input value={input} className={compactFieldClass} autoCapitalize="characters" spellCheck={false}
            onChange={e => { const next=e.target.value.toUpperCase();setInput(next);onSymbolChange(next); }}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            onKeyDown={e => {
              if (e.key === 'Escape') setFocused(false);
              if (!showSuggestions) return;
              if (e.key === 'ArrowDown') {e.preventDefault(); setActiveIdx(i => Math.min(i+1,suggestions.length-1,6));}
              if (e.key === 'ArrowUp') {e.preventDefault(); setActiveIdx(i => Math.max(-1,i-1));}
              if (e.key === 'Enter' && suggestions[activeIdx]) {e.preventDefault();pick(suggestions[activeIdx].symbol);}
            }}/>
        </label>
        <label className={fieldLabelClass}>Shares
          <input type="text" inputMode="numeric" value={quantityInput} aria-invalid={Boolean(quantityError)}
            aria-describedby={quantityError ? quantityErrorId : undefined} onChange={e => onQuantityChange(e.target.value)} className={compactFieldClass}/>
        </label>
      </div>
      {showSuggestions && <div className="divide-y divide-line">
        {suggestions.slice(0,7).map((s,i) => <button key={s.symbol} type="button" onMouseDown={e=>e.preventDefault()}
          onClick={() => pick(s.symbol)} className={`flex min-h-[44px] w-full items-center gap-2 text-left text-sub ${i===activeIdx?'bg-blue-tint':''}`}>
          <TickerLogo symbol={s.symbol} companyName={s.name} size={26} /><strong>{s.symbol}</strong><span>{s.name}</span><SuggestionNote stock={s}/>
        </button>)}
      </div>}
      {quantityError && <p id={quantityErrorId} role="alert" className="text-sub text-negative">{quantityError}</p>}
      <p className="text-sub text-ink-3" aria-live="polite">{quoteLoading ? 'Checking price…' : quoteError}</p>
    </div>
  );
}

'use client';
import { TAP } from '@/lib/tap';

import { useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { SuggestionNote } from '@/components/SuggestionNote';
import { useUniverseSearch } from '@/lib/use-universe-search';
import { captureInteraction } from '@/lib/twin/capture';
import { TickerLogo } from '@/components/TickerLogo';

/**
 * The hint has to fit the box (audit V4-012: it was cut to "Search a" at 375). Below Tailwind's
 * `sm` the header has room for two words; on the narrowest phones, for one.
 */
const PHONE = '(max-width: 639px)';
const NARROW = '(max-width: 359px)';
const LAPTOP = '(min-width: 1280px)';
type Room = 'narrow' | 'phone' | 'wide' | 'laptop';
const HINT = { narrow: 'Search', phone: 'Search ticker', wide: 'Search a ticker - e.g. NVDA' };
function onRoomChange(notify: () => void) {
  const queries = [PHONE, NARROW, LAPTOP].map((query) => window.matchMedia?.(query));
  queries.forEach((query) => query?.addEventListener('change', notify));
  return () => queries.forEach((query) => query?.removeEventListener('change', notify));
}
const room = (): Room =>
  window.matchMedia?.(NARROW).matches ? 'narrow' : window.matchMedia?.(PHONE).matches ? 'phone' : window.matchMedia?.(LAPTOP).matches ? 'laptop' : 'wide';

/**
 * Header ticker quick-search - a REAL control, not the old decorative "Search: NVDA" label
 * that looked interactive and did nothing (the 2026-07-27 audit V3 fix). Type a ticker, pick a
 * match, land on its detail page. Suggestions come from the scanned universe so the obvious
 * pick is one tap; an off-universe symbol still routes (the ticker page owns the honest
 * "not scanned yet" state rather than a bare 404).
 */
export function TickerQuickSearch({ daily = false }: { daily?: boolean } = {}) {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  // The server renders the desktop hint; a phone swaps to its own as it hydrates.
  const size = useSyncExternalStore<Room>(onRoomChange, room, () => 'wide');
  const hint = size === 'laptop' ? (daily ? HINT.phone : HINT.wide) : HINT[size];

  const query = value.trim();
  const suggestions = useUniverseSearch(query, 6);
  const showSuggestions = focused && query.length > 0 && suggestions.length > 0;

  /** Return on "PALO" means Palo Alto Networks, not a ticker called PALO. */
  function typedPick(text: string): string {
    const [first] = suggestions;
    const named = first && text.length >= 3 && first.name.toUpperCase().startsWith(text.toUpperCase());
    return named ? first.symbol : text;
  }

  function go(symbol: string) {
    const clean = symbol
      .trim()
      .toUpperCase()
      .replace(/^\$/, '')
      .replace(/^ASX:(.+)$/i, (_, code: string) => `${code.replace(/\.(AX|ASX)$/i, '')}.AX`)
      .replace(/\.ASX$/i, '.AX')
      .replace(/\.(US|NYSE|NASDAQ)$/i, '');
    if (!clean) return;
    setValue('');
    setFocused(false);
    setActiveIdx(-1);
    inputRef.current?.blur();
    captureInteraction({ eventType: 'ticker_search', entityType: 'ticker', entityId: clean });
    router.push(`/tickers/${clean}`);
  }

  // Never squeezed to nothing: at 768 the header left this 1px wide (row 641).
  return (
    <div className={`relative flex min-w-0 flex-1 items-center sm:min-w-[8rem] md:min-w-[10rem] lg:max-w-[380px] ${daily ? 'xl:max-w-[420px]' : ''}`}>
      {/* A label, so a press on the icon or the padding lands in the field: the whole box is the target. */}
      <label className={`flex w-full cursor-text items-center gap-1.5 rounded-cell border border-line-strong bg-panel px-2.5 py-1.5 max-sm:h-11 max-sm:gap-[8px] max-sm:rounded-control max-sm:border-0 max-sm:px-[12px] max-sm:py-0 max-sm:ring-1 max-sm:ring-inset max-sm:ring-line-strong max-sm:focus-within:ring-blue-focus [@media(pointer:coarse)]:py-0 focus-within:border-blue-focus focus-within:ring-1 focus-within:ring-blue-focus transition-all ${daily ? 'xl:h-11 xl:gap-[8px] xl:rounded-control xl:px-[12px]' : ''}`}>
        <Search size={16} strokeWidth={1.75} className={`shrink-0 text-ink-3 sm:size-[14px] ${daily ? 'xl:size-4' : ''}`} />
        <input
          ref={inputRef}
          type="text"
          inputMode="search"
          autoComplete="off"
          aria-label="Search a ticker"
          placeholder={hint}
          value={value}
          onChange={(e) => {
            setValue(e.target.value.toUpperCase());
            setActiveIdx(-1);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() =>
            // A press on the box's own padding leaves the field and comes straight back: keep the list up for that.
            window.setTimeout(() => {
              if (document.activeElement !== inputRef.current) setFocused(false);
            }, 150)
          }
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' && showSuggestions) {
              e.preventDefault();
              setActiveIdx((i) => Math.min(i + 1, suggestions.length - 1));
            } else if (e.key === 'ArrowUp' && showSuggestions) {
              e.preventDefault();
              setActiveIdx((i) => Math.max(i - 1, -1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (showSuggestions && activeIdx >= 0) go(suggestions[activeIdx].symbol);
              else if (query.length > 0) go(typedPick(query));
            } else if (e.key === 'Escape') {
              setFocused(false);
              inputRef.current?.blur();
            }
          }}
          className={`min-w-0 flex-1 bg-transparent text-xs text-ink-title placeholder:text-ink-3 ${daily ? 'xl:text-body xl:placeholder:text-body' : ''} max-sm:text-body max-sm:placeholder:text-body outline-none ${TAP}`}
        />
      </label>

      {showSuggestions && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-panel border border-line-strong bg-well shadow-[0_10px_30px_rgba(0,0,0,0.8)]">
          {suggestions.map((s, i) => (
            <button
              key={s.symbol}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                go(s.symbol);
              }}
              onMouseEnter={() => setActiveIdx(i)}
              className={`flex min-h-[44px] w-full items-center gap-2 px-2.5 py-1.5 text-left transition-colors ${
                i === activeIdx ? 'bg-blue-tint' : 'hover:bg-panel'
              }`}
            >
              <TickerLogo symbol={s.symbol} companyName={s.name} size={20} />
              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                <span className="font-mono text-[12px] font-bold text-ink">{s.symbol}</span>
                <span className="truncate text-xs text-ink-3">{s.name}</span>
                <SuggestionNote stock={s} />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

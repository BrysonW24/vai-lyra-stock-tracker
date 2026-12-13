'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { MarketUniverseSelection } from '@/lib/onboarding';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { PILOT_OPENING } from '@/lib/pilot';
import { SOLO_SCORED } from '@/lib/onboarding';
import { scanCoverageText } from '@/lib/scan-coverage';
import type { ScannerRun } from '@/types/scanner';

/** The stored categories of the scanned names (stock_tickers.category), as a reader sees them. */
const CATEGORY_LABELS: Record<string, string> = {
  mega_cap_platform: 'Mega-cap platforms',
  semiconductor: 'Semiconductors',
  ai_infrastructure: 'AI infrastructure',
  cloud_data: 'Cloud & data',
  enterprise_software: 'Enterprise software',
  software: 'Software',
  cybersecurity: 'Cybersecurity',
  consumer_internet: 'Consumer internet',
  fintech_tech: 'Fintech technology',
  small_cap_emergence: 'Emerging small caps',
};

// Lyra brand gradient sampled across the sector grid: blue -> cyan -> green ->
// yellow -> orange, so the coverage reads as one gradient sweep. Artistic gradient
// (allowed per TOKENS.md); its anchor stops are the token values of blue-focus,
// positive and accent, with two interpolated midpoints. Numeric RGB is required
// for the runtime rgba() interpolation below.
const GRAD_STOPS: { p: number; c: [number, number, number] }[] = [
  { p: 0, c: [96, 165, 250] },
  { p: 0.25, c: [79, 209, 217] },
  { p: 0.5, c: [67, 209, 139] },
  { p: 0.75, c: [255, 206, 138] },
  { p: 1, c: [243, 163, 58] },
];

function gradientRGB(t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t));
  for (let i = 1; i < GRAD_STOPS.length; i++) {
    const a = GRAD_STOPS[i - 1];
    const b = GRAD_STOPS[i];
    if (x <= b.p) {
      const f = (x - a.p) / (b.p - a.p);
      return [
        Math.round(a.c[0] + (b.c[0] - a.c[0]) * f),
        Math.round(a.c[1] + (b.c[1] - a.c[1]) * f),
        Math.round(a.c[2] + (b.c[2] - a.c[2]) * f),
      ];
    }
  }
  return GRAD_STOPS[GRAD_STOPS.length - 1].c;
}

interface MarketUniverseSelectorProps {
  selection: MarketUniverseSelection;
  onChange: (selection: MarketUniverseSelection) => void;
  onNext: () => void;
}

/**
 * "Your market universe" - a read-only statement, not a choice. Lyra's hourly scan
 * covers a fixed ~100-name US (NASDAQ/NYSE) universe - no ASX rows, no ETFs
 * (workers/stock_scanner/universe.py; the old "US + ASX equities and ETFs" copy
 * overclaimed coverage, 2026-08-14 audit). The names the user actually cares about
 * are captured in the portfolio + watchlist steps (any ticker, fetched live on demand).
 */
export function MarketUniverseSelector({ onNext }: MarketUniverseSelectorProps) {
  // The hourly scan belongs to account deployments; Solo scores a few names from daily bars.
  const solo = !isSupabaseConfigured();
  // The count the ticker page states. No figure is shown until it arrives; null means it cannot be read.
  const [count, setCount] = useState<number | null | undefined>(undefined);
  const [byCategory, setByCategory] = useState<Record<string, number> | null>(null);
  const [coverage, setCoverage] = useState<ScannerRun['coverage'] | null>(null);
  useEffect(() => {
    if (solo) return;
    let live = true;
    fetch('/api/names-scored')
      .then((res) => res.json())
      .then((body: { count?: number | null; categories?: Record<string, number> | null; coverage?: ScannerRun['coverage'] | null }) => {
        if (!live) return;
        setCount(body.count ?? null);
        setByCategory(body.categories ?? null);
        setCoverage(body.coverage ?? null);
      })
      .catch(() => live && setCount(null));
    return () => {
      live = false;
    };
  }, [solo]);
  // Read with the total, so the tiles add up to it. A category with no label is counted under Other.
  // No sector is named until the read returns it. Solo has no read, so it names none.
  const counted = new Map<string, number>();
  for (const [category, names] of Object.entries(byCategory ?? {})) {
    const label = CATEGORY_LABELS[category] ?? 'Other';
    counted.set(label, (counted.get(label) ?? 0) + names);
  }
  const tiles = [...Object.values(CATEGORY_LABELS), 'Other'].filter((label) => counted.has(label));
  // Other holds names with no sector label, so it is a tile but not a sector.
  const sectors = tiles.filter((label) => label !== 'Other').length;

  return (
    <div data-setup-form className="space-y-4">
      <p className="text-[12px] leading-snug text-ink-2">
        {PILOT_OPENING}{' '}
        {solo
          ? `Without an account, Lyra scores ${SOLO_SCORED}; others show price only. The account scan covers more US names across sectors.`
          : `Lyra scans US (NASDAQ/NYSE) names about twice an hour. ${scanCoverageText(coverage)}${sectors && byCategory ? ` The current scored names span ${sectors} sector${sectors === 1 ? '' : 's'}.` : ''}`}{' '}
        Next you&apos;ll add the names that are actually yours - any ticker, US or ASX, priced live on demand.
      </p>

      {byCategory && (
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-3">Sectors covered</h3>
            <span className="font-mono text-[10px] text-ink-3">{sectors} sectors · always on</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {tiles.map((label, i) => {
              const names = counted.get(label);
              const [r, g, b] = gradientRGB(tiles.length > 1 ? i / (tiles.length - 1) : 0);
              return (
                <div
                  key={label}
                  title={`${label} · ${names} names`}
                  // The sweep colour is the lettering in the dark theme only: on the light ground it is
                  // too pale to read, so there the border and tint carry it and the text is theme ink.
                  className="flex items-center justify-between gap-2 rounded-cell border px-2.5 py-1.5 text-[rgb(var(--tile))] [[data-theme=light]_&]:text-ink"
                  style={{
                    ...({ '--tile': `${r} ${g} ${b}` } as CSSProperties),
                    borderColor: `rgba(${r}, ${g}, ${b}, 0.4)`,
                    backgroundColor: `rgba(${r}, ${g}, ${b}, 0.08)`,
                  }}
                >
                  <span className="truncate text-[12px] font-medium leading-tight">{label}</span>
                  <span className="shrink-0 font-mono text-[11px] opacity-80 [[data-theme=light]_&]:opacity-70">{names}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {!solo && !byCategory && (
        // Holds the tiles' space, so nothing below moves under a thumb when the read lands. Names no sector.
        <div className="relative" data-holds-tiles>
          <div aria-hidden className={count === null ? 'invisible' : undefined}>
            <div className="mb-2 text-[10px]">&nbsp;</div>
            <div className="grid grid-cols-2 gap-1.5">
              {Array.from({ length: 10 }, (_, i) => (
                <div key={i} className="rounded-cell border border-line px-2.5 py-1.5 font-mono text-[11px]">&nbsp;</div>
              ))}
            </div>
          </div>
          {count === null && (
            <p className="absolute inset-0 flex items-center justify-center rounded-cell border border-line text-[12px] text-ink-3">Data unavailable</p>
          )}
        </div>
      )}

      <p className="text-[11px] leading-snug text-ink-dim">
        <span className="font-semibold text-ink-3">How it works:</span>{' '}
        {solo
          ? 'Names outside the few Solo scores - your holdings or watchlist, US or ASX - get a live price only, with no signal or alert.'
          : `${byCategory ? 'The sectors above are' : 'US names are'} scanned about twice an hour out of the box. Anything else you add - your holdings or watchlist, US or ASX - is priced live on demand, not scanned on that schedule.`}
      </p>

      <button
        data-setup-primary
        onClick={onNext}
        className="min-h-[44px] w-full rounded-cell bg-[image:var(--lyra-cta-gradient)] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_-10px_rgba(67,209,139,0.55)] transition hover:brightness-110"
      >
        Continue
      </button>
    </div>
  );
}

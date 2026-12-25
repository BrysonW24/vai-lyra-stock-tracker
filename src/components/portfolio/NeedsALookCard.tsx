'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ListCard } from '@/components/ScreenKit';
import { NextStepRow } from '@/components/ScreenKitCards';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';
import { rangeFor, type ClosesBySymbol } from '@/lib/portfolio-lines';
import { needsALook, type LookInput } from '@/lib/portfolio-look';
import { holdingsKey } from '@/lib/request-holding-actions';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { requestPortfolioFrame } from '@/lib/request-portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

const KEPT = 'lyra.look.height';
/** The holdings as a number, so their names are not written to storage a second time. */
const mark = (held: string) => [...held].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) | 0, 7);

/** The height the card had the last time these holdings were read at this width, in this tab. */
function keptHeight(held: string): number | null {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(KEPT) ?? 'null') as { mark?: unknown; width?: unknown; height?: unknown } | null;
    return kept && kept.mark === mark(held) && kept.width === window.innerWidth && typeof kept.height === 'number' && kept.height > 0 ? kept.height : null;
  } catch {
    return null;
  }
}

function keepHeight(held: string, height: number): void {
  try {
    // Nothing drawn: the room held for an earlier answer is no longer its height.
    if (!(height > 0)) return window.sessionStorage.removeItem(KEPT);
    window.sessionStorage.setItem(KEPT, JSON.stringify({ mark: mark(held), width: window.innerWidth, height }));
  } catch {
    // Storage is off: the card is read again next time with no room held.
  }
}

/**
 * "Needs a look" on Portfolio (portfolio-v3.html, frame 1d): facts about the holdings, each with Open. What it says
 * is worked out in lib/portfolio-look, from the rules Home's Next for you uses. There is no "Not now": a fact stays
 * until it stops being true.
 *
 * While the month's prices are read it says so in words, and nothing of the holdings: a fall over the month goes
 * between the other rows, so a row said early could be pushed out. Its height once read is kept for this tab, so the
 * next time these holdings are read at this width the card takes that room from the start and the page under it holds still.
 */
export function NeedsALookCard({ holdings, calendar, reader, onDevice, hrefOf, onOpen, onRest }: Pick<LookInput, 'holdings' | 'calendar' | 'reader'> & {
  /** Solo or a visitor: the risk answer that sets the loss line is kept in this browser. */
  onDevice: boolean;
  /** The page a holding opens, or undefined when it has none. */
  hrefOf: (holding: PortfolioHolding) => string | undefined;
  /** On a phone a holding opens on this page instead. */
  onOpen?: (holding: PortfolioHolding) => void;
  /** Goes to the list, for a holding with no page of its own. */
  onRest: () => void;
}) {
  const held = holdingsKey(holdings);
  const [read, setRead] = useState<{ held: string; closes: ClosesBySymbol | null; indices: LookInput['indices']; riskComfort?: string | null } | null>(null);
  useEffect(() => {
    if (!held) return undefined;
    let live = true;
    // The charts above ask for the same prices, so the answer is shared. All of it before anything is said.
    Promise.all([requestHoldingCloses(held, rangeFor('1M')), requestPortfolioFrame()]).then(([closes, market]) => {
      if (live) setRead({ held, closes, indices: market?.indices ?? null, riskComfort: onDevice ? loadOnboardingSummary()?.riskComfort : undefined });
    });
    return () => {
      live = false;
    };
  }, [held, onDevice]);

  const reading = read?.held !== held;
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<number | null>(null);
  // Before the first paint: the room the answer took last time while reading, and the answer's own height once read.
  useLayoutEffect(() => {
    if (!held) return;
    if (reading) setRoom(keptHeight(held));
    else keepHeight(held, box.current?.offsetHeight ?? 0);
  }, [held, reading]);

  if (holdings.length === 0) return null;
  if (reading) {
    return (
      <div ref={box} data-look-room className="grid" style={room ? { minHeight: room } : undefined}>
        <ListCard title="Needs a look">
          <li aria-busy="true" className="py-[12px] text-small text-ink-2">Reading the month&apos;s prices</li>
        </ListCard>
      </div>
    );
  }
  const look = needsALook({ holdings, calendar, closes: read.closes, indices: read.indices, reader: { ...reader, riskComfort: reader.riskComfort ?? read.riskComfort } });
  if (!look || (look.rows.length === 0 && !look.quiet && look.notes.length === 0)) return null;
  const actionFor = (symbol: string) => {
    const holding = holdings.find((row) => row.symbol === symbol)!;
    const href = hrefOf(holding);
    // The button shows "Open", as drawn, and says its holding aloud.
    const words = { label: 'Open', about: symbol };
    if (onOpen) return { ...words, onClick: () => onOpen(holding) };
    return href ? { ...words, href, prefetch: false } : { ...words, onClick: onRest };
  };
  return (
    <div ref={box} data-look-room className="grid">
      <ListCard title="Needs a look" foot={look.notes.length ? look.notes : undefined}>
        {look.rows.map((row) => <NextStepRow key={row.key} kind={row.kind} fact={row.text} second={row.detail} action={actionFor(row.symbol)} />)}
        {look.quiet ? <li className="py-[12px] text-small text-ink-2">{look.quiet}</li> : null}
      </ListCard>
    </div>
  );
}

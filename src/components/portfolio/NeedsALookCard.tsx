'use client';

import { useEffect, useState } from 'react';
import { SKELETON } from '@/components/phone/Figure';
import { ListCard } from '@/components/ScreenKit';
import { NextStepRow } from '@/components/ScreenKitCards';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';
import { rangeFor, type ClosesBySymbol } from '@/lib/portfolio-lines';
import { needsALook, type LookInput } from '@/lib/portfolio-look';
import { holdingsKey } from '@/lib/request-holding-actions';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { requestPortfolioFrame } from '@/lib/request-portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

/**
 * "Needs a look" on Portfolio (portfolio-v3.html, frame 1d): facts about the holdings, each with Open. What it says
 * is worked out in lib/portfolio-look, from the rules Home's Next for you uses. There is no "Not now": a fact stays
 * until it stops being true.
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

  if (holdings.length === 0) return null;
  if (read?.held !== held) {
    return (
      <ListCard title="Needs a look">
        <li aria-busy="true" className="py-[12px]">
          <span data-skeleton className={`block h-[44px] ${SKELETON}`} />
          <span className="sr-only">Reading the month&apos;s prices</span>
        </li>
      </ListCard>
    );
  }
  const look = needsALook({ holdings, calendar, closes: read.closes, indices: read.indices, reader: { ...reader, riskComfort: reader.riskComfort ?? read.riskComfort } });
  if (!look || (look.rows.length === 0 && !look.quiet && look.notes.length === 0)) return null;
  const actionFor = (symbol: string) => {
    const holding = holdings.find((row) => row.symbol === symbol)!;
    const href = hrefOf(holding);
    // Three rows with one word would read as three of the same button, so each names its holding, as Home's do.
    const label = `Open ${symbol}`;
    if (onOpen) return { label, onClick: () => onOpen(holding) };
    return href ? { label, href, prefetch: false } : { label, onClick: onRest };
  };
  return (
    <ListCard title="Needs a look" foot={look.notes.length ? look.notes : undefined}>
      {look.rows.map((row) => <NextStepRow key={row.key} kind={row.kind} fact={row.text} second={row.detail} action={actionFor(row.symbol)} />)}
      {look.quiet ? <li className="py-[12px] text-small text-ink-2">{look.quiet}</li> : null}
    </ListCard>
  );
}

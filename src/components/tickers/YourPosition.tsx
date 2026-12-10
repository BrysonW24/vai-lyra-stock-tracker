'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatCurrency } from '@/lib/format';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';

export interface HeldFact {
  shares: number;
  averagePrice: number;
}
export interface RuleFact {
  /** The score the reader asked to be told about. */
  scoreAt: number | null;
  /** The price level the reader typed, when there is one. */
  priceAt: number | null;
}

/** Pure: fold a symbol's lots into one line of facts, or null when none are held. */
export function foldHolding(lots: { symbol: string; quantity: number; averagePrice: number }[], symbol: string): HeldFact | null {
  const mine = lots.filter((l) => l.symbol.toUpperCase() === symbol.toUpperCase() && l.quantity > 0);
  if (mine.length === 0) return null;
  const shares = mine.reduce((n, l) => n + l.quantity, 0);
  const cost = mine.reduce((n, l) => n + l.quantity * l.averagePrice, 0);
  return { shares, averagePrice: shares > 0 ? cost / shares : 0 };
}

/** Pure: the words on the page. Both parts link to the screen where the reader changes them. */
export function positionWords(held: HeldFact | null, rule: RuleFact | null, score: number): { held?: string; rule?: string } {
  const out: { held?: string; rule?: string } = {};
  if (held) {
    const n = Number.isInteger(held.shares) ? String(held.shares) : held.shares.toFixed(4).replace(/0+$/, '');
    out.held = `You hold ${n} ${held.shares === 1 ? 'share' : 'shares'}${held.averagePrice > 0 ? ` at an average of ${formatCurrency(held.averagePrice)}` : ''}.`;
  }
  if (rule && (rule.scoreAt !== null || rule.priceAt !== null)) {
    const parts: string[] = [];
    if (rule.scoreAt !== null) parts.push(`a score of ${rule.scoreAt} or more${score >= rule.scoreAt ? ` (met: it reads ${score} now)` : ` (it reads ${score} now)`}`);
    if (rule.priceAt !== null) parts.push(`a price at or below ${formatCurrency(rule.priceAt)}`);
    out.rule = `Your watch rule: tell me at ${parts.join(' or ')}.`;
  }
  return out;
}

interface Props {
  symbol: string;
  score: number;
  solo: boolean;
  /** Account mode: the rows the server already read for this reader. */
  serverHeld?: HeldFact | null;
  serverRule?: RuleFact | null;
}

/** Row 574: a stock page says, and links to, a holding or watch rule the reader already has on it. */
export function YourPosition({ symbol, score, solo, serverHeld = null, serverRule = null }: Props) {
  const [held, setHeld] = useState<HeldFact | null>(serverHeld);
  const [rule, setRule] = useState<RuleFact | null>(serverRule);

  useEffect(() => {
    if (!solo) return;
    const read = () => {
      setHeld(foldHolding(loadLocalHoldings().map((h) => ({ symbol: h.symbol, quantity: h.quantity, averagePrice: h.averageBuyPrice })), symbol));
      const w = loadLocalWatchlist().find((x) => x.symbol.toUpperCase() === symbol.toUpperCase());
      setRule(w ? { scoreAt: w.targetSignalScore ?? null, priceAt: w.targetBuyPrice ?? null } : null);
    };
    read();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, read);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, read);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, read);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, read);
    };
  }, [solo, symbol]);

  const words = positionWords(held, rule, score);
  if (!words.held && !words.rule) return null;
  return (
    <div className="mt-2 space-y-0.5 text-[13px] leading-5 text-ink-2" data-testid="your-position">
      {words.held && (
        <p>
          {words.held}{' '}
          <Link href="/portfolio" className="font-semibold text-accent underline underline-offset-2">Open your portfolio</Link>
        </p>
      )}
      {words.rule && (
        <p>
          {words.rule}{' '}
          <Link href="/watchlist" className="font-semibold text-accent underline underline-offset-2">Open your watchlist</Link>
        </p>
      )}
    </div>
  );
}

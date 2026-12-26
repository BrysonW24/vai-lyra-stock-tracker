import { useEffect, useMemo, useState } from 'react';
import { dayMove } from '@/lib/day-move';
import { dayOfMove, moveSession } from '@/lib/home-words';
import { buildLocalPortfolioHoldings, type LocalQuotes } from '@/lib/local-dashboard';
import type { LocalHolding } from '@/lib/local-portfolio';
import type { OnboardingState } from '@/lib/onboarding';
import { isPriced } from '@/lib/portfolio-totals';
import { readHoldings } from '@/lib/use-solo-quotes';
import type { PortfolioHolding } from '@/types/scanner';

type Read = { rows: PortfolioHolding[]; quotes: LocalQuotes };

/** Setup's holdings as a book keeps them. One with no share count yet is not a holding. */
export const lotsOf = (portfolio: OnboardingState['portfolio']): LocalHolding[] =>
  portfolio.flatMap(({ symbol, quantity, averageBuyPrice, brokerageFee, purchaseDate }) =>
    quantity && quantity > 0 ? [{ symbol, quantity, averageBuyPrice: averageBuyPrice ?? 0, brokerageFee, purchaseDate }] : []);

/** Those holdings with their prices, read by share code. Null while they are read. */
export function useHoldingRows(lots: LocalHolding[]): Read | null {
  const key = JSON.stringify(lots);
  const [read, setRead] = useState<(Read & { key: string }) | null>(null);
  useEffect(() => {
    let live = true;
    const asked = JSON.parse(key) as LocalHolding[];
    readHoldings(asked)
      // Nothing came back, so each one shows as having no price.
      .catch((): Read => ({ rows: buildLocalPortfolioHoldings(asked, [], {}), quotes: {} }))
      .then((found) => {
        if (live) setRead({ key, ...found });
      });
    return () => {
      live = false;
    };
  }, [key]);
  return read?.key === key ? read : null;
}

/** What the small charts ask about a day's move, answered from the prices just read. */
export function useMoves(quotes: LocalQuotes | undefined) {
  return useMemo(() => {
    const move = (row: PortfolioHolding) => dayMove(row.symbol, { quote: quotes?.[row.symbol], holding: row });
    const source = (row: PortfolioHolding) => move(row)?.day ?? { symbol: row.symbol, sessionDate: row.priceSessionDate, asOf: row.priceAsOf };
    return {
      moveOf: (row: PortfolioHolding) => (row.retired || row.splitCheck || row.splitUnclear || !isPriced(row) ? null : (move(row)?.pct ?? null)),
      whenOf: (row: PortfolioHolding) => dayOfMove(source(row)),
      pricedOn: (row: PortfolioHolding) => moveSession(source(row)),
    };
  }, [quotes]);
}

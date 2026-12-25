'use client';

import { StatTiles } from '@/components/ScreenKitCards';
import { useHoldingActions } from '@/components/portfolio/DividendsPanel';
import { bookDividends, figureTiles, worthWhen, type DayFigure } from '@/lib/portfolio-figures';
import { convert, currencyOf, isPriced, splitUnresolved, uniqueNames, type FxRates } from '@/lib/portfolio-totals';
import { priceStampOf } from '@/lib/price-as-of';
import type { PortfolioHolding } from '@/types/scanner';

/** The figures that lead Portfolio, over the chart against the index: what it is worth, the day's move, and a year of dividends. */
export function BookFigures({
  holdings,
  worth,
  days,
  fx,
  account,
  dividends,
  sample = false,
}: {
  holdings: PortfolioHolding[];
  worth: Array<{ currency: string; value: number }>;
  days: DayFigure[];
  /** The rate the total was worked out with. */
  fx: FxRates | null;
  account: boolean;
  /** False where dividends are not read: then the page says nothing of them. */
  dividends: boolean;
  /** Nobody holds the sample, so it is never told "you hold". */
  sample?: boolean;
}) {
  const actions = useHoldingActions(dividends ? holdings : [], account);
  const inOne = worth.length === 1;
  // A holding with no price may be the only one in its currency: no total, but its dividends must not go unsaid.
  const others = inOne ? [] : uniqueNames(holdings.filter((holding) => !worth.some(({ currency }) => currency === currencyOf(holding))));
  const paid = !dividends || worth.length === 0 ? undefined
    : actions === 'loading' ? ('reading' as const)
    : actions === null ? null
    : [
        ...worth.map(({ currency }) => {
          const held = inOne ? holdings : holdings.filter((holding) => currencyOf(holding) === currency);
          return bookDividends(held, actions, currency, (amount, from) => convert(amount, from, currency, inOne ? fx : null));
        }),
        ...(others.length ? [{ currency: '', money: 0, read: 0, of: others.length, leftOut: others }] : []),
      ];
  const countUnclear = holdings.length > 0 && holdings.every(splitUnresolved);
  // Only the prices inside a total date it.
  const dated = worth.map((total) => ({
    ...total,
    when: worthWhen(holdings.filter((holding) => isPriced(holding) && (inOne || currencyOf(holding) === total.currency)).map(priceStampOf)),
  }));
  const { tiles, notes } = figureTiles({ worth: dated, countUnclear, days, dividends: paid, sample });
  return (
    <>
      {tiles.length > 0 && <StatTiles tiles={tiles} />}
      {notes.map((note) => <p key={note} className="mt-2 px-1 text-small text-ink-2">{note}</p>)}
    </>
  );
}

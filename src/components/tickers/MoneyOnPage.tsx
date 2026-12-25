import { cache } from 'react';
import { tradingCurrency } from '@/lib/fx';
import { readCompanyMoney, type CompanyMoney } from '@/lib/sec/read';
import { CompanyCard } from './CompanyCard';
import { CompanyMoneyCard } from './CompanyMoney';
import { readDividendRow, type PagePrice } from './dividend-row';
import { SalesStepsCard } from './SalesSteps';

/**
 * One page view asks for a company's accounts once: the phone's place for the card, the laptop's and the source line
 * all use this. Null for a name whose accounts the SEC does not hold, which has no card (ticker-v3.html, frame 4b).
 */
export const readMoneyOnce = cache(async (symbol: string): Promise<CompanyMoney | null> => {
  if (tradingCurrency(symbol) !== 'USD') return null;
  try {
    const read = await readCompanyMoney(symbol);
    return read.state === 'elsewhere' ? null : read;
  } catch {
    return { state: 'failed', symbol };
  }
});

/** What the card's place shows while the accounts are read (ticker-v3.html, frame 5). */
export function MoneyLoading() {
  return (
    <CompanyCard title="How it makes money" busy>
      {['w-full', 'w-3/4', 'w-1/2'].map((width) => (
        <span key={width} aria-hidden className={`block h-[14px] ${width} rounded-control bg-well`} />
      ))}
    </CompanyCard>
  );
}

/** "How it makes money" on the stock page, and under it what the company keeps from each $1 of sales, from the same accounts. */
export async function MoneyOnPage({ symbol, price }: { symbol: string; /** The page's own price, for the dividend row. */ price?: PagePrice }) {
  const [read, dividend] = await Promise.all([readMoneyOnce(symbol), price && tradingCurrency(symbol) === 'USD' ? readDividendRow(price) : undefined]);
  if (!read) return null;
  return (
    <div className="grid min-w-0 gap-[12px]">
      <CompanyMoneyCard read={read} dividend={dividend} />
      <SalesStepsCard read={read} />
    </div>
  );
}

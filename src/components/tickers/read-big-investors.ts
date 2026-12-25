import { cache } from 'react';
import { bigInvestorRows, type BigInvestorRow } from './big-investors';
import { tradingCurrency } from '@/lib/fx';
import { getInvestorsRead } from '@/lib/investor-filings';

export interface BigInvestorsRead {
  rows: BigInvestorRow[];
  /** The filings could not be read, so no row says nothing about who holds the company. */
  failed: boolean;
}

/** Read once a page view. The filings are read whole, so the company's name goes nowhere. US companies only. */
export const readBigInvestors = cache(async (symbol: string): Promise<BigInvestorsRead> => {
  if (tradingCurrency(symbol) !== 'USD') return { rows: [], failed: false };
  try {
    const { investors, failed } = await getInvestorsRead();
    return { rows: failed ? [] : bigInvestorRows(investors, symbol, new Date()), failed };
  } catch {
    return { rows: [], failed: true };
  }
});

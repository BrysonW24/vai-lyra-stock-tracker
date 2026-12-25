/**
 * Every sale Lyra knows of, for the one return on Portfolio: an account's from its own saved sales, and a book kept on
 * this device from this device's trade log. Both are counted by `everySale`, so no sale is worked out a second way.
 */
import { localDayIso } from '@/lib/local-day';
import { loadLocalHoldings } from '@/lib/local-portfolio';
import { loadLocalTradeLogs } from '@/lib/local-trades';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import { deviceTimezone } from '@/lib/timezone';
import { everySale } from '@/lib/true-return/sold-lots';
import type { SoldShares } from '@/lib/true-return/sold-shares';

export interface SoldRead {
  /** The shares sold: their dividends and splits are read beside those still held. */
  symbols: string[];
  /** The sales, once those are read. */
  shares: (actions: ActionsBySymbol | null) => SoldShares;
}

function onThisDevice(): SoldRead {
  const logs = loadLocalTradeLogs();
  const sells = logs.filter(({ status, side }) => status === 'applied' && side === 'sell');
  return {
    symbols: [...new Set(sells.map(({ symbol }) => symbol))],
    // A read that failed is one without the share in it: null would say it is still being read.
    shares: (actions) => everySale(logs, loadLocalHoldings(), [], actions ?? {}, localDayIso(new Date(), deviceTimezone()), deviceTimezone()),
  };
}

/** Null when an account's sales could not all be read, which is never "no sales". */
export async function readSold(account: boolean): Promise<SoldRead | null> {
  if (!account) return onThisDevice();
  try {
    const response = await fetch('/api/portfolio/sold', { cache: 'no-store' });
    const body = (await response.json()) as { ok?: boolean; sold?: SoldShares };
    const sold = body.sold;
    if (!response.ok || !body.ok || !sold || !Array.isArray(sold.parcels) || !Array.isArray(sold.leftOut)) return null;
    return { symbols: [...new Set([...sold.parcels, ...sold.leftOut].map(({ symbol }) => symbol))], shares: () => sold };
  } catch {
    return null;
  }
}

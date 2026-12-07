/**
 * The no-account book as it is sent with a chat question: counted in today's shares, in the browser,
 * so a purchase date never leaves the device. Only ticker symbols are used to ask for splits.
 */
import { requestHoldingActions, holdingsKey, type ActionsBySymbol } from '@/lib/request-holding-actions';
import { requestTickerLookup } from '@/lib/request-quote';
import { readAcrossSplits, type SplitDoubt } from '@/lib/ai/split-reading';
import type { LocalHolding } from '@/lib/local-portfolio';

const BUDGET_MS = 3_000;
/** A saved scan price this close to a split may still be an old-share price. */
const RECENT_MS = 7 * 86_400_000;
/** As holding-splits.ts: an undated record is judged against splits this recent and this large. */
const YEAR_MS = 365 * 86_400_000;
const SMALL = Math.log(1.25);

export interface SentHolding {
  symbol: string;
  quantity: number;
  averageBuyPrice: number;
  split?: Exclude<SplitDoubt, 'converted'>;
}

async function priceOf(symbol: string): Promise<number | null> {
  try {
    const body = (await (await requestTickerLookup(symbol)).json()) as { price?: number | null };
    return typeof body.price === 'number' ? body.price : null;
  } catch {
    return null;
  }
}

export async function soloHoldingsForModel(held: LocalHolding[], nowMs: number = Date.now()): Promise<SentHolding[]> {
  if (!held.length) return [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), BUDGET_MS);
  });
  const actions: ActionsBySymbol | null = await Promise.race([requestHoldingActions(holdingsKey(held)).catch(() => null), late]).finally(() => clearTimeout(timer));
  const today = new Date(nowMs).toISOString().slice(0, 10);

  return Promise.all(
    held.map(async ({ symbol, quantity, averageBuyPrice, purchaseDate }): Promise<SentHolding> => {
      // A name the split read was not asked about (a retired one, which has no price either) stays as typed.
      if (actions && !(symbol in actions)) return { symbol, quantity, averageBuyPrice };
      const known = actions?.[symbol];
      // With no purchase date, only today's price can say whether the record is in old shares.
      const price = known?.splits.length && !purchaseDate ? await priceOf(symbol) : null;
      const read = readAcrossSplits({ quantity, averagePrice: averageBuyPrice, purchaseDate }, known, today, price);
      const recent = read.lastSplit !== undefined && nowMs - Date.parse(read.lastSplit) <= RECENT_MS;
      // No date and no price: a record in old shares cannot be told from one in new shares.
      const unjudged = !purchaseDate && price === null && (known?.splits ?? []).some((event) => event.date <= today && nowMs - Date.parse(event.date) <= YEAR_MS && Math.abs(Math.log(event.factor)) > SMALL);
      const split = recent || unjudged ? 'unchecked' : read.split === 'converted' ? undefined : read.split;
      return { symbol, quantity: read.quantity, averageBuyPrice: read.averagePrice, ...(split ? { split } : {}) };
    }),
  );
}

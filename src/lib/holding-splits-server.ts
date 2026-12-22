/** The account book, read across share splits before any screen or answer uses it. */
import { holdingSplit, holdingSplitNote, inNewShares, knownSplits, splitNote } from '@/lib/holding-splits';
import { readActions, readHoldingActions, type CorporateActions } from '@/lib/market/corporate-actions';
import { lookupMarketQuote } from '@/lib/market/quote';
import { withPortfolioWeights } from '@/lib/portfolio-totals';
import type { PortfolioHolding } from '@/types/scanner';
import { sessionDay } from '@/lib/saved-price-since';

/** The dashboard does not wait longer than this for the split history. */
const BUDGET_MS = 3_000;
/** A saved scan price this close to a split may still be an old-share price. */
const RECENT_MS = 7 * 86_400_000;

/** A retired symbol may now be another company: its splits and price are never asked for. */
export async function withSplits(
  portfolio: PortfolioHolding[],
  retired: ReadonlySet<string>,
  nowMs: number = Date.now(),
): Promise<PortfolioHolding[]> {
  const symbols = portfolio.map((holding) => holding.symbol).filter((symbol) => !retired.has(symbol));
  if (!symbols.length) return portfolio;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const actions = await Promise.race([
    readHoldingActions(symbols, nowMs).catch(() => ({})),
    new Promise<Record<string, never>>((resolve) => {
      timer = setTimeout(() => resolve({}), BUDGET_MS);
    }),
  ]).finally(() => clearTimeout(timer));
  // A split takes effect on its EXCHANGE's session day (New York, Sydney for .AX), never the reader's day.
  const nowStamp = new Date(nowMs).toISOString();

  let changed = false;
  const rows = await Promise.all(
    portfolio.map(async (holding): Promise<PortfolioHolding> => {
      const known = knownSplits((actions as Awaited<ReturnType<typeof readHoldingActions>>)[holding.symbol]);
      // History that never came is not "no split": the figure is marked, not trusted.
      if (!known && !retired.has(holding.symbol)) {
        changed = true;
        return { ...holding, splitCheck: 'failed' };
      }
      const split = known ? holdingSplit(holding, known, sessionDay(nowStamp, holding.symbol) ?? nowStamp.slice(0, 10), holding.currentPrice) : null;
      const note = splitNote(holding.symbol, holding.quantity, split);
      if (split?.state === 'after') {
        // Nothing is converted: the record is already in today's shares. Say so on the holding.
        changed = true;
        return { ...holding, splitNote: holdingSplitNote(holding.symbol, holding.quantity, split) ?? undefined };
      }
      if (!split || !note) return holding;
      changed = true;
      if (split.state === 'unknown') {
        return { ...holding, marketValue: Number.NaN, unrealisedPnl: Number.NaN, unrealisedPnlPercent: Number.NaN, splitNote: note, splitUnclear: true };
      }
      const counted = inNewShares(holding.quantity, holding.averagePrice, split);
      const recent = nowMs - Date.parse(split.splits.at(-1)!.date) <= RECENT_MS;
      const fresh = recent ? await lookupMarketQuote(holding.symbol) : null;
      const currentPrice = recent ? (fresh?.price ?? Number.NaN) : holding.currentPrice;
      const cost = counted.averagePrice * counted.quantity + (holding.brokerageFee ?? 0);
      const marketValue = currentPrice * counted.quantity;
      const unrealisedPnl = counted.averagePrice > 0 ? marketValue - cost : Number.NaN;
      return {
        ...holding,
        ...counted,
        currentPrice,
        marketValue,
        unrealisedPnl,
        unrealisedPnlPercent: (unrealisedPnl / cost) * 100,
        splitNote: note,
      };
    }),
  );
  return changed ? withPortfolioWeights(rows) : portfolio;
}

/** Split history for the names a reader has a level on; a name not answered in time is null. */
export async function splitHistories(symbols: string[], nowMs: number = Date.now()): Promise<Map<string, CorporateActions | null>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), BUDGET_MS);
  });
  const entries = await Promise.all(
    [...new Set(symbols)].map(async (symbol) => [symbol, await Promise.race([readActions(symbol, nowMs).catch(() => null), late])] as const),
  ).finally(() => clearTimeout(timer));
  return new Map(entries);
}

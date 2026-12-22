/** A share bought more than once is several rows in an account, as a broker import saves it, and one holding to every rule. */
import { describe, expect, it } from 'vitest';
import { computeNextBestActions } from '@/lib/next-best-actions';
import { computePortfolioActions } from '@/lib/portfolio-actions';
import { bookTotals, dayChangeByCurrency, onePerName, unpricedNote, withPortfolioWeights } from '@/lib/portfolio-totals';
import { buildNeedsYou, buildTodayLines, reachedItems, type TodayInput } from '@/lib/today';
import type { PortfolioHolding } from '@/types/scanner';

const lot = (symbol: string, quantity: number, paid: number, price: number, over: Partial<PortfolioHolding> = {}): PortfolioHolding =>
  ({
    id: `${symbol}-${quantity}-${paid}`, symbol, quantity, averagePrice: paid, brokerageFee: 0, currentPrice: price, marketValue: quantity * price,
    unrealisedPnl: quantity * (price - paid), unrealisedPnlPercent: (price / paid - 1) * 100, portfolioWeight: 0, signalScore: 50, scoreDelta: 0,
    signalStatus: 'neutral', actionState: 'hold', riskState: 'neutral', currency: 'USD', priceAsOf: '2026-12-22T00:00:00Z', purchaseDate: '2026-02-03', ...over,
  }) as PortfolioHolding;
const book = (...lots: PortfolioHolding[]) => withPortfolioWeights(lots);
const input = (holdings: PortfolioHolding[]): TodayInput => ({
  mode: 'supabase', holdings, watchlist: [], watchedSymbols: [], signals: [], events: [], calendarSource: 'live', baseCurrency: 'USD', now: new Date('2026-12-22T06:00:00Z'),
});

/** NVDA is 30% of the book in two lots of 15%, under a 20% limit one by one. */
const SPREAD = book(lot('NVDA', 15, 98, 100), lot('NVDA', 15, 101, 100, { purchaseDate: '2026-05-01' }), ...['AAPL', 'AMD', 'KO', 'MSFT'].map((name) => lot(name, 17.5, 100, 100)));

describe('one row a share', () => {
  it('adds lots up over what was paid for all of them', () => {
    const [nvda, amd] = onePerName(book(lot('NVDA', 10, 100, 120), lot('AMD', 1, 100, 100), lot('NVDA', 30, 140, 120, { purchaseDate: '2026-05-01' })));
    expect(nvda).toMatchObject({ symbol: 'NVDA', quantity: 40, averagePrice: 130, marketValue: 4800, unrealisedPnl: -400, purchaseDate: null, id: null });
    expect(nvda!.unrealisedPnlPercent).toBeCloseTo(-7.692, 2);
    expect(nvda!.portfolioWeight).toBeCloseTo(97.959, 2);
    expect(amd).toMatchObject({ id: 'AMD-1-100', quantity: 1 });
  });

  it('knows no gain while a lot has no cost, and no value while a lot has an unclear share count', () => {
    const [free] = onePerName([lot('NVDA', 10, 100, 120), lot('NVDA', 10, 0, 120)]);
    expect(free).toMatchObject({ averagePrice: 0, marketValue: 2400 });
    expect(Number.isNaN(free!.unrealisedPnlPercent)).toBe(true);
    const [unclear] = onePerName([lot('NVDA', 10, 100, 120), lot('NVDA', 1, 900, 120, { marketValue: Number.NaN, splitUnclear: true, splitNote: 'why' })]);
    expect(unclear).toMatchObject({ splitUnclear: true, splitNote: 'why' });
    expect(Number.isNaN(unclear!.marketValue)).toBe(true);
  });

  it('holds the size limit to the whole share, once', () => {
    const actions = computePortfolioActions({ holdings: SPREAD, maxPositionPct: 20 }).filter((action) => action.kind === 'trim_concentration');
    expect(actions.map((action) => action.title)).toEqual(['NVDA is 30% of your book']);
    expect(reachedItems({ ...input(SPREAD), maxPositionPct: 20 })).toEqual([{ symbol: 'NVDA', text: 'NVDA is 30% of your holdings, above your 20% limit.' }]);
  });

  it('holds the loss line to the whole share, not to its worst lot', () => {
    const held = book(lot('NVDA', 50, 50, 100), lot('NVDA', 1, 200, 100), lot('AMD', 60, 100, 100));
    const at = { ...input(held), maxPositionPct: 90 };
    expect(computePortfolioActions({ holdings: held, maxPositionPct: 90 }).map((action) => action.kind)).not.toContain('cut_loss');
    expect(buildNeedsYou(at).items).toEqual([]);
    expect(computeNextBestActions({ signals: [], portfolio: held, watchlist: [] }).map((action) => action.kind)).not.toContain('review_position');
  });

  it('counts and names a share once', () => {
    const changed = buildTodayLines(input(SPREAD)).find((line) => line.id === 'changed')!;
    expect(changed.text).toMatch(/in 5 holdings\./);
    const unpriced = [lot('BHP.AX', 1, 40, Number.NaN), lot('BHP.AX', 2, 41, Number.NaN)];
    expect(unpricedNote(unpriced)).toBe('1 holding not priced: BHP.AX');
    expect(dayChangeByCurrency([...unpriced, ...SPREAD], { NVDA: { price: 100, previousClose: 90 } })).toMatchObject({ totals: [{ symbols: ['NVDA'] }] });
    expect(dayChangeByCurrency(unpriced, {}).leftOut).toEqual(['BHP.AX']);
  });

  it('leaves the total as it was', () => {
    expect(bookTotals(onePerName(SPREAD), 'USD').value).toBe(bookTotals(SPREAD, 'USD').value);
  });
});

describe('weights after an import', () => {
  it('keeps the weights of the last scan only while every holding has one', () => {
    const scanned = [lot('NVDA', 1, 100, 100, { portfolioWeight: 60 }), lot('AMD', 1, 100, 100, { portfolioWeight: 40 })];
    expect(withPortfolioWeights(scanned).map((row) => row.portfolioWeight)).toEqual([60, 40]);
    // AMD was the whole book at the last scan; NVDA has just been imported beside it.
    const mixed = [lot('NVDA', 3, 100, 100), lot('AMD', 1, 100, 100, { portfolioWeight: 100 })];
    expect(withPortfolioWeights(mixed).map((row) => row.portfolioWeight)).toEqual([75, 25]);
  });
});

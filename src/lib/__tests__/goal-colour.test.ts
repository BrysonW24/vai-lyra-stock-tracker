/** The colour in the goal card: the shares held today and their past closes, given to main's rule, and what the card says. */
import { describe, expect, it, vi } from 'vitest';
import { addDays } from '@/lib/goal';
import { BACKWARDS_MEANING } from '@/lib/goal-backwards';
import { closeOn, colourNote, colourSymbols, goalColour, heldLots, type CloseSeries } from '@/lib/goal-colour';
import { goalCardPlan } from '@/lib/goal-now';
import type { SavedGoal } from '@/lib/goal-input';
import type { PortfolioHolding } from '@/types/scanner';

vi.mock('server-only', () => ({}));
const { readGoalColour } = await import('@/lib/goal-colour-read');

const TODAY = '2027-06-30';
/** A close for every day of the last 300, by how many days ago the day was. */
const series = (price: (ago: number) => number, days = 300): CloseSeries => {
  const back = Array.from({ length: days + 1 }, (_, i) => days - i);
  return { dates: back.map((ago) => addDays(TODAY, -ago)!), closes: back.map(price) };
};
const flat = () => 100;
/** Level until `days` ago, then falling a fifth of a dollar a day: about 6% a month. */
const fallingFor = (days: number) => (ago: number) => 100 - 0.2 * Math.max(0, days - ago);
const holding = (over: Partial<PortfolioHolding> = {}): PortfolioHolding => ({ symbol: 'TST1.AX', quantity: 100, averagePrice: 90, currentPrice: 100, marketValue: 10_000, currency: 'AUD', purchaseDate: '2025-01-01T00:00:00Z', ...over }) as PortfolioHolding;
const one = (currency: string) => (currency === 'AUD' ? 1 : currency === 'USD' ? 1.5 : null);
const colour = (prices: Record<string, (ago: number) => number>, holdings = [holding()]) =>
  goalColour(holdings, Object.fromEntries(Object.entries(prices).map(([symbol, price]) => [symbol, series(price)])), one, TODAY);

describe('the close on a day', () => {
  const weekdays: CloseSeries = { dates: ['2027-06-24', '2027-06-25', '2027-06-28'], closes: [10, 11, 12] };
  it('is the last close at or before it, so a weekend reads Friday’s', () => {
    expect(closeOn(weekdays, '2027-06-25')).toBe(11);
    expect(closeOn(weekdays, '2027-06-27')).toBe(11);
    expect(closeOn(weekdays, '2027-06-30')).toBe(12);
  });
  it('is none before the first close, more than a week after the last, or with no series', () => {
    expect(closeOn(weekdays, '2027-06-23')).toBeNull();
    expect(closeOn(weekdays, '2027-07-06')).toBeNull();
    expect(closeOn(null, '2027-06-25')).toBeNull();
    expect(closeOn({ dates: ['2027-06-25'], closes: [0] }, '2027-06-25')).toBeNull();
  });
});

describe('what goes into the colour', () => {
  it('is the shares held today, from the day each was bought, at the average price paid', () => {
    expect(heldLots([holding(), holding({ symbol: 'TST2', currency: 'USD', quantity: 5, averagePrice: 40, purchaseDate: null })])).toEqual([
      { symbol: 'TST1.AX', currency: 'AUD', quantity: 100, boughtPrice: 90, boughtOn: '2025-01-01' },
      { symbol: 'TST2', currency: 'USD', quantity: 5, boughtPrice: 40, boughtOn: null },
    ]);
  });
  it('leaves out a share Lyra no longer covers and one with none held, and asks for each ticker once', () => {
    const book = [holding(), holding({ purchaseDate: '2026-03-01' }), holding({ symbol: 'GONE', retired: true }), holding({ symbol: 'NIL', quantity: 0 })];
    expect(colourSymbols(book)).toEqual(['TST1.AX']);
    expect(heldLots(book).map((lot) => lot.symbol)).toEqual(['TST1.AX', 'TST1.AX']);
  });
});

describe('the colour for a book', () => {
  it('is none when shares are level, when nothing is held, and for a fall that has not lasted', () => {
    expect(colour({ 'TST1.AX': flat })).toEqual({ state: 'neutral' });
    expect(colour({}, [])).toEqual({ state: 'neutral' });
    expect(colour({ 'TST1.AX': fallingFor(8) })).toEqual({ state: 'neutral' });
  });

  it('is amber after more than a month going backwards, and red after three months of it', () => {
    expect(colour({ 'TST1.AX': fallingFor(20) })).toMatchObject({ state: 'amber', reasons: [{ symbol: 'TST1.AX', currency: 'AUD' }] });
    expect(colour({ 'TST1.AX': fallingFor(120) })).toMatchObject({ state: 'red' });
  });

  it('names the share and what is missing when it cannot tell, and gives no colour', () => {
    expect(colour({ 'TST1.AX': fallingFor(20) }, [holding({ purchaseDate: null })])).toEqual({ state: 'unreadable', symbol: 'TST1.AX', missing: 'buy date' });
    expect(colour({}, [holding()])).toEqual({ state: 'unreadable', symbol: 'TST1.AX', missing: 'price' });
    expect(colour({ 'TST1.AX': fallingFor(20) }, [holding({ currency: 'NZD' })])).toEqual({ state: 'unreadable', symbol: 'TST1.AX', missing: 'currency rate' });
    expect(colour({ 'TST1.AX': fallingFor(20) }, [holding({ splitUnclear: true })])).toEqual({ state: 'unreadable', symbol: 'TST1.AX', missing: 'split' });
    expect(colour({ 'TST1.AX': fallingFor(20) }, [holding({ splitCheck: 'pending' })])).toMatchObject({ state: 'unreadable', missing: 'split' });
  });
});

describe('what the card says', () => {
  it('says nothing when the shares are not going backwards', () => {
    expect(colourNote({ state: 'neutral' })).toBeNull();
  });

  it('amber: how far the month fell, the shares that took the most off in their own currency, and what amber means', () => {
    const note = colourNote({ state: 'amber', changePct: -3.14, reasons: [{ symbol: 'NVDA', currency: 'USD', change: -820 }, { symbol: 'BHP.AX', currency: 'AUD', change: -960.4 }] })!;
    expect(note).toEqual({
      kind: 'caution',
      headline: 'Your shares fell 3.1% in a month',
      lines: ['NVDA took off US$820.', 'BHP.AX took off A$960.'],
      meaning: { label: 'What amber means', lines: [...BACKWARDS_MEANING.amber, BACKWARDS_MEANING.counted] },
    });
  });

  it('red: says it is the third fall in a row, first', () => {
    const note = colourNote({ state: 'red', changePct: -4.6, reasons: [{ symbol: 'NVDA', currency: 'USD', change: -1450 }] })!;
    expect(note).toMatchObject({ kind: 'trouble', headline: 'Your shares fell 4.6% in a month', lines: ['The third fall in a row of more than 1%.', 'NVDA took off US$1,450.'], meaning: { label: 'What red means', lines: [...BACKWARDS_MEANING.red, BACKWARDS_MEANING.counted] } });
  });

  it('cannot tell: names the share, and offers the one thing the reader can add', () => {
    expect(colourNote({ state: 'unreadable', symbol: 'BHP.AX', missing: 'buy date' })).toEqual({ kind: 'info', headline: 'Lyra cannot tell if your shares went backwards', lines: ['BHP.AX has no buy date.'], link: { label: 'Add the date', href: '/holdings' } });
    for (const missing of ['price', 'currency rate', 'split'] as const) {
      const note = colourNote({ state: 'unreadable', symbol: 'BHP.AX', missing })!;
      expect(note.lines[0]).toMatch(/^BHP\.AX .+\.$/);
      expect(note).not.toHaveProperty('link');
    }
  });

  it('never says what to do, and never what will happen', () => {
    const said = JSON.stringify([colourNote({ state: 'amber', changePct: -3, reasons: [] }), colourNote({ state: 'red', changePct: -5, reasons: [] })]);
    expect(said).not.toMatch(/sell|buy more|should|will |expect/i);
  });
});

describe('the goal card', () => {
  const goal: SavedGoal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-23', monthlyAddition: 500, additionDay: 23, currency: 'AUD' };
  const at = { saved: { state: 'saved' as const, goal }, live: true, baseCurrency: 'AUD', bookCurrency: 'AUD', equity: 60_000, note: null, uncounted: false, today: '2026-12-24' };

  it('gives being behind the path no colour', () => {
    const behind = goalCardPlan({ ...at, colour: { state: 'neutral' } })!;
    expect(behind).toMatchObject({ state: 'saved', colour: null });
    expect(JSON.stringify(behind)).toContain('behind');
    expect(goalCardPlan(at)).not.toHaveProperty('colour');
    expect(goalCardPlan({ ...at, colour: null })).not.toHaveProperty('colour');
  });

  it('carries amber whether the reader is ahead of the path or behind it', () => {
    const amber = { state: 'amber' as const, changePct: -3.1, reasons: [] };
    expect(goalCardPlan({ ...at, colour: amber })).toMatchObject({ colour: { kind: 'caution' } });
    expect(goalCardPlan({ ...at, equity: 200_000, colour: amber })).toMatchObject({ colour: { kind: 'caution' } });
  });
});

describe('the read before Home is drawn', () => {
  const asked: string[] = [];
  const reads = (prices: Record<string, (ago: number) => number>) => async (symbol: string) => {
    asked.push(symbol);
    return prices[symbol] ? { ...series(prices[symbol]), lastDayFinished: true } : null;
  };
  const input = { holdings: [holding(), holding({ symbol: 'TST2', currency: 'USD' })], fx: { usdPer: { AUD: 0.65 } } as never, baseCurrency: 'AUD', today: TODAY };

  it('asks for a year of closes by ticker alone, once a share, and gives the colour', async () => {
    asked.length = 0;
    expect(await readGoalColour(input, reads({ 'TST1.AX': fallingFor(20), TST2: flat }))).toMatchObject({ state: 'amber', reasons: [{ symbol: 'TST1.AX' }] });
    expect(asked).toEqual(['TST1.AX', 'TST2']);
  });

  it('asks for nothing with no shares held', async () => {
    asked.length = 0;
    expect(await readGoalColour({ ...input, holdings: [] }, reads({}))).toEqual({ state: 'neutral' });
    expect(asked).toEqual([]);
  });

  it('names the share whose closes did not come', async () => {
    expect(await readGoalColour(input, reads({ 'TST1.AX': fallingFor(20) }))).toEqual({ state: 'unreadable', symbol: 'TST2', missing: 'price' });
  });

  it('gives up without a colour when the closes are slow or the read throws, so Home is not held', async () => {
    const never = () => new Promise<null>(() => {});
    expect(await readGoalColour(input, never as never, 20)).toBeNull();
    expect(await readGoalColour({ ...input, holdings: null as never }, reads({}))).toBeNull();
  });
});

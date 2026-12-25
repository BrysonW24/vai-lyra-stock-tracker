import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { callsFrom, loadCalls, recordCalls } from '@/lib/calls/record';
import { summariseCalls, type CallRow } from '@/lib/calls/summary';
import { computePortfolioActions } from '@/lib/portfolio-actions';
import type { PortfolioHolding } from '@/types/scanner';

const holding = (symbol: string, over: Partial<PortfolioHolding> = {}) =>
  ({ symbol, riskState: 'neutral', unrealisedPnlPercent: 2, portfolioWeight: 10, signalScore: 50, scoreDelta: 0, currentPrice: 100, quantity: 1, averagePrice: 98, ...over }) as PortfolioHolding;

const actionsFor = (holdings: PortfolioHolding[]) => computePortfolioActions({ holdings, direct: true });

describe('which calls are recorded', () => {
  it('records an exit, a cut and a trim with the price and what the engine saw', () => {
    const holdings = [
      holding('AAA', { riskState: 'invalidated', unrealisedPnlPercent: -3, currentPrice: 41.5 }),
      holding('BBB', { unrealisedPnlPercent: -20 }),
      holding('CCC', { unrealisedPnlPercent: 40, currency: 'AUD' }),
    ];
    const made = callsFrom(actionsFor(holdings), holdings);

    expect(made.map((c) => [c.symbol, c.call, c.kind])).toEqual([
      ['AAA', 'exit', 'exit_invalidated'],
      ['BBB', 'exit', 'cut_loss'],
      ['CCC', 'trim', 'take_profit'],
    ]);
    expect(made[0]).toMatchObject({ price: 41.5, currency: 'USD', context: { movePct: -3, riskState: 'invalidated', score: 50 } });
    expect(made[2].currency).toBe('AUD');
  });

  it('records a wait per holding only when the whole book needs nothing', () => {
    const quiet = [holding('AAA'), holding('BBB')];
    // Two equal names are each over the 20% mark unless the weights say otherwise.
    expect(callsFrom(actionsFor(quiet), quiet).map((c) => [c.symbol, c.call])).toEqual([['AAA', 'wait'], ['BBB', 'wait']]);

    const mixed = [holding('AAA'), holding('BBB', { riskState: 'elevated_risk' })];
    expect(callsFrom(actionsFor(mixed), mixed).map((c) => [c.symbol, c.call])).toEqual([['BBB', 'trim']]);
  });

  it('keeps no trim call for a holding past the size limit: that card says a fact, and makes no call', () => {
    const big = [holding('AAA', { portfolioWeight: 45 }), holding('BBB', { portfolioWeight: 55, riskState: 'elevated_risk' })];
    expect(actionsFor(big).map((action) => action.kind)).toContain('trim_concentration');
    expect(callsFrom(actionsFor(big), big).map((c) => [c.symbol, c.kind])).toEqual([['BBB', 'reduce_risk']]);
  });

  it('keeps no call without a price that can be measured from', () => {
    const holdings = [
      holding('AAA', { riskState: 'invalidated', currentPrice: Number.NaN }),
      holding('BBB', { riskState: 'invalidated', splitCheck: 'pending' }),
      holding('CCC', { riskState: 'invalidated', retired: true }),
    ];
    expect(callsFrom(actionsFor(holdings), holdings)).toEqual([]);
  });

  it('does not count "extended" with no move to read as a call', () => {
    const holdings = [holding('AAA', { riskState: 'overextended', unrealisedPnlPercent: Number.NaN })];
    expect(callsFrom(actionsFor(holdings), holdings)).toEqual([]);
  });
});

describe('keeping the record', () => {
  const calls = callsFrom(actionsFor([holding('AAA', { riskState: 'invalidated' })]), [holding('AAA', { riskState: 'invalidated' })]);

  it('writes the Sydney day and never overwrites the first record of it', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    const client = { from: vi.fn(() => ({ upsert })) } as unknown as SupabaseClient;

    expect(await recordCalls(client, 'owner-id', calls, new Date('2026-12-13T20:00:00Z'))).toBe(1);
    const [rows, options] = upsert.mock.calls[0];
    expect(rows[0]).toMatchObject({ user_id: 'owner-id', symbol: 'AAA', call: 'exit', called_on: '2026-12-14', price: 100 });
    expect(options).toEqual({ onConflict: 'user_id,symbol,call,called_on', ignoreDuplicates: true });
  });

  it("keeps the exchange day the price is from beside Lyra's read time", () => {
    const dayKept = (over: Record<string, unknown>) => {
      const held = [holding('AAA', { riskState: 'invalidated', priceAsOf: '2026-12-12T21:30:00Z', ...over })];
      return callsFrom(actionsFor(held), held)[0].context;
    };
    expect(dayKept({ priceBarDay: '2026-12-11' })).toMatchObject({ priceDay: '2026-12-11', priceAsOf: '2026-12-12T21:30:00Z' });
    expect(dayKept({})).toMatchObject({ priceDay: null });
  });

  it('never throws, and never logs a held name', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failing = { from: () => ({ upsert: () => Promise.resolve({ error: { code: '42P01', message: 'AAA' } }) }) } as unknown as SupabaseClient;
    const thrown = { from: () => { throw new Error('AAA'); } } as unknown as SupabaseClient;

    expect(await recordCalls(failing, 'owner-id', calls)).toBe(0);
    expect(await recordCalls(thrown, 'owner-id', calls)).toBe(0);
    expect(await recordCalls(null, 'owner-id', calls)).toBe(0);
    expect(warn.mock.calls.flat().join(' ')).not.toContain('AAA');
    warn.mockRestore();
  });
});

describe('the summary', () => {
  const row = (call: CallRow['call'], five: number | string | null): CallRow =>
    ({ id: String(Math.random()), symbol: 'AAA', call, called_on: '2026-12-01', price: 10, currency: 'USD', return_5d: five, return_20d: null, return_60d: null });

  it('takes the median of the measured moves and counts the rest as not yet', () => {
    const [exit, trim, wait] = summariseCalls([row('exit', -4), row('exit', '2'), row('exit', null), row('trim', 6), row('trim', 1), row('trim', 3)]);
    expect(exit).toMatchObject({ calls: 3, horizons: [{ days: 5, n: 2, median: -1 }, { days: 20, n: 0, median: null }, { days: 60, n: 0, median: null }] });
    expect(trim.horizons[0]).toEqual({ days: 5, n: 3, median: 3 });
    expect(wait.calls).toBe(0);
  });
});

describe('reading the record back', () => {
  const clientOf = (total: number, error: unknown = null) => {
    const eq = vi.fn();
    const query = {
      select: () => query,
      eq: (...args: unknown[]) => (eq(...args), query),
      order: () => query,
      range: (from: number, to: number) =>
        Promise.resolve({ error, data: error ? null : Array.from({ length: Math.max(0, Math.min(total, to + 1) - from) }, () => ({})) }),
    };
    return { client: { from: () => query } as unknown as SupabaseClient, eq };
  };

  it('reads past the first thousand, the owner only', async () => {
    const { client, eq } = clientOf(1005);
    expect(await loadCalls(client, 'owner-id')).toHaveLength(1005);
    expect(eq).toHaveBeenCalledWith('user_id', 'owner-id');
  });

  it('says it could not read rather than showing none', async () => {
    expect(await loadCalls(clientOf(0, { code: '42P01' }).client, 'owner-id')).toBeNull();
  });
});

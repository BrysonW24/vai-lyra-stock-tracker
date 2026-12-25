/**
 * A trade's size is in the share's own currency and the starting cash is in the account's. The profile divided one by
 * the other as they stood. Each size is turned into the account's currency first; a trade with no rate is left out.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({
  tables: {} as Record<string, unknown>,
  failed: [] as string[],
  constraints: null as null | Record<string, unknown>,
  rates: {} as Record<string, number>,
  asked: [] as string[],
  calls: [] as unknown[][],
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'reader-1' } } }) },
    from: (table: string) => {
      const answer = (none: unknown) => Promise.resolve(world.failed.includes(table)
        ? { data: null, error: { message: 'the read failed' } }
        : { data: world.tables[table] ?? none, error: null });
      const note = (...call: unknown[]) => { world.calls.push([table, ...call]); };
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: (...by: unknown[]) => { note('order', ...by); return chain; },
        limit: (count: number) => { note('limit', count); return answer([]); },
        maybeSingle: () => { note('maybeSingle'); return answer(null); },
      };
      return chain;
    },
  }),
}));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => world.constraints }));
vi.mock('@/lib/cache', () => ({ cached: (_key: string, _ttl: number, read: () => unknown) => read() }));
vi.mock('@/lib/fx', async (original) => ({
  ...(await original<typeof import('@/lib/fx')>()),
  fxRate: async (from: string, to: string) => {
    world.asked.push(`${from}${to}`);
    const rate = world.rates[`${from}${to}`];
    return rate ? { rate, from, to, session: '2026-12-24' } : null;
  },
}));

import { loadTwinAffinity, loadTwinReflection } from '../repo';

const NOW = Date.parse('2026-12-25T00:00:00Z');
const trade = (symbol: string, entry_price: number, quantity: number, day = '2026-12-01', closed?: { day: string; pnl: number }) => ({
  symbol, entry_price, quantity,
  entry_time: `${day}T15:00:00Z`,
  exit_time: closed ? `${closed.day}T15:00:00Z` : null,
  realised_pnl: closed?.pnl ?? null,
  signal_snapshot: {},
});
const account = (starting_cash: number, currency: string) => { world.tables.paper_accounts = [{ starting_cash, currency }]; };
const factors = async () => (await loadTwinReflection(NOW))?.reconciliation.factors ?? [];

afterEach(() => {
  world.tables = {};
  world.failed = [];
  world.constraints = null;
  world.rates = {};
  world.asked = [];
  world.calls = [];
});

describe('the practice trades behind the comparison', () => {
  it('come largest first in the one currency, with one that has no rate last and in its own', async () => {
    account(10_000, 'AUD');
    world.rates = { USDAUD: 1.5 };
    // BHP.AX looks larger than NVDA until US dollars are turned into Australian ones.
    world.tables.paper_trades = [trade('VOD.L', 90, 100), trade('BHP.AX', 50, 24), { ...trade('NVDA', 100, 10), signal_snapshot: { stage: 'crowded' } }];
    expect((await loadTwinReflection(NOW))?.practiceTrades).toEqual([
      { symbol: 'NVDA', day: '2026-12-01', size: 1500, currency: 'AUD', sizePct: 15, late: true },
      { symbol: 'BHP.AX', day: '2026-12-01', size: 1200, currency: 'AUD', sizePct: 12, late: false },
      { symbol: 'VOD.L', day: '2026-12-01', size: 9000, currency: null, sizePct: null, late: false },
    ]);
  });
});

describe('average position, in the currency the cash is in', () => {
  it('turns US shares into Australian dollars before dividing by Australian cash', async () => {
    account(10_000, 'AUD');
    world.rates = { USDAUD: 1.5 };
    world.tables.paper_trades = [trade('NVDA', 100, 10), trade('AMD', 100, 10), trade('BHP.AX', 50, 30)];
    // US$1,000 is A$1,500, twice, and A$1,500: the average is A$1,500 of A$10,000. Unconverted it was 11.7%.
    expect(await factors()).toEqual(['Average position ~15% of capital.']);
  });

  it('turns Australian shares into US dollars for a US dollar account', async () => {
    account(5_000, 'USD');
    world.rates = { AUDUSD: 0.65 };
    world.tables.paper_trades = [trade('BHP.AX', 50, 20), trade('CBA.AX', 100, 10), trade('NVDA', 100, 5)];
    // US$650 + US$650 + US$500 = US$1,800, so US$600 of US$5,000.
    expect(await factors()).toEqual(['Average position ~12% of capital.']);
  });

  it('leaves out a trade with no rate and says how many', async () => {
    account(10_000, 'AUD');
    world.tables.paper_trades = [trade('NVDA', 100, 10), trade('VOD.L', 70, 100), trade('BHP.AX', 50, 20), trade('CBA.AX', 100, 10)];
    expect(await factors()).toEqual(['Average position ~10% of capital, leaving out 2 trades Lyra has no exchange rate for.']);
  });

  it('shows no percentage when no trade can be converted', async () => {
    account(10_000, 'AUD');
    world.tables.paper_trades = [trade('NVDA', 100, 10), trade('AMD', 100, 10), trade('MSFT', 100, 10)];
    expect(await factors()).toEqual([]);
  });

  it('needs no rate when the shares and the cash are in one currency', async () => {
    account(10_000, 'USD');
    world.tables.paper_trades = [trade('NVDA', 100, 10), trade('AMD', 100, 10), trade('MSFT', 100, 10)];
    expect(await factors()).toEqual(['Average position ~10% of capital.']);
    expect(world.asked).toEqual([]);
  });

  it('uses saved cash in its own currency when there is no practice account', async () => {
    world.constraints = { cashAvailable: 10_000, baseCurrency: 'AUD', maxPositionSizePct: 10 };
    world.rates = { USDAUD: 1.5 };
    world.tables.paper_trades = [trade('NVDA', 100, 10), trade('AMD', 100, 10), trade('MSFT', 100, 10)];
    expect(await factors()).toEqual(['Average position ~15% of the cash you saved in setup (you have no practice account yet) vs your 10% stated cap.']);
  });

  it('shows no percentage of cash saved without a currency', async () => {
    world.constraints = { cashAvailable: 10_000, baseCurrency: null };
    world.tables.paper_trades = [trade('NVDA', 100, 10), trade('AMD', 100, 10), trade('MSFT', 100, 10)];
    expect(await factors()).toEqual([]);
  });
});

describe('a practice account that could not be read', () => {
  const UNREAD = "Lyra could not read your practice account just now, so your average position isn't counted here.";
  // A$10,000 in practice and A$50,000 saved in setup: the fallback turned 15% into 3%.
  const saved = { cashAvailable: 50_000, baseCurrency: 'AUD', maxPositionSizePct: 10, riskComfort: 'conservative' };
  const trades = [trade('BHP.AX', 50, 30), trade('CBA.AX', 100, 15), trade('WES.AX', 50, 30)];

  it('gives no percentage of the cash saved in setup, and says why', async () => {
    world.constraints = saved;
    world.tables.paper_trades = trades;
    world.failed = ['paper_accounts'];
    const twin = await loadTwinReflection(NOW);
    expect(twin?.reconciliation.factors).toEqual([UNREAD]);
    // Ask reads the observations, and the summary keeps to what was read.
    expect(twin?.observations).toContain(UNREAD);
    expect(twin?.reconciliation.summary).not.toContain('could not read');
  });

  it('uses the practice cash, not the setup cash, when it was read', async () => {
    world.constraints = saved;
    world.tables.paper_trades = trades;
    account(10_000, 'AUD');
    expect(await factors()).toEqual(['Average position ~15% of capital vs your 10% stated cap.']);
  });

  it('names the cash saved in setup when that is what was not read, and never says no risk was set', async () => {
    world.constraints = { unread: true };
    world.tables.paper_trades = trades;
    const twin = await loadTwinReflection(NOW);
    const line = "Lyra could not read the cash you saved in setup just now, so your average position isn't counted here.";
    expect(twin?.reconciliation.factors).toEqual([line]);
    expect(twin?.observations).toContain(line);
    expect(twin?.reconciliation.summary).toContain('could not be read just now');
    expect(twin?.reconciliation.summary).not.toContain('not set');
  });

  it('still says no risk was set for a reader whose settings were read and hold none', async () => {
    world.constraints = { cashAvailable: 50_000, baseCurrency: 'AUD' };
    world.tables.paper_trades = trades;
    expect((await loadTwinReflection(NOW))?.reconciliation.summary).toContain('is not set');
  });

  it('says nothing about it when there is no practice trade to measure', async () => {
    world.constraints = saved;
    world.tables.watchlist_items = [{ symbol: 'NVDA' }, { symbol: 'AMD' }, { symbol: 'MSFT' }];
    world.failed = ['paper_accounts'];
    const twin = await loadTwinReflection(NOW);
    expect(twin?.hasEnoughData).toBe(true);
    expect(twin?.reconciliation.factors).toEqual([]);
    expect(twin?.observations).not.toContain(UNREAD);
  });

  it('reads one account, the oldest, so a person with two is not told theirs could not be read', async () => {
    account(10_000, 'AUD');
    world.tables.paper_trades = trades;
    await loadTwinReflection(NOW);
    expect(world.calls).toEqual(expect.arrayContaining([['paper_accounts', 'order', 'created_at', { ascending: true }], ['paper_accounts', 'limit', 1]]));
    expect(world.calls.filter(([table, call]) => table === 'paper_accounts' && call === 'maybeSingle')).toEqual([]);
  });
});

describe('sizes after a loss, in one currency', () => {
  // The trade opened after the losing close is the third one.
  const history = (afterLoss: ReturnType<typeof trade>) => [
    trade('BHP.AX', 50, 30, '2026-12-01', { day: '2026-12-02', pnl: 40 }),
    trade('CBA.AX', 100, 15, '2026-12-03', { day: '2026-12-04', pnl: -30 }),
    afterLoss,
    trade('WES.AX', 50, 30, '2026-12-08'),
  ];
  const win = { day: '2026-12-06', pnl: 10 };

  it('does not call an equal size smaller because it was in US dollars', async () => {
    account(10_000, 'AUD');
    world.rates = { USDAUD: 1.5 };
    world.tables.paper_trades = history(trade('NVDA', 100, 10, '2026-12-05', win));
    // US$1,000 is A$1,500, the size of the rest. Unconverted it read as 33% smaller.
    expect(await factors()).toEqual(['Average position ~15% of capital.']);
  });

  it('still compares shares in one currency when there is no rate into the account', async () => {
    account(1_000_000, 'JPY');
    world.tables.paper_trades = [
      trade('NVDA', 100, 10, '2026-12-01', { day: '2026-12-02', pnl: 40 }),
      trade('AMD', 100, 10, '2026-12-03', { day: '2026-12-04', pnl: -30 }),
      trade('MSFT', 100, 15, '2026-12-05', win),
      trade('AAPL', 100, 10, '2026-12-08'),
    ];
    const twin = await loadTwinReflection(NOW);
    expect(twin?.reconciliation.factors).toEqual(['Positions ~50% larger right after a losing close.']);
    expect(twin?.observations).toContain('Your position sizes rise about 50% in the trade right after a losing close.');
  });

  it('says how many trades that comparison leaves out', async () => {
    account(10_000, 'AUD');
    world.tables.paper_trades = [...history(trade('RIO.AX', 100, 30, '2026-12-05', win)), trade('VOD.L', 70, 100, '2026-12-09')];
    expect(await factors()).toContain('Positions ~100% larger right after a losing close, leaving out 1 trade Lyra has no exchange rate for.');
  });
});

it('looks up no rate for the names and themes alone, which Home reads', async () => {
  account(10_000, 'AUD');
  world.tables.paper_trades = [trade('NVDA', 100, 10), trade('AMD', 100, 10), trade('MSFT', 100, 10)];
  expect(await loadTwinAffinity(NOW)).not.toBeNull();
  expect(world.asked).toEqual([]);
});

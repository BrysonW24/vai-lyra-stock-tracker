/** The currency GET /api/trades gives each trade: the saved one, unless the database may have filled it in. */
import { expect, it, vi } from 'vitest';
import { GET } from '@/app/api/trades/route';
import { tradeWords, type HoldingTrade } from '@/components/trades/useTradeLogs';

const server = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => server.client, createSupabaseServiceClient: () => null }));

const row = (symbol: string, currency: string | null) => ({ id: symbol, symbol, currency, side: 'buy', quantity_delta: 10, fill_price: 45.1, status: 'applied', created_at: '2026-07-08T04:00:00Z', traded_on: null });

it('trusts a saved US dollar only on a share listed in US dollars, and changes no row', async () => {
  const saved = [row('BHP.AX', 'USD'), row('VOD.L', 'USD'), row('NVDA', 'USD'), row('CBA.AX', 'AUD'), row('CSL.AX', null), row('AMD', null), row('TSCO.L', null)];
  const before = structuredClone(saved);
  server.client = {
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ order: () => ({ limit: async () => ({ data: saved, error: null }) }) }) }),
  };
  const { logs } = (await (await GET()).json()) as { logs: HoldingTrade[] };
  expect(logs.map(({ symbol, currency }) => [symbol, currency])).toEqual([
    ['BHP.AX', 'unknown'],
    ['VOD.L', 'unknown'],
    ['NVDA', 'USD'],
    ['CBA.AX', 'AUD'],
    ['CSL.AX', 'AUD'],
    ['AMD', 'USD'],
    ['TSCO.L', 'unknown'],
  ]);
  expect(saved).toEqual(before);
  // The same rows on a holding's own page.
  expect(tradeWords(logs[0]!)).toBe('Bought 10 at 45.10 (currency unknown)');
  expect(tradeWords(logs[3]!)).toBe('Bought 10 at A$45.10');
});

it('leaves a trade kept on the device as saved: nothing was ever filled in there', () => {
  const trade = { ...row('VUSD.L', 'USD'), id: 'local-1' } as HoldingTrade;
  expect(tradeWords(trade)).toMatch(/^Bought 10 at (US)?\$45\.10$/);
  expect(tradeWords({ ...trade, symbol: 'CSL.AX', currency: null })).toBe('Bought 10 at A$45.10');
});

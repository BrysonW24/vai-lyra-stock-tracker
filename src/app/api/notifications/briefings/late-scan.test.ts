import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const sendEdition = vi.hoisted(() => vi.fn());
const from = vi.hoisted(() => vi.fn());
vi.mock('@/lib/circle/send-edition', () => ({ sendEdition }));
vi.mock('@/lib/circle/pulse-live', () => ({ livePulse: () => async () => null }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServiceClient: () => ({ from }) }));
import { GET } from './route';

const secret = 'x'.repeat(40);
const start = () => GET(new Request('https://example.test/api/notifications/briefings', { headers: { authorization: `Bearer ${secret}` } }));
const send = vi.fn(async () => new Response('{}', { status: 200 }));

/** The newest scan finished a day before a Tuesday, and nobody has been told. */
function stoppedScan() {
  const runs: Record<string, () => unknown> = { select: () => runs, eq: () => runs, not: () => runs, order: () => runs, limit: async () => ({ data: [{ finished_at: '2026-12-21T17:00:00Z' }], error: null }) };
  const claims = { select: () => ({ eq: () => ({ limit: async () => ({ data: [], error: null }) }) }), insert: async () => ({ error: null }), upsert: async () => ({ error: null }) };
  from.mockImplementation((table: string) => (table === 'stock_scanner_runs' ? runs : claims));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T17:00:00Z') });
  vi.stubEnv('CRON_SECRET', secret);
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'readers-token');
  vi.stubEnv('OPS_TELEGRAM_BOT_TOKEN', 'ops-token');
  vi.stubEnv('OPS_TELEGRAM_CHAT_ID', '1');
  vi.stubGlobal('fetch', send);
  sendEdition.mockResolvedValue('sent');
  stoppedScan();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('tells the owner about a stopped scan and answers for the briefing alone', async () => {
  const res = await start();
  expect([res.status, await res.json()]).toEqual([200, { result: 'sent' }]);
  expect(send).toHaveBeenCalledTimes(1);
});

it('still tells the owner when the briefing fails or is not set up', async () => {
  sendEdition.mockRejectedValueOnce(new Error('briefing'));
  expect((await start()).status).toBe(503);
  vi.stubEnv('TELEGRAM_BOT_TOKEN', '');
  expect(await (await start()).json()).toEqual({ result: 'unconfigured' });
  expect(send).toHaveBeenCalledTimes(2);
});

it('sends the briefing as usual when the check itself fails', async () => {
  from.mockImplementation(() => {
    throw new Error('database');
  });
  const res = await start();
  expect([res.status, await res.json()]).toEqual([200, { result: 'sent' }]);
  expect(sendEdition).toHaveBeenCalledTimes(1);
  expect(send).not.toHaveBeenCalled();
});

it('asks nothing for a caller without the secret', async () => {
  expect((await GET(new Request('https://example.test/api/notifications/briefings'))).status).toBe(401);
  expect(from).not.toHaveBeenCalled();
});

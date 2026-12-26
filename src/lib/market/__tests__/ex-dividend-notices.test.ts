/** A "goes ex-dividend" notice is shown only for a ticker that is still the company Lyra means. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { admin } = vi.hoisted(() => ({ admin: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createSupabaseAdminClient: admin }));

const notice = { id: 'scheduled:ex-dividend:NVDA:2026-12-24', subject: 'ex-dividend:NVDA' };
const move = { id: 'name_move:NVDA:2026-12-22', subject: 'NVDA' };
const called = (longName: string) => () => Promise.resolve(new Response(JSON.stringify({ chart: { result: [{ meta: { longName } }] } })));
const fetched = vi.fn();
const read = async (rows: Array<{ id: string; subject: string }> = [notice, move]) => (await import('../ex-dividend-notices')).checkedNotices(rows);

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-23T21:30:00Z') });
  vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
  vi.stubEnv('KV_REST_API_URL', '');
  vi.stubGlobal('fetch', fetched);
  fetched.mockReset();
  admin.mockReset().mockReturnValue(null); // the names then come from the app's own list
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('an ex-dividend notice', () => {
  it('is shown as it is for the same company, which is asked about once an hour', async () => {
    fetched.mockImplementation(called('NVIDIA Corporation'));
    expect(await read([notice, { ...notice, id: 'older' }, move])).toEqual([notice, { ...notice, id: 'older' }, move]);
    await read();
    expect(fetched).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.parse('2026-12-23T22:31:00Z'));
    await read();
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it('is left out when the ticker is refused, and is back by itself on the next read once it is allowed again', async () => {
    fetched.mockImplementation(called('Harbor Mining Limited'));
    expect(await read()).toEqual([move]);
    fetched.mockImplementation(called('NVIDIA Corporation'));
    expect(await read()).toEqual([notice, move]);
  });

  it.each([
    ['the source did not answer', () => Promise.reject(new Error('timed out'))],
    ['the source refused', () => Promise.resolve(new Response('', { status: 429 }))],
    ['the source sent no name', called('')],
  ])('says it was not checked when %s, and is asked about again', async (_why, answer) => {
    fetched.mockImplementation(answer);
    expect(await read()).toEqual([{ ...notice, company_check: 'unread' }, move]);
    fetched.mockImplementation(called('NVIDIA Corporation'));
    expect(await read()).toEqual([notice, move]);
  });

  it('says it was not checked when Lyra holds no name for the ticker', async () => {
    fetched.mockImplementation(called('Harbor Mining Limited'));
    const unnamed = { id: 'x', subject: 'ex-dividend:ZZZZ' };
    expect(await read([unnamed])).toEqual([{ ...unnamed, company_check: 'unread' }]);
  });

  it('is the only kind of row that asks the source', async () => {
    const rows = [move, { id: 'e', subject: 'earnings:NVDA' }, { id: 'f', subject: 'fomc-decision' }];
    expect(await read(rows)).toEqual(rows);
    expect(fetched).not.toHaveBeenCalled();
  });
});

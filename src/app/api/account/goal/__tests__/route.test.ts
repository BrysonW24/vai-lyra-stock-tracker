import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Answer = { data?: unknown; error?: { code: string; message?: string } | null };

/** What the database holds for this request, and what was asked of it. */
const db = vi.hoisted(() => ({
  configured: true,
  user: 'owner' as string | null,
  /** What a read of each table answers with, in PostgREST's shape. */
  tables: {} as Record<string, Answer>,
  /** What each database function answers with. */
  functions: {} as Record<string, Answer>,
  reads: [] as Array<{ table: string; columns: string; filters: unknown[][] }>,
  calls: [] as Array<[string, unknown]>,
  upsert: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () =>
    db.configured
      ? {
          auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null } }) },
          from: (table: string) => {
            const read = { table, columns: '', filters: [] as unknown[][] };
            const query: Record<string, unknown> = {
              maybeSingle: async () => ({ data: null, error: null, ...db.tables[table] }),
              upsert: db.upsert,
            };
            query.select = (columns: string) => {
              read.columns = columns;
              db.reads.push(read);
              return query;
            };
            query.eq = (...filter: unknown[]) => {
              read.filters.push(filter);
              return query;
            };
            return query;
          },
          rpc: async (name: string, args?: unknown) => {
            db.calls.push([name, args]);
            return { data: null, error: null, ...db.functions[name] };
          },
        }
      : null,
}));

import { DELETE, GET, POST, PUT } from '../route';

const url = 'http://localhost/api/account/goal';
const post = (body: string) => POST(new NextRequest(url, { method: 'POST', body }));
const put = (body: unknown) => PUT(new NextRequest(url, { method: 'PUT', body: typeof body === 'string' ? body : JSON.stringify(body) }));

/** A$250,000 by the end of June 2034, from A$82,000, adding A$500 a month, set on 24 Dec 2026. */
const sent = { kind: 'amount', targetValue: 250000, targetDate: '2034-06-30', startAmount: 82000, startDate: '2026-12-24', monthlyAddition: 500, additionDay: 15 };
/** The same goal as an account_goals row: numeric columns as JSON numbers, dates as YYYY-MM-DD. */
const row = { target_kind: 'amount', target_value: 250000, target_date: '2034-06-30', starting_amount: 82000, started_on: '2026-12-24', monthly_addition: 500, addition_day: 15, currency: 'AUD' };
const missing = ['42P01', 'PGRST205', '42883', 'PGRST202'];

beforeEach(() => {
  Object.assign(db, { configured: true, user: 'owner', tables: { profiles: { data: { base_currency: 'AUD' } } }, functions: {}, reads: [], calls: [] });
  db.upsert.mockReset().mockResolvedValue({ error: null });
  // Midday on 24 Dec 2026 in UTC, whatever zone the machine is in. Only the clock is faked.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-24T12:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('reading the goal (GET)', () => {
  it('answers a stranger with 401 and reads nothing', async () => {
    db.user = null;
    expect((await GET()).status).toBe(401);
    expect(db.reads).toHaveLength(0);
  });

  it('says there is nowhere to keep a goal when no database is set up', async () => {
    db.configured = false;
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: false, unavailable: true });
  });

  it('says no goal yet when the account has none', async () => {
    expect(await (await GET()).json()).toEqual({ ok: true, goal: null });
  });

  it('returns the goal, read from the signed-in account\'s own row', async () => {
    db.tables.account_goals = { data: row };
    expect(await (await GET()).json()).toEqual({ ok: true, goal: { ...sent, currency: 'AUD' } });
    expect(db.reads).toEqual([expect.objectContaining({ table: 'account_goals', filters: [['user_id', 'owner']] })]);
  });

  it('returns a goal with no date as it was set, not as a goal that cannot be read', async () => {
    db.tables.account_goals = { data: { ...row, target_kind: 'yearly_rate', target_value: 8, target_date: null } };
    expect(await (await GET()).json()).toEqual({ ok: true, goal: { ...sent, kind: 'yearly_rate', targetValue: 8, targetDate: null, currency: 'AUD' } });
  });

  it.each(missing)('says unavailable, not "no goal", when the migration is not applied (%s)', async (code) => {
    db.tables.account_goals = { error: { code } };
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: false, unavailable: true });
  });

  it('fails when the read fails', async () => {
    db.tables.account_goals = { error: { code: '57014' } };
    const response = await GET();
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false });
  });

  it('fails on a row it cannot read: that is not "no goal yet"', async () => {
    db.tables.account_goals = { data: { ...row, target_value: null } };
    expect((await GET()).status).toBe(500);
  });
});

describe('saving the goal (PUT)', () => {
  const saved = () => db.calls.filter(([name]) => name === 'save_account_goal');

  it('answers a stranger with 401 and saves nothing', async () => {
    db.user = null;
    expect((await put(sent)).status).toBe(401);
    expect(db.calls).toHaveLength(0);
  });

  it('saves the goal in one call, in the account\'s own currency, and returns it', async () => {
    const response = await put(sent);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, goal: { ...sent, currency: 'AUD' } });
    expect(db.calls).toEqual([
      ['save_account_goal', { p_kind: 'amount', p_target_value: 250000, p_target_date: '2034-06-30', p_starting_amount: 82000, p_started_on: '2026-12-24', p_monthly_addition: 500, p_addition_day: 15, p_currency: 'AUD' }],
    ]);
    // The currency was read from the signed-in account's own profile.
    expect(db.reads).toEqual([expect.objectContaining({ table: 'profiles', columns: 'base_currency', filters: [['id', 'owner']] })]);
    // Nothing is written outside that one call.
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it('saves a goal with no date', async () => {
    const response = await put({ ...sent, targetDate: null });
    expect(await response.json()).toEqual({ ok: true, goal: { ...sent, targetDate: null, currency: 'AUD' } });
    expect(saved()).toEqual([['save_account_goal', expect.objectContaining({ p_target_value: 250000, p_target_date: null })]]);
  });

  it('saves a yearly rate goal', async () => {
    expect((await put({ ...sent, kind: 'yearly_rate', targetValue: 8 })).status).toBe(200);
    expect(saved()[0][1]).toMatchObject({ p_kind: 'yearly_rate', p_target_value: 8 });
  });

  it('saves a goal that needs a very high rate: nothing is too high to save', async () => {
    expect((await put({ ...sent, targetValue: 1_000_000, targetDate: '2027-06-30' })).status).toBe(200);
    expect(saved()).toHaveLength(1);
  });

  it.each([
    '{',
    'null',
    '[]',
    '{}',
    JSON.stringify({ ...sent, targetValue: 0 }),
    JSON.stringify({ ...sent, targetValue: '250000' }),
    JSON.stringify({ ...sent, kind: 'yearly_rate', targetValue: 150 }),
    JSON.stringify({ ...sent, targetDate: '2026-12-24' }),
    JSON.stringify({ ...sent, targetDate: '2034-06-31' }),
    JSON.stringify({ ...sent, startAmount: -1 }),
    JSON.stringify({ ...sent, currency: 'USD' }),
    JSON.stringify({ ...sent, user_id: 'someone-else' }),
  ])('refuses %s with 400 and saves nothing', async (body) => {
    const response = await put(body);
    expect(response.status).toBe(400);
    expect((await response.json()).ok).toBe(false);
    expect(db.calls).toHaveLength(0);
  });

  it.each(['2026-12-23', '2026-12-24', '2026-12-25'])('takes a start day of %s: the reader\'s today is within a day of the server\'s', async (startDate) => {
    expect((await put({ ...sent, startDate })).status).toBe(200);
  });

  it.each(['2026-12-22', '2026-12-26', '2020-01-01'])('refuses a start day of %s: a goal starts today', async (startDate) => {
    const response = await put({ ...sent, startDate });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ ok: false, error: 'A goal starts today.' });
    expect(db.calls).toHaveLength(0);
  });

  it.each([null, '', 'dollars'])('asks for a currency first when the account has %o, and guesses none', async (base_currency) => {
    db.tables.profiles = { data: { base_currency } };
    const response = await put(sent);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ ok: false, needs: 'currency', error: 'Choose your currency first, so the amounts have one.' });
    expect(db.calls).toHaveLength(0);
  });

  it('asks for a currency first when the account has no profile row', async () => {
    db.tables.profiles = { data: null };
    expect((await put(sent)).status).toBe(409);
    expect(db.calls).toHaveLength(0);
  });

  it('fails, saving nothing, when the currency cannot be read', async () => {
    db.tables.profiles = { error: { code: '57014' } };
    expect((await put(sent)).status).toBe(500);
    expect(db.calls).toHaveLength(0);
  });

  it.each(missing)('says unavailable when the migration is not applied (%s)', async (code) => {
    db.functions.save_account_goal = { error: { code } };
    const response = await put(sent);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: false, unavailable: true });
  });

  it('fails when the save fails, and does not say it saved', async () => {
    db.functions.save_account_goal = { error: { code: '23514', message: 'check violated' } };
    const response = await put(sent);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false });
  });
});

describe('removing the goal (DELETE)', () => {
  it('answers a stranger with 401 and removes nothing', async () => {
    db.user = null;
    expect((await DELETE()).status).toBe(401);
    expect(db.calls).toHaveLength(0);
  });

  it('removes the goal and its figure in one call', async () => {
    expect(await (await DELETE()).json()).toEqual({ ok: true, goal: null });
    expect(db.calls).toEqual([['clear_account_goal', undefined]]);
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it.each(missing)('says unavailable when the migration is not applied (%s)', async (code) => {
    db.functions.clear_account_goal = { error: { code } };
    expect(await (await DELETE()).json()).toEqual({ ok: false, unavailable: true });
  });

  it('fails when the removal fails', async () => {
    db.functions.clear_account_goal = { error: { code: '57014' } };
    expect((await DELETE()).status).toBe(500);
  });
});

describe('the older door: set or clear the target figure (POST)', () => {
  it.each(['{', '{}', 'null', '[]', '{"targetAmount":"12"}', '{"targetAmount":true}', '{"targetAmount":0}', '{"targetAmount":-1}', '{"targetAmount":0.001}', '{"targetAmount":1000000000000.01}'])('rejects %s without writing', async (body) => {
    expect((await post(body)).status).toBe(400);
    expect(db.calls).toHaveLength(0);
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it.each([0.01, 12.34, 999999999999.99, 1e12, null])('writes %s through the one call that moves the figure and any plan together', async (amount) => {
    const response = await post(JSON.stringify({ targetAmount: amount }));
    expect(await response.json()).toEqual({ ok: true, targetAmount: amount });
    expect(db.calls).toEqual([['set_goal_figure', { p_amount: amount }]]);
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it.each([
    [0.01, 'PGRST202'],
    [12.34, '42883'],
    [null, 'PGRST202'],
  ])('writes %s to the figure alone, as before, where the migration is not applied (%s)', async (amount, code) => {
    db.functions.set_goal_figure = { error: { code } };
    const response = await post(JSON.stringify({ targetAmount: amount }));
    expect(await response.json()).toEqual({ ok: true, targetAmount: amount });
    expect(db.upsert).toHaveBeenCalledExactlyOnceWith({ user_id: 'owner', goal_target_amount: amount }, { onConflict: 'user_id' });
  });

  it('says what to do, and writes nothing else, when the goal was set in another currency', async () => {
    db.functions.set_goal_figure = { error: { code: '22023' } };
    const response = await post(JSON.stringify({ targetAmount: 400000 }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ ok: false, error: 'Your goal was set in another currency, so remove it first and then set the new figure.' });
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it('fails without a second write when the call fails for another reason', async () => {
    db.functions.set_goal_figure = { error: { code: '57014', message: 'timeout' } };
    const response = await post(JSON.stringify({ targetAmount: 5000 }));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false, error: 'Could not save your target.' });
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it('answers a stranger with 401 and writes nothing', async () => {
    db.user = null;
    expect((await post('{"targetAmount":5000}')).status).toBe(401);
    expect(db.calls).toHaveLength(0);
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it('says sign-in is needed when no database is set up, as before', async () => {
    db.configured = false;
    const response = await post('{"targetAmount":5000}');
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: false, demo: true });
  });
});

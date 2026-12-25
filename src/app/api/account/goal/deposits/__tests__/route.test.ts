import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Row = Record<string, unknown>;
/** A small database: rows by table, and failures by "table.action". */
const db = vi.hoisted(() => ({
  configured: true,
  user: 'owner' as string | null,
  signInError: null as { name: string } | null,
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  fail: {} as Record<string, string>,
}));

function table(name: string) {
  const rows = () => (db.tables[name] ??= []);
  const tests: Array<(row: Row) => boolean> = [];
  let action = 'select';
  let payload: Row = {};
  let one = false;
  const run = async () => {
    if (db.fail[`${name}.${action}`]) return { data: null, error: { code: db.fail[`${name}.${action}`] } };
    const found = rows().filter((row) => tests.every((test) => test(row)));
    if (action === 'upsert' && !rows().some((row) => row.user_id === payload.user_id && row.month === payload.month)) {
      rows().push({ answer: null, reason: null, answered_on: null, ...payload });
    }
    if (action === 'update') found.forEach((row) => Object.assign(row, payload));
    if (action === 'delete') db.tables[name] = rows().filter((row) => !found.includes(row));
    return { data: one ? (found[0] ?? null) : found, error: null };
  };
  const query = {
    select: () => query,
    upsert: (given: Row[]) => ((action = 'upsert'), (payload = given[0]), query),
    update: (given: Row) => ((action = 'update'), (payload = given), query),
    delete: () => ((action = 'delete'), query),
    eq: (column: string, value: unknown) => (tests.push((row) => row[column] === value), query),
    neq: (column: string, value: unknown) => (tests.push((row) => row[column] !== value), query),
    order: () => query,
    maybeSingle: () => ((one = true), query),
    then: (done: (value: unknown) => unknown, failed: (reason: unknown) => unknown) => run().then(done, failed),
  };
  return query;
}

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () =>
    db.configured ? { auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null }, error: db.signInError }) }, from: table } : null,
}));

import { DELETE, GET, POST, PUT } from '../route';

const url = 'http://localhost/api/account/goal/deposits';
const get = async (today = '2027-01-02') => GET(new NextRequest(`${url}?today=${today}`));
const post = (body: unknown) => POST(new NextRequest(url, { method: 'POST', body: JSON.stringify(body) }));
const put = (body: unknown) => PUT(new NextRequest(url, { method: 'PUT', body: JSON.stringify(body) }));
const goalRow = { user_id: 'owner', target_kind: 'amount', target_value: 250000, target_date: null, starting_amount: 82000, started_on: '2026-12-24', monthly_addition: 500, addition_day: 1, currency: 'AUD' };
const others = { user_id: 'someone-else', month: '2027-01-01', agreed_amount: 9, currency: 'USD', due_on: '2027-01-01', asked_on: '2027-01-02', answer: null, reason: null, answered_on: null };
const mine = () => db.tables.account_deposits.filter((row) => row.user_id === 'owner');
const asked = { today: '2027-01-02', month: '2027-01-01' };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T20:00:00Z') }); // 7am on 2 January in Sydney
  Object.assign(db, { configured: true, user: 'owner', signInError: null, fail: {}, tables: { account_goals: [{ ...goalRow }], account_deposits: [{ ...others }] } });
});
afterEach(() => void vi.useRealTimers());

describe('the monthly amount', () => {
  it('asks once, keeps the answer and shows it in the history', async () => {
    expect(await (await get()).json()).toEqual({
      ok: true,
      ask: { month: '2027-01-01', dueOn: '2027-01-01', amount: 500, currency: 'AUD', doubled: false, question: ['The 1st has passed.', 'Did you add it?'] },
      next: { month: '2027-02-01', dueOn: '2027-02-01', amount: 500, currency: 'AUD', doubled: false },
      history: [],
    });
    expect((await post(asked)).status).toBe(200);
    const shown = await (await get()).json();
    expect(shown.ask).toBeNull();
    expect(shown.history).toMatchObject([{ month: '2027-01-01', agreedAmount: 500, answer: null }]);
    // Answered later, from the history.
    expect((await put({ ...asked, answer: 'double_next' })).status).toBe(200);
    expect((await (await get()).json()).next).toMatchObject({ amount: 1000, doubled: true });
  });

  it('keeps an answer even when "it was shown" never arrived, and a second one replaces the first', async () => {
    expect((await put({ ...asked, answer: 'skipped', reason: '  Car repairs ' })).status).toBe(200);
    expect(mine()).toMatchObject([{ agreed_amount: 500, answer: 'skipped', reason: 'Car repairs', answered_on: '2027-01-02' }]);
    await put({ ...asked, answer: 'added' });
    expect(mine()).toMatchObject([{ answer: 'added', reason: null }]);
  });

  it('doubles one month only, however often the same answer is saved', async () => {
    await put({ ...asked, answer: 'double_next' });
    vi.setSystemTime(new Date('2027-02-09T20:00:00Z'));
    expect((await put({ today: '2027-02-10', month: '2027-01-01', answer: 'double_next' })).status).toBe(200);
    expect(mine()).toMatchObject([{ answer: 'double_next', answered_on: '2027-01-02' }]);
    expect(await (await get('2027-02-10')).json()).toMatchObject({ ask: { month: '2027-02-01', amount: 1000 }, next: { month: '2027-03-01', amount: 500, doubled: false } });
  });

  it('refuses a month Lyra did not ask about, and a day that is not today', async () => {
    expect((await put({ today: '2027-01-02', month: '2026-11-01', answer: 'added' })).status).toBe(400);
    expect((await post({ today: '2027-01-02', month: '2027-02-01' })).status).toBe(400);
    expect((await put({ today: '2027-03-02', month: '2027-03-01', answer: 'added' })).status).toBe(400);
    expect((await get('2027-03-02')).status).toBe(400);
    expect((await get('')).status).toBe(400);
    expect(mine()).toEqual([]);
  });

  it('clears every answer and reason, keeps the latest month as not answered so it is not asked again, and touches nobody else’s', async () => {
    await put({ ...asked, answer: 'skipped', reason: 'Car repairs' });
    db.tables.account_deposits.push({ user_id: 'owner', month: '2026-12-01', agreed_amount: 500, currency: 'AUD', due_on: '2026-12-01', asked_on: '2026-12-02', answer: 'added', reason: null, answered_on: '2026-12-02' });
    expect((await DELETE()).status).toBe(200);
    expect(mine()).toEqual([expect.objectContaining({ month: '2027-01-01', agreed_amount: 500, answer: null, reason: null, answered_on: null })]);
    expect(db.tables.account_deposits).toContainEqual(others);
    // Still listed, as not answered, and not asked about again.
    expect(await (await get()).json()).toMatchObject({ ask: null, history: [{ month: '2027-01-01', answer: null, reason: null }] });
  });

  it('clears nothing when nothing is kept, and leaves the months as they were when the clearing fails', async () => {
    expect((await DELETE()).status).toBe(200);
    expect(db.tables.account_deposits).toEqual([others]);
    await put({ ...asked, answer: 'skipped', reason: 'Car repairs' });
    db.fail['account_deposits.update'] = '57014';
    expect((await DELETE()).status).toBe(500);
    expect(mine()).toMatchObject([{ answer: 'skipped', reason: 'Car repairs' }]);
    // With several months: the one that stays is blanked first, so when that fails no older month has gone.
    db.tables.account_deposits.push({ user_id: 'owner', month: '2026-12-01', agreed_amount: 500, currency: 'AUD', due_on: '2026-12-01', asked_on: '2026-12-02', answer: 'added', reason: null, answered_on: '2026-12-02' });
    expect((await DELETE()).status).toBe(500);
    expect(mine().map((row) => [row.month, row.answer])).toEqual([['2027-01-01', 'skipped'], ['2026-12-01', 'added']]);
  });

  it('keeps the history of someone who has since removed their goal, and asks nothing', async () => {
    await post(asked);
    db.tables.account_goals = [];
    expect(await (await get()).json()).toMatchObject({ ok: true, ask: null, next: null, history: [{ month: '2027-01-01' }] });
  });
});

describe('when it cannot be done', () => {
  it.each([
    ['the goal cannot be read', 'account_goals.select'],
    ['the history cannot be read', 'account_deposits.select'],
  ])('%s: a failure, never an empty history', async (_what, step) => {
    db.fail[step] = '57014';
    const answer = await get();
    expect(answer.status).toBe(500);
    expect(await answer.json()).toEqual({ ok: false });
  });

  it('says there is nowhere to keep it until the migration is applied', async () => {
    db.fail['account_deposits.select'] = 'PGRST205';
    expect(await (await get()).json()).toEqual({ ok: false, unavailable: true });
    db.configured = false;
    expect(await (await get()).json()).toEqual({ ok: false, unavailable: true });
  });

  it.each([['the write is refused', 'account_deposits.upsert'], ['the answer is refused', 'account_deposits.update']])('%s: the person is told', async (_what, step) => {
    db.fail[step] = '42501';
    expect((await put({ ...asked, answer: 'added' })).status).toBe(500);
    expect(mine().every((row) => row.answer === null)).toBe(true);
  });

  it('nobody signed in is asked to sign in; a sign-in that could not be checked is a failure', async () => {
    db.user = null;
    expect((await get()).status).toBe(401);
    expect((await put({ ...asked, answer: 'added' })).status).toBe(401);
    expect((await DELETE()).status).toBe(401);
    db.signInError = { name: 'AuthRetryableFetchError' };
    expect((await get()).status).toBe(500);
  });
});

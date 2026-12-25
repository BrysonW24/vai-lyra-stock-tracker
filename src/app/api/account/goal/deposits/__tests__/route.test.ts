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
  /** Columns the database does not have yet: a select or a write that names one fails as Postgres does. */
  missing: [] as string[],
  /** Every goal save asked of the database, in order. */
  rpcs: [] as Array<{ name: string; args: Record<string, unknown> }>,
}));

function table(name: string) {
  const rows = () => (db.tables[name] ??= []);
  const tests: Array<(row: Row) => boolean> = [];
  let action = 'select';
  let payload: Row = {};
  let one = false;
  let columns = '';
  const run = async () => {
    if (db.missing.some((column) => columns.includes(column) || column in payload)) return { data: null, error: { code: '42703' } };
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
    select: (named = '') => ((columns = named), query),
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

/** The database's own goal save (save_account_goal, migration 132): it writes the signed-in reader's one goal. */
async function rpc(name: string, args: Row) {
  db.rpcs.push({ name, args });
  if (db.fail[`rpc.${name}`] === 'throws') throw new Error('the connection dropped');
  if (db.fail[`rpc.${name}`]) return { data: null, error: { code: db.fail[`rpc.${name}`] } };
  const row = (db.tables.account_goals ?? []).find((goal) => goal.user_id === db.user);
  if (row) {
    Object.assign(row, { target_kind: args.p_kind, target_value: args.p_target_value, target_date: args.p_target_date, starting_amount: args.p_starting_amount, started_on: args.p_started_on, monthly_addition: args.p_monthly_addition, addition_day: args.p_addition_day, currency: args.p_currency });
  }
  return { data: null, error: null };
}

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () =>
    db.configured ? { auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null }, error: db.signInError }) }, from: table, rpc } : null,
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
  Object.assign(db, { configured: true, user: 'owner', signInError: null, fail: {}, missing: [], rpcs: [], tables: { account_goals: [{ ...goalRow }], account_deposits: [{ ...others }] } });
});
afterEach(() => void vi.useRealTimers());

describe('the monthly amount', () => {
  it('asks once, keeps the answer and shows it in the history', async () => {
    expect(await (await get()).json()).toEqual({
      ok: true,
      ask: { month: '2027-01-01', dueOn: '2027-01-01', amount: 500, currency: 'AUD', doubled: false, question: ['The 1st has passed.', 'Did you add it?'] },
      next: { month: '2027-02-01', dueOn: '2027-02-01', amount: 500, currency: 'AUD', doubled: false },
      history: [],
      // A different amount can be kept (the column of migration 146 is there).
      differs: true,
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
    // The amount they gave and where the path started before go with the answer.
    expect(mine()).toMatchObject([{ added_amount: null, path_start_amount: null, path_start_on: null }]);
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

describe('a different amount', () => {
  it('keeps the amount they gave with "I did add it", and it stays when the same answer is saved again', async () => {
    expect((await put({ ...asked, answer: 'added', amount: 350 })).status).toBe(200);
    expect(mine()).toMatchObject([{ agreed_amount: 500, answer: 'added', added_amount: 350 }]);
    const shown = await (await get()).json();
    expect(shown).toMatchObject({ differs: true, history: [{ month: '2027-01-01', agreedAmount: 500, addedAmount: 350 }] });
    await put({ ...asked, answer: 'added' });
    expect(mine()).toMatchObject([{ added_amount: 350 }]);
  });

  it('drops the amount when the answer is changed to another one', async () => {
    await put({ ...asked, answer: 'added', amount: 350 });
    await put({ ...asked, answer: 'skipped' });
    expect(mine()).toMatchObject([{ answer: 'skipped', added_amount: null }]);
  });

  it('refuses an amount with any other answer, and one that is not above zero in whole cents', async () => {
    for (const body of [{ answer: 'skipped', amount: 350 }, { answer: 'double_next', amount: 350 }, { answer: 'added', amount: 0 }, { answer: 'added', amount: -5 }, { answer: 'added', amount: 3.505 }, { answer: 'added', amount: '350' }]) {
      expect((await put({ ...asked, ...body })).status).toBe(400);
    }
    expect(mine()).toEqual([]);
  });

  it('still asks and keeps answers before the column is there, and says a different amount has nowhere to go', async () => {
    db.missing = ['added_amount'];
    expect(await (await get()).json()).toMatchObject({ ok: true, differs: false, ask: { month: '2027-01-01' } });
    expect((await put({ ...asked, answer: 'added' })).status).toBe(200);
    expect(mine()).toMatchObject([{ answer: 'added' }]);
    expect(mine()[0]).not.toHaveProperty('added_amount');
    expect(await (await put({ ...asked, answer: 'added', amount: 350 })).json()).toEqual({ ok: false, unavailable: true });
    expect(mine()[0]).not.toHaveProperty('added_amount');
  });
});

describe('the path starting again', () => {
  // A goal with a date has a path. It started from A$82,000 on 24 December.
  const dated = { ...goalRow, target_date: '2034-06-30' };
  const theGoal = () => db.tables.account_goals[0]!;
  const now = { ...asked, amountNow: 91_400 };
  beforeEach(() => {
    db.tables.account_goals = [{ ...dated }];
  });

  it.each(['skipped', 'double_next'])('after "%s" from the question, starts from what they have today and keeps where it started before', async (answer) => {
    const kept = await put({ ...now, answer });
    expect(await kept.json()).toEqual({ ok: true, restarted: ['The path starts again today.', expect.stringMatching(/^It needs [\d.]+% a year\.$/)] });
    expect(theGoal()).toMatchObject({ starting_amount: 91_400, started_on: '2027-01-02', target_value: 250000, target_date: '2034-06-30', monthly_addition: 500, addition_day: 1, currency: 'AUD' });
    // The earlier start is history, on the month whose answer moved it.
    expect(mine()).toMatchObject([{ answer, path_start_amount: 82000, path_start_on: '2026-12-24' }]);
    expect((await (await get()).json()).history).toMatchObject([{ month: '2027-01-01', pathStartAmount: 82000, pathStartOn: '2026-12-24' }]);
  });

  it('keeps the target, date and monthly amount as they are saved now, whatever the page was drawn with', async () => {
    // Changed on Your goal after Home was drawn: the route reads the goal itself, and is sent none of it.
    Object.assign(theGoal(), { target_value: 300000, target_date: '2036-06-30', monthly_addition: 750 });
    await put({ ...now, answer: 'skipped' });
    expect(db.rpcs).toEqual([{ name: 'save_account_goal', args: { p_kind: 'amount', p_target_value: 300000, p_target_date: '2036-06-30', p_starting_amount: 91_400, p_started_on: '2027-01-02', p_monthly_addition: 750, p_addition_day: 1, p_currency: 'AUD' } }]);
    expect(mine()).toMatchObject([{ agreed_amount: 750 }]);
  });

  it('starts it once for a month: a later change of answer does not move it again, or back', async () => {
    await put({ ...now, answer: 'skipped' });
    expect(await (await put({ ...asked, answer: 'double_next', amountNow: 95_000 })).json()).toEqual({ ok: true });
    expect(await (await put({ ...asked, answer: 'added' })).json()).toEqual({ ok: true });
    expect(db.rpcs).toHaveLength(1);
    expect(theGoal()).toMatchObject({ starting_amount: 91_400, started_on: '2027-01-02' });
    expect(mine()).toMatchObject([{ answer: 'added', path_start_amount: 82000, path_start_on: '2026-12-24' }]);
  });

  it('answered on their own day of the month, starts from the day before, so that day’s amount and a promised double are still asked about', async () => {
    // The 2nd of each month, a goal set on 24 November: on 2 January the question is still December's.
    db.tables.account_goals = [{ ...dated, addition_day: 2, started_on: '2026-11-24' }];
    const december = { today: '2027-01-02', month: '2026-12-01' };
    expect(await (await get()).json()).toMatchObject({ ask: { month: '2026-12-01' } });
    expect((await put({ ...december, answer: 'double_next', amountNow: 91_400 })).status).toBe(200);
    expect(theGoal()).toMatchObject({ starting_amount: 91_400, started_on: '2027-01-01' });
    expect(await (await get()).json()).toMatchObject({ ask: null, next: { month: '2027-01-01', dueOn: '2027-01-02', amount: 1000, doubled: true } });
    vi.setSystemTime(new Date('2027-01-02T20:00:00Z')); // 7am on 3 January in Sydney
    expect(await (await get('2027-01-03')).json()).toMatchObject({ ask: { month: '2027-01-01', amount: 1000, doubled: true } });
  });

  it('leaves the path alone after "I did add it", and refuses today’s amount sent with it', async () => {
    expect((await put({ ...asked, answer: 'added' })).status).toBe(200);
    expect((await put({ ...now, answer: 'added' })).status).toBe(400);
    expect(db.rpcs).toEqual([]);
    expect(theGoal()).toMatchObject({ starting_amount: 82000, started_on: '2026-12-24' });
  });

  it('leaves the path alone when no amount for today is sent, as from Your months', async () => {
    expect(await (await put({ ...asked, answer: 'skipped' })).json()).toEqual({ ok: true });
    expect(db.rpcs).toEqual([]);
    expect(mine()[0]).not.toHaveProperty('path_start_on');
  });

  it('moves nothing for a goal with no path', async () => {
    db.tables.account_goals = [{ ...goalRow }]; // an amount with no date
    expect(await (await put({ ...now, answer: 'skipped' })).json()).toEqual({ ok: true });
    expect(db.rpcs).toEqual([]);
    expect(mine()).toMatchObject([{ answer: 'skipped' }]);
  });

  it('moves nothing until there is somewhere to keep where the path started before', async () => {
    db.missing = ['path_start_amount', 'path_start_on'];
    expect(await (await put({ ...now, answer: 'skipped' })).json()).toEqual({ ok: true });
    expect(db.rpcs).toEqual([]);
    expect(theGoal()).toMatchObject({ starting_amount: 82000, started_on: '2026-12-24' });
    expect(mine()).toMatchObject([{ answer: 'skipped' }]);
    // A different amount is a separate column, and is still kept.
    expect((await (await get()).json()).differs).toBe(true);
  });

  it('keeps the answer and does not say the path moved when the goal could not be saved', async () => {
    db.fail['rpc.save_account_goal'] = '57014';
    expect(await (await put({ ...now, answer: 'skipped' })).json()).toEqual({ ok: true });
    expect(theGoal()).toMatchObject({ starting_amount: 82000, started_on: '2026-12-24' });
    expect(mine()).toMatchObject([{ answer: 'skipped', path_start_amount: null, path_start_on: null }]);
    expect((await (await get()).json()).history[0]).not.toHaveProperty('pathStartOn');
  });

  it('does the same when the goal save throws: the answer is kept, and the month does not say the path moved', async () => {
    db.fail['rpc.save_account_goal'] = 'throws';
    expect(await (await put({ ...now, answer: 'skipped' })).json()).toEqual({ ok: true });
    expect(theGoal()).toMatchObject({ starting_amount: 82000, started_on: '2026-12-24' });
    expect(mine()).toMatchObject([{ answer: 'skipped', path_start_amount: null, path_start_on: null }]);
  });

  it('refuses an amount for today that is not one', async () => {
    for (const amountNow of [-1, '91400', Number.NaN]) expect((await put({ ...asked, answer: 'skipped', amountNow })).status).toBe(400);
    expect(mine()).toEqual([]);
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

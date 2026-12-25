import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { standingOn } from '@/lib/goal';
import { GOAL_COLUMNS, planFromRow } from '@/lib/goal-input';
import { readWorldToday, resetWorldTodayForTests } from '@/lib/world-today/read';
import { readStoredSessions } from '@/lib/world/stored';
import { readMarketMood, readMoodPast } from '@/lib/market-mood/read';
import { rankThemes } from '@/lib/world/theme-ranks';
import { daysOf, worldOf } from '@/lib/world-today/world';
import { newsAgainstUsual } from '@/lib/news/against-usual';
// @ts-expect-error a plain Node module, run as it is by the picture job
import { STAND_IN_PORT, holds, read, startStandIn, tokenFor } from './stand-in.mjs';

/** The stand-in has to answer the real Supabase client the way the app uses it, or the pictures show nothing true. */

// Port 0 is any free one. A fixed port can already belong to another program on the machine.
const addressOf = (started: Server) => `http://127.0.0.1:${(started.address() as AddressInfo).port}`;
const ALERTS = '00000000-0000-4000-8000-00000000a1e7';
const BRIEFS = '00000000-0000-4000-8000-0000000b71ef';
let server: Server;

const as = (userId: string) =>
  createClient(addressOf(server), 'sample-anon-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${tokenFor(userId)}` } },
  });

beforeAll(async () => {
  server = (await startStandIn({ port: 0 })) as Server;
});
afterAll(() => new Promise((done) => server.close(done)));

describe('the stand-in for Supabase', () => {
  it('says who the reader is from the made-up session, and nobody without one', async () => {
    const known = await as(ALERTS).auth.getUser(tokenFor(ALERTS));
    expect(known.data.user).toMatchObject({ id: ALERTS, user_metadata: { onboarded: true } });
    const unknown = await as(ALERTS).auth.getUser('not-a-session');
    expect(unknown.data.user).toBeNull();
  });

  it('joins and signs in as the form does: the emailed link works once, its code only for the browser that asked, and the PIN only once confirmed', async () => {
    const kept = new Map<string, string>();
    const browser = createClient(addressOf(server), 'sample-anon-key', {
      auth: {
        flowType: 'pkce',
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, value); }, removeItem: (key) => { kept.delete(key); } },
      },
    });
    const email = 'joining-reader@example.test';
    const pin = '246813';
    const token = (grant: string, body: unknown) =>
      fetch(`${addressOf(server)}/auth/v1/token?grant_type=${grant}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

    const joinedUp = await browser.auth.signUp({ email, password: pin, options: { emailRedirectTo: 'http://localhost:3045/auth/callback', data: { first_name: 'Sam' } } });
    expect(joinedUp.error).toBeNull();
    expect(joinedUp.data.user?.email).toBe(email);
    expect(joinedUp.data.session).toBeNull();
    // Not before the email is confirmed.
    expect((await token('password', { email, password: pin })).status).toBe(400);

    const { link } = (await (await fetch(`${addressOf(server)}/sent-link?email=${encodeURIComponent(email)}`)).json()) as { link: string };
    const opened = await fetch(link, { redirect: 'manual' });
    expect(opened.status).toBe(303);
    const back = new URL(opened.headers.get('location')!);
    expect(`${back.origin}${back.pathname}`).toBe('http://localhost:3045/auth/callback');
    const code = back.searchParams.get('code')!;
    expect(code).toBeTruthy();

    // Another browser, which did not ask, cannot use the code.
    expect((await token('pkce', { auth_code: code, code_verifier: 'not-the-one-it-was-asked-with' })).status).toBe(400);
    const swapped = await browser.auth.exchangeCodeForSession(code);
    expect(swapped.error).toBeNull();
    expect(swapped.data.user?.email).toBe(email);
    expect((await browser.auth.getUser()).data.user).toMatchObject({ email, user_metadata: { first_name: 'Sam' } });
    // The code is spent, and so is the link.
    expect((await token('pkce', { auth_code: code, code_verifier: 'anything' })).status).toBe(404);
    const again = await fetch(link, { redirect: 'manual' });
    expect(new URL(again.headers.get('location')!).searchParams.get('error_code')).toBe('otp_expired');

    expect((await browser.auth.signInWithPassword({ email, password: '111111' })).error?.message).toBe('Invalid login credentials');
    const signedIn = await browser.auth.signInWithPassword({ email, password: pin });
    expect(signedIn.error).toBeNull();
    expect(signedIn.data.user?.email).toBe(email);
    // A sample reader has no PIN, so nothing typed signs in as one.
    expect((await token('password', { email: 'loop-reader@example.test', password: pin })).status).toBe(400);
    expect((await fetch(`${addressOf(server)}/sent-link?email=nobody@example.test`)).status).toBe(404);
  });

  it('gives Themes this week a figure for each of its five themes', async () => {
    const ranks = rankThemes(await readStoredSessions(Date.now(), fetch, addressOf(server), 'sample-anon-key'));
    const read = ranks.status === 'ok' ? ranks.themes.map(({ theme }) => theme) : [];
    expect(read).toEqual(expect.arrayContaining(['ai', 'chips', 'robotics', 'cybersecurity', 'quantum']));
  });

  it('gives each goal reader a goal the app can read, set today, behind its path or ahead of it', async () => {
    const readers = { on_path: '00000000-0000-4000-8000-0000000905e7', behind: '00000000-0000-4000-8000-00000009beb1', ahead: '00000000-0000-4000-8000-00000009a4ed' };
    for (const [status, id] of Object.entries(readers)) {
      const { data: row } = await as(id).from('account_goals').select(GOAL_COLUMNS).eq('user_id', id).maybeSingle();
      const { data: money } = await as(id).from('operator_profiles').select('cash_available').eq('user_id', id).maybeSingle();
      const { data: profile } = await as(id).from('profiles').select('base_currency').eq('id', id).maybeSingle();
      expect(profile?.base_currency).toBe('AUD');
      expect(standingOn(planFromRow(row)!, new Date().toISOString().slice(0, 10), money!.cash_available).status).toBe(status);
    }
    expect((await as(ALERTS).from('account_goals').select(GOAL_COLUMNS).eq('user_id', ALERTS).maybeSingle()).data).toBeNull();
  });

  it('names each table of sample rows once: joining two branches can name one twice, and the first list is then lost', () => {
    const text = readFileSync('tests/signed-in/rows.json', 'utf8');
    const named = [...text.slice(text.indexOf('\n "tables": {')).matchAll(/^ {2}"(\w+)": /gm)].map((found) => found[1]);
    expect(new Set(named)).toEqual(new Set(Object.keys(JSON.parse(text).tables)));
    expect(named.filter((name, i) => named.indexOf(name) !== i)).toEqual([]);
  });

  it('gives each reader their own row: one with stock alerts, one in Briefs only', async () => {
    const alerts = await as(ALERTS).from('user_alert_preferences').select('*').eq('user_id', ALERTS).maybeSingle();
    const briefs = await as(BRIEFS).from('user_alert_preferences').select('*').eq('user_id', BRIEFS).maybeSingle();
    expect(alerts.data?.frequency).toBe('hourly');
    expect(briefs.data?.frequency).toBe('briefings_only');
  });

  it('answers a missing single row, a count and an unknown table the way the client expects', async () => {
    const none = await as(ALERTS).from('profiles').select('display_name').eq('id', 'nobody').maybeSingle();
    expect(none).toMatchObject({ data: null, error: null });
    const counted = await as(ALERTS).from('notification_channels').select('id', { count: 'exact', head: true }).eq('user_id', ALERTS).eq('is_active', true);
    expect(counted.count).toBe(1);
    const unknown = await as(ALERTS).from('a_table_with_no_sample_rows').select('*');
    expect(unknown).toMatchObject({ data: [], error: null });
  });

  it('has where every name in the made-up scan sits, so a place by size can be drawn', async () => {
    const CHARTS = '00000000-0000-4000-8000-00000000c4a7';
    const { data: names } = await as(CHARTS).from('stock_tickers').select('symbol').eq('is_active', true);
    const { data: sits } = await as(CHARTS).from('company_facts').select('symbol').eq('fact', 'sits');
    expect(names!.length).toBeGreaterThan(30);
    expect(new Set(sits!.map((row) => row.symbol))).toEqual(new Set(names!.map((row) => row.symbol)));
  });

  it('keeps no write', async () => {
    await as(ALERTS).from('profiles').update({ display_name: 'Changed' }).eq('id', ALERTS);
    const after = await as(ALERTS).from('profiles').select('display_name').eq('id', ALERTS).maybeSingle();
    expect(after.data?.display_name).toBe('Sample Reader');
  });

  it('holds a busy day of market charts that the app reads whole', async () => {
    const read = await readWorldToday(Date.now(), fetch, addressOf(server), 'sample-anon-key');
    if (read.status !== 'ok' || !read.full) throw new Error(`the charts read as ${read.status}`);
    const states = [...daysOf(read.full).values()].map(({ state }) => state);
    const count = (state: string) => states.filter((one) => one === state).length;
    expect({ ok: count('ok'), late: count('late'), stuck: count('stuck'), none: count('none') }).toEqual({ ok: read.latest.summary.current, late: 2, stuck: 1, none: 0 });
    const { changed, moves, pair } = worldOf(read.full);
    expect(changed.charts).toBeGreaterThan(30);
    expect(changed.groups.map(({ title }) => title)).toEqual(['Trend turned', 'Crossed an average', 'Yearly high or low']);
    expect([moves.length > 0, pair !== null]).toEqual([true, true]);
  });

  it('holds a Market mood the app reads, and the same day in its past', async () => {
    const mood = await readMarketMood(Date.now(), fetch, addressOf(server), 'sample-anon-key');
    if (mood.status !== 'ok') throw new Error(`the mood read as ${mood.status}`);
    expect([mood.latest.reading, mood.latest.parts.filter(({ score }) => score !== null).length]).toEqual([44, 5]);
    const past = await readMoodPast(Date.now(), fetch, addressOf(server), 'sample-anon-key', async () => null);
    expect(past).toEqual({ days: [mood.latest.as_of], readings: [44], index: null });
  });

  it('keeps a pretend buy once, with its idea, and shows one reader the scan only they have', async () => {
    const TRYING = '00000000-0000-4000-8000-0000000771e5';
    const buy = { p_account_id: '80000000-0000-4000-8000-0000000771e5', p_order_id: 'intent_KO_1', p_symbol: 'KO', p_quantity: 7, p_fill_price: 70.04, p_fee: 3, p_idea: { came_from: 'plan', reason: null, stop_price: 65, target_price: null } };
    const first = await as(TRYING).rpc('save_paper_fill', buy);
    expect(first.data).toEqual([{ saved_trade_id: expect.any(String), already_saved: false }]);
    expect((await as(TRYING).rpc('save_paper_fill', buy)).data).toEqual([{ saved_trade_id: first.data[0].saved_trade_id, already_saved: true }]);
    await as(TRYING).from('paper_trade_ideas').update({ currency: 'USD', entry_price: 70.04 }).eq('paper_trade_id', first.data[0].saved_trade_id);
    const kept = await as(TRYING).from('paper_trade_ideas').select('*').eq('user_id', TRYING);
    expect(kept.data).toMatchObject([{ symbol: 'KO', stop_price: 65, entry_price: 70.04, paper_trades: { entry_price: 70.04, exit_time: null } }]);
    const seen = async (reader: string) => ((await as(reader).from('stock_tickers').select('*')).data ?? []).map((row) => row.symbol);
    expect(await seen(TRYING)).toContain('KO');
    expect(await seen(ALERTS)).not.toContain('KO');
  });

  it('gives the charts reader a whole scan, each name once, with its filings, and nobody else any of it', async () => {
    const CHARTS = '00000000-0000-4000-8000-00000000c4a7';
    const scan = (await as(CHARTS).from('stock_tickers').select('*')).data ?? [];
    const symbols = scan.map((row) => row.symbol);
    expect(symbols.length).toBeGreaterThan(30);
    expect(new Set(symbols).size).toBe(symbols.length);
    expect(scan.find((row) => row.symbol === 'NVDA')).toMatchObject({ newest: [{ close: 188 }], stock_signals: [{ raw_payload: { close: 188, price_change_1d: 1.8 } }] });
    expect(scan.find((row) => row.symbol === 'ABBV').stock_signals[0].raw_payload).not.toHaveProperty('price_change_1d');
    const filed = (await as(CHARTS).from('company_values').select('*')).data ?? [];
    expect(filed.find((row) => row.symbol === 'SNOW')).toMatchObject({ cover_shares: null, no_value_reason: 'foreign_accounts', profit_usd: -1e9 });
    expect(((await as(ALERTS).from('stock_tickers').select('*')).data ?? []).map((row) => row.symbol)).not.toContain('AVGO');
  });

  it('gives the reader who tries an idea one priced company, so Plan opens on it, and the others NVDA', async () => {
    type Company = { symbol: string; stock_signals?: { raw_payload: { close: number } }[] };
    const priced = async (reader: string) => (((await as(reader).from('stock_tickers').select('*')).data ?? []) as Company[])
      .filter((row) => row.stock_signals?.some((signal) => signal.raw_payload.close > 0)).map((row) => row.symbol);
    expect(await priced('00000000-0000-4000-8000-0000000771e5')).toEqual(['KO']);
    expect(await priced(ALERTS)).toEqual(['NVDA']);
    expect(await priced(BRIEFS)).toEqual(['NVDA']);
  });

  it('has a port for the browser tests that no other program is handed, and says it when asked the way the workflows ask', () => {
    // Linux and macOS give the ports from 32768 up to any program that asks for a free one.
    expect(STAND_IN_PORT).toBeGreaterThan(1024);
    expect(STAND_IN_PORT).toBeLessThan(32768);
    // The pictures and the nightly walk get the address with this line. It has to print the port and end, not start a server.
    const asked = execFileSync(process.execPath, ['-e', "import('./tests/signed-in/stand-in.mjs').then((standIn) => console.log(standIn.STAND_IN_PORT))"], { encoding: 'utf8', timeout: 15_000 });
    expect(asked).toBe(`${STAND_IN_PORT}\n`);
  });

  it('says why when it cannot listen, and does not hang', async () => {
    const { port } = server.address() as AddressInfo;
    await expect(startStandIn({ port })).rejects.toMatchObject({ code: 'EADDRINUSE', port });
  });

  it('filters, orders and limits rows', () => {
    const rows = [{ n: 1, kind: 'a', at: null }, { n: 3, kind: 'b', at: '2026-01-02' }, { n: 2, kind: 'a', at: '2026-01-01' }];
    const ask = (query: string) => read(rows, new URLSearchParams(query)).map((row: { n: number }) => row.n);
    expect(ask('kind=eq.a&order=n.desc')).toEqual([2, 1]);
    expect(ask('kind=in.(a,b)&n=gte.2&order=n.asc&limit=1')).toEqual([2]);
    expect(ask('at=is.null')).toEqual([1]);
    expect(ask('at=not.is.null&order=at.asc')).toEqual([2, 3]);
    expect(ask('missing_column=eq.x&order=n.asc')).toEqual([1, 2, 3]);
  });

  it('holds a counted week of news for the stock page the pictures draw, and finds a story by the company it names', async () => {
    const { data: days } = await as(ALERTS).from('scout_company_days').select('day, source_id, companies, lists').order('day', { ascending: true }).limit(1000);
    const counted = (days ?? []).map((row) => ({ day: row.day as string, source: row.source_id as string, companies: row.companies as Record<string, number>, lists: row.lists as string }));
    expect(newsAgainstUsual('NVDA', counted, new Date().toISOString().slice(0, 10))).toMatchObject({ state: 'counted', count: 9, usual: 3, weeksCounted: 12, feeds: ['CISA'] });
    const named = (symbol: string) => as(ALERTS).from('scout_story_companies').select('story_id').contains('symbols', [symbol]);
    expect((await named('NVDA')).data).toHaveLength(9);
    expect((await named('MSFT')).data).toHaveLength(0);
  });

  it("reads the nightly job's own question: the pretend buys still short of a result", () => {
    // Asked of the job's code itself, so a new question there is a new question here.
    const open = execFileSync('python3', ['-c', 'from workers.stock_scanner.paper_idea_outcomes import STILL_OPEN; print(STILL_OPEN)'], { encoding: 'utf8' }).trim();
    const asks = (row: object) => holds(row, `or(${open})`);
    const share = { return_5d: 1, return_20d: 2, return_60d: 3 };
    const all = { ...share, index_entry_price: 620, index_return_5d: 1, index_return_20d: 2, index_return_60d: 3 };
    expect(asks(all)).toBe(false);
    for (const missing of Object.keys(all).filter((key) => key.includes('return'))) expect(asks({ ...all, [missing]: null }), missing).toBe(true);
    // With no index price at the buy, there is no index result to wait for.
    expect(asks({ ...share, index_entry_price: null, index_return_5d: null, index_return_20d: null, index_return_60d: null }), 'no index price').toBe(false);
  });
});

describe('the stand-in, with the loop test\'s rows', () => {
  const READER = '00000000-0000-4000-8000-0000000100b5';
  let loop: Server;
  const reader = (userId = READER) =>
    createClient(addressOf(loop), 'sample-anon-key', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${tokenFor(userId)}` } },
    });
  const goal = async () => (await reader().from('operator_profiles').select('*').eq('user_id', READER).maybeSingle()).data?.goal_target_amount ?? null;
  const ideas = async () => (await reader().from('paper_trade_ideas').select('*').eq('user_id', READER).order('bought_at', { ascending: false })).data?.map((row) => [row.symbol, row.return_20d]);

  beforeAll(async () => {
    loop = (await startStandIn({ port: 0, rowsFile: join(__dirname, 'loop-rows.json') })) as Server;
  });
  afterAll(() => new Promise((done) => loop.close(done)));

  it('keeps a goal and a pretend buy beside the finished trade, then starts again from its rows', async () => {
    expect(await goal()).toBeNull();
    await reader().rpc('save_account_goal', { p_kind: 'amount', p_target_value: 50000, p_target_date: '2032-06-30', p_starting_amount: 10000, p_started_on: '2026-12-24', p_monthly_addition: 500, p_addition_day: 24, p_currency: 'AUD' });
    expect(await goal()).toBe(50000);
    await reader().rpc('save_paper_fill', { p_account_id: '00000000-0000-4000-8000-00000000acc7', p_order_id: 'order-1', p_symbol: 'NWRB', p_quantity: 7, p_fill_price: 84.14, p_fee: 1, p_idea: { came_from: 'stock_page', reason: null, stop_price: null, target_price: null } });
    expect(await ideas()).toEqual([['NWRB', null], ['NVDA', 4.2]]);

    await fetch(`${addressOf(loop)}/start-again`, { method: 'POST' });
    expect(await goal()).toBeNull();
    expect(await ideas()).toEqual([['NVDA', 4.2]]);
    // The world's charts are made apart from the rows file, and a fresh start keeps them too.
    resetWorldTodayForTests();
    expect((await readWorldToday(Date.now(), fetch, addressOf(loop), 'sample-anon-key')).status).toBe('ok');
  });

  it('keeps a logged buy with the day given, today when none is, and no day when it is not known', async () => {
    const DOLLARS = '00000000-0000-4000-8000-0000000100d5';
    const dollars = reader(DOLLARS);
    const buy = { p_symbol: 'NWRB', p_notional: 400, p_quantity_delta: 5, p_fill_price: 80, p_source: 'form', p_raw_text: null, p_currency: 'USD' };
    const heldSince = async () => (await dollars.from('portfolio_positions').select('*').eq('user_id', DOLLARS)).data?.map((row) => row.purchase_date);
    const again = () => fetch(`${addressOf(loop)}/start-again`, { method: 'POST' });

    expect((await dollars.rpc('log_buy_trade', { ...buy, p_traded_on: '2026-12-01' })).data).toMatchObject({ tradedOn: '2026-12-01', cashAvailable: 9600 });
    expect(await heldSince()).toEqual(['2026-12-01']);
    await again();
    await dollars.rpc('log_buy_trade', buy);
    expect(await heldSince()).toEqual([new Date().toISOString().slice(0, 10)]);
    await again();
    expect((await dollars.rpc('log_buy_trade_day_unknown', buy)).data).toMatchObject({ tradedOn: null, holdingHasDay: false });
    expect(await heldSince()).toEqual([null]);
    await again();
    // An account kept in Australian dollars is refused, as the database refuses it.
    expect((await reader().rpc('log_buy_trade', buy)).error?.message).toContain('Cross-currency trade not supported yet');
  });

  it("keeps a holding added, changed and removed, and only in the reader's own book", async () => {
    const DOLLARS = '00000000-0000-4000-8000-0000000100d5';
    const dollars = reader(DOLLARS);
    const book = async (userId: string) =>
      (await reader(userId).from('portfolio_positions').select('*').eq('is_active', true).eq('user_id', userId)).data?.map((row) => `${row.quantity} ${row.symbol}`);
    await fetch(`${addressOf(loop)}/start-again`, { method: 'POST' });

    const added = await dollars
      .from('portfolio_positions')
      .insert([{ user_id: DOLLARS, symbol: 'NWRB', quantity: 5, average_buy_price: 80, brokerage_fee: 0, purchase_date: null, notes: null, is_active: true }])
      .select()
      .single();
    expect(added.error).toBeNull();
    expect(added.data).toMatchObject({ user_id: DOLLARS, symbol: 'NWRB', quantity: 5 });
    expect(await book(DOLLARS)).toEqual(['5 NWRB']);
    expect(await book(READER)).toEqual([]);

    const id = added.data!.id as string;
    expect((await dollars.from('portfolio_positions').update({ quantity: 7 }).eq('id', id).eq('user_id', DOLLARS)).error).toBeNull();
    expect(await book(DOLLARS)).toEqual(['7 NWRB']);

    // Another reader can neither change it nor add one under this reader's name.
    await reader().from('portfolio_positions').update({ quantity: 1 }).eq('id', id);
    expect((await reader().from('portfolio_positions').insert({ user_id: DOLLARS, symbol: 'KO', quantity: 1, average_buy_price: 60 }).select().single()).error?.code).toBe('42501');
    expect(await book(DOLLARS)).toEqual(['7 NWRB']);

    expect((await dollars.from('portfolio_positions').update({ is_active: false }).eq('id', id).eq('user_id', DOLLARS)).error).toBeNull();
    expect(await book(DOLLARS)).toEqual([]);
    await fetch(`${addressOf(loop)}/start-again`, { method: 'POST' });
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import type { Server } from 'node:http';
import { join } from 'node:path';
// @ts-expect-error a plain Node module, run as it is by the picture job
import { read, startStandIn, tokenFor } from './stand-in.mjs';

/** The stand-in has to answer the real Supabase client the way the app uses it, or the pictures show nothing true. */
const PORT = 54398;
const ALERTS = '00000000-0000-4000-8000-00000000a1e7';
const BRIEFS = '00000000-0000-4000-8000-0000000b71ef';
let server: Server;

const as = (userId: string) =>
  createClient(`http://127.0.0.1:${PORT}`, 'sample-anon-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${tokenFor(userId)}` } },
  });

beforeAll(async () => {
  server = (await startStandIn({ port: PORT })) as Server;
});
afterAll(() => new Promise((done) => server.close(done)));

describe('the stand-in for Supabase', () => {
  it('says who the reader is from the made-up session, and nobody without one', async () => {
    const known = await as(ALERTS).auth.getUser(tokenFor(ALERTS));
    expect(known.data.user).toMatchObject({ id: ALERTS, user_metadata: { onboarded: true } });
    const unknown = await as(ALERTS).auth.getUser('not-a-session');
    expect(unknown.data.user).toBeNull();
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

  it('keeps no write', async () => {
    await as(ALERTS).from('profiles').update({ display_name: 'Changed' }).eq('id', ALERTS);
    const after = await as(ALERTS).from('profiles').select('display_name').eq('id', ALERTS).maybeSingle();
    expect(after.data?.display_name).toBe('Sample Reader');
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
});

describe('the stand-in, started to keep writes for the loop test', () => {
  const READER = '00000000-0000-4000-8000-0000000100b5';
  const NOW = '2026-12-23T23:00:00.000Z';
  let keeping: Server;
  const reader = () =>
    createClient(`http://127.0.0.1:${PORT + 10}`, 'sample-anon-key', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${tokenFor(READER)}` } },
    });
  const nobody = () => createClient(`http://127.0.0.1:${PORT + 10}`, 'sample-anon-key', { auth: { persistSession: false, autoRefreshToken: false } });
  const buy = { p_account_id: '00000000-0000-4000-8000-00000000acc7', p_order_id: 'order-1', p_symbol: 'NWRB', p_quantity: 7, p_fill_price: 84.14, p_fee: 1, p_idea: { came_from: 'stock_page', reason: null, stop_price: null, target_price: null } };

  beforeAll(async () => {
    keeping = (await startStandIn({ port: PORT + 10, rowsFile: join(__dirname, 'loop-rows.json'), keep: true, now: () => NOW })) as Server;
  });
  afterAll(() => new Promise((done) => keeping.close(done)));

  it('gives back a goal and a pretend trade it was sent, and saves one order once', async () => {
    await reader().rpc('set_goal_figure', { p_amount: 50000 });
    expect((await reader().from('operator_profiles').select('*').eq('user_id', READER).maybeSingle()).data?.goal_target_amount).toBe(50000);

    const first = await reader().rpc('save_paper_fill', buy);
    const again = await reader().rpc('save_paper_fill', buy);
    expect(first.data).toEqual([{ saved_trade_id: expect.any(String), already_saved: false }]);
    expect(again.data).toEqual([{ saved_trade_id: first.data[0].saved_trade_id, already_saved: true }]);
    await reader().from('paper_trade_ideas').update({ entry_price: 84.14 }).eq('paper_trade_id', first.data[0].saved_trade_id);
    const ideas = await reader().from('paper_trade_ideas').select('*').eq('user_id', READER).order('bought_at', { ascending: false });
    expect(ideas.data?.map((row) => [row.symbol, row.entry_price, row.return_20d])).toEqual([['NWRB', 84.14, null], ['NVDA', 182, 4.2]]);
  });

  it('refuses a trade from nobody, and starts again from the sample rows', async () => {
    expect((await nobody().rpc('save_paper_fill', { ...buy, p_order_id: 'order-2' })).error?.code).toBe('28000');
    await fetch(`http://127.0.0.1:${PORT + 10}/start-again`, { method: 'POST' });
    const ideas = await reader().from('paper_trade_ideas').select('*').eq('user_id', READER);
    expect(ideas.data?.map((row) => row.symbol)).toEqual(['NVDA']);
  });
});

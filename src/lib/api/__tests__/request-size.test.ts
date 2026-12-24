/** Signed-in saves that carry a list: the biggest real one goes through, and an oversized one is refused before anything is written. */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = { signedIn: true, touched: 0, written: [] as unknown[] };
/** Every read answers with no rows, and every write is kept. */
function table(): unknown {
  const chain: unknown = new Proxy({}, {
    get: (_, key) => {
      if (key === 'then') return (resolve: (value: unknown) => void) => resolve({ data: [], error: null });
      if (key === 'maybeSingle') return async () => ({ data: null, error: null });
      // An insert asks for the row it saved.
      if (key === 'single') return async () => ({ data: { id: 'new' }, error: null });
      return (value: unknown) => {
        if (key === 'insert' || key === 'upsert' || key === 'update') db.written.push(value);
        return chain;
      };
    },
  });
  return chain;
}
vi.mock('@/lib/supabase/ticker', () => ({ ensureTickerExists: async (symbol: string) => ({ ok: true, symbol }) }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.signedIn ? { id: 'u1' } : null } }) },
    from: () => (db.touched++, table()),
    rpc: async (_name: string, args: { p_holdings?: unknown[] }) => {
      db.touched++;
      db.written.push(...(args.p_holdings ?? []));
      return { data: { added: [], already_held: [], inserted: args.p_holdings?.length ?? 0 }, error: null };
    },
  }),
}));

import { PATCH as saveAlerts } from '@/app/api/notifications/route';
import { POST as importBroker } from '@/app/api/portfolio/import/route';
import { PUT as savePortfolio } from '@/app/api/portfolio/route';
import { PUT as savePreferences } from '@/app/api/preferences/route';
import { POST as addWatch } from '@/app/api/watchlist/route';
import { BOOK_SAVE_BYTES, readJsonCapped, SETTINGS_SAVE_BYTES } from '@/lib/api/body';
import { MAX_IMPORT_ROWS } from '@/lib/portfolio-import/parse';

const bytes = (text: string) => new TextEncoder().encode(text);
const code = (n: number) => `LONGCODE${String(n).padStart(3, '0')}`;
/** Three bytes a character, as Chinese and Japanese are, so a note is as heavy as 500 characters of text get. */
const note = '株'.repeat(500);
const row = (n: number) => ({ symbol: code(n), quantity: 123456.123456, averageBuyPrice: 98765.4321, brokerageFee: 19.95, purchaseDate: '2026-12-24' });
const many = <T,>(count: number, make: (n: number) => T) => Array.from({ length: count }, (_, n) => make(n));

const saves = [
  { name: 'preferences', limit: SETTINGS_SAVE_BYTES, send: savePreferences, method: 'PUT', list: 'capTiers',
    biggest: {
      capTiers: many(12, () => 'mega'), checkIn: { ticks: many(8, () => 'look') }, marketReads: { on: true },
      schedule: { morning: '07:30', evening: '18:30', morningDays: [0, 1, 2, 3, 4, 5, 6], days: [0, 1, 2, 3, 4, 5, 6], timezone: 'America/Argentina/ComodRivadavia', quietStart: '22:00', quietEnd: '07:00' },
    } },
  { name: 'alert settings', limit: SETTINGS_SAVE_BYTES, send: saveAlerts, method: 'PATCH', list: 'mutedSymbols',
    biggest: { mutedSymbols: many(100, code), mutedThemes: many(100, (n) => `${'株'.repeat(20)}${n}`) } },
  { name: 'a watchlist name', limit: SETTINGS_SAVE_BYTES, send: addWatch, method: 'POST', list: 'movementAlertPcts',
    biggest: { symbol: 'NVDA', targetPrice: 200, movementAlertPcts: [1, 2, 3, 5, 10, 15, 20], notes: note.repeat(10) } },
  { name: 'a broker file', limit: BOOK_SAVE_BYTES, send: importBroker, method: 'POST', list: 'holdings',
    biggest: { holdings: many(MAX_IMPORT_ROWS, row), ifHeld: 'skip', replace: many(MAX_IMPORT_ROWS, code) } },
  { name: 'a whole portfolio', limit: BOOK_SAVE_BYTES, send: savePortfolio, method: 'PUT', list: 'holdings',
    biggest: { holdings: many(MAX_IMPORT_ROWS, (n) => ({ ...row(n), notes: note })) } },
];
const ask = (method: string, body: BodyInit, headers: Record<string, string> = {}) =>
  new NextRequest('http://lyra.test/api/save', { method, body, headers, ...(body instanceof ReadableStream ? { duplex: 'half' as const } : {}) });

beforeEach(() => Object.assign(db, { signedIn: true, touched: 0, written: [] }));

describe.each(saves)('saving $name', ({ limit, send, method, biggest, list }) => {
  it('takes the biggest real save, with room to spare', async () => {
    const body = JSON.stringify(biggest);
    expect(bytes(body).byteLength).toBeLessThan(limit * 0.9);
    const response = await send(ask(method, body));
    expect(await response.json()).toMatchObject({ ok: true });
    expect(db.written.length).toBeGreaterThan(0);
  });

  it('refuses an oversized one in plain words and writes nothing', async () => {
    const response = await send(ask(method, JSON.stringify({ [list]: many(limit / 4, () => 9999) })));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ ok: false, error: 'That is too much to save at once, so nothing was saved. Send less and try again.' });
    expect(db.touched).toBe(0);
  });

  it('still asks a stranger to sign in first', async () => {
    db.signedIn = false;
    expect((await send(ask(method, 'x'.repeat(limit + 1)))).status).toBe(401);
  });
});

describe('counting a request', () => {
  /** Sent in pieces with no length, or with a length that is not true. */
  const pieces = (count: number, size: number) => {
    const state = { sent: 0 };
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (state.sent >= count) return controller.close();
        state.sent++;
        controller.enqueue(new Uint8Array(size).fill(0x20));
      },
    });
    return { state, body };
  };

  it('counts bytes, not characters', async () => {
    const text = JSON.stringify('株'.repeat(400));
    expect(text.length).toBeLessThan(1_000);
    expect(await readJsonCapped(ask('POST', text), 1_000)).toEqual({ tooLarge: true });
    expect(await readJsonCapped(ask('POST', text), bytes(text).byteLength)).toEqual({ body: '株'.repeat(400) });
  });

  it.each([{}, { 'content-length': '10' }])('stops part way through whatever length it was told: %o', async (headers) => {
    const { state, body } = pieces(1_000, 1_000);
    expect(await readJsonCapped(ask('POST', body, headers as Record<string, string>), 5_000)).toEqual({ tooLarge: true });
    expect(state.sent).toBeLessThan(20);
  });

  it('reads a character split across two pieces', async () => {
    const whole = bytes(JSON.stringify({ note: '株' }));
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(whole.slice(0, 10));
        controller.enqueue(whole.slice(10));
        controller.close();
      },
    });
    expect(await readJsonCapped(ask('POST', body), 1_000)).toEqual({ body: { note: '株' } });
  });

  it('says a body it cannot read is unreadable, not too large', async () => {
    expect(await readJsonCapped(ask('POST', '{"a":'), 1_000)).toEqual({ invalid: true });
    expect(await readJsonCapped(new NextRequest('http://lyra.test/api/save', { method: 'POST' }), 1_000)).toEqual({ invalid: true });
  });
});

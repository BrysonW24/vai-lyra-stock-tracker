/** Every company here is made up. The two reasons are pinned to the scan's own words by tests/test_name_check_words.py. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { checkNamesStillMatch, nameLine, NAMES_IN_ONE_MESSAGE, NAMES_SENDING_ROW, nameToldRow } from '../names-to-check';
import { SENDING_ROW } from '../scan-late';

const RENAMED = 'the provider calls it "Harbor Mining Limited", we call it "Kestrel Launch"';
const FUND = 'the symbol now trades as a fund (Harbor Daily ETF)';
const NOW = Date.parse('2026-12-22T17:00:00Z');
const NEXT_START = 10 * 60_000;

type Row = { claim_hash: string; state: string; claimed_at: string };
type Reasons = Record<string, string>;

/** The scan's runs, newest first, and read_claims with its primary key. */
function database(...runs: Reasons[]) {
  const db = { runs, rows: new Map<string, Row>(), refuse: '' };
  const refused = { data: null, error: { code: '57014' } };
  const scans: Record<string, unknown> = {};
  for (const name of ['select', 'eq', 'not', 'order']) scans[name] = () => scans;
  scans.limit = async (count: number) => (db.refuse === 'runs' ? refused : { data: db.runs.slice(0, count).map((reasons) => ({ reasons })), error: null });
  const claims = {
    select: () => ({
      in: (_key: string, hashes: string[]) => ({
        limit: async () => (db.refuse === 'claims' ? refused : { data: hashes.filter((hash) => db.rows.has(hash)).map((claim_hash) => ({ claim_hash })), error: null }),
      }),
    }),
    insert: async (row: Row) => {
      if (db.rows.has(row.claim_hash)) return { error: { code: '23505' } };
      db.rows.set(row.claim_hash, row);
      return { error: null };
    },
    update: (change: Partial<Row>) => ({
      eq: (_key: string, hash: string) => ({
        lt: (_column: string, before: string) => ({
          select: async () => {
            const row = db.rows.get(hash);
            if (!row || row.claimed_at >= before) return { data: [], error: null };
            Object.assign(row, change);
            return { data: [{ claim_hash: hash }], error: null };
          },
        }),
      }),
    }),
    upsert: async (rows: Row[]) => {
      if (db.refuse === 'record') return { error: { code: '57014' } };
      rows.forEach((row) => db.rows.set(row.claim_hash, row));
      return { error: null };
    },
  };
  return { db, client: { from: (table: string) => (table === 'stock_scanner_runs' ? scans : claims) } as unknown as SupabaseLike };
}

const send = vi.fn();
const messages = () => send.mock.calls.map(([url, init]) => ({ url: String(url), ...(JSON.parse(init.body) as { chat_id: string; text: string }) }));

beforeEach(() => {
  vi.stubEnv('OPS_TELEGRAM_BOT_TOKEN', 'ops-token');
  vi.stubEnv('OPS_TELEGRAM_CHAT_ID', '1');
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'readers-token');
  vi.stubEnv('TELEGRAM_CHAT_ID', '2');
  send.mockReset().mockImplementation(async () => new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', send);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a name that needs checking', () => {
  it('is told to the owner alone, once, however many scans hold it back', async () => {
    const { client } = database({ KSTL: RENAMED }, { KSTL: RENAMED });
    expect(await checkNamesStillMatch(client, NOW)).toBe('told');
    for (const later of [1, 6, 144, 1008]) expect(await checkNamesStillMatch(client, NOW + later * NEXT_START)).toBe('already_told');
    expect(messages()).toEqual([
      {
        url: 'https://api.telegram.org/botops-token/sendMessage',
        chat_id: '1',
        text: [
          'Lyra: a company name needs checking.',
          'KSTL: Lyra calls it "Kestrel Launch", but the price source now calls it "Harbor Mining Limited".',
          'Lyra gives no new score until the saved name is right.',
          'It has renamed nothing.',
          'Each ticker is sent once.',
        ].join('\n'),
      },
    ]);
  });

  it('is told on its own when another was told before it', async () => {
    const { db, client } = database({ KSTL: RENAMED }, { KSTL: RENAMED });
    await checkNamesStillMatch(client, NOW);
    db.runs = [{ KSTL: RENAMED, QZZQ: FUND }, { KSTL: RENAMED, QZZQ: FUND }];
    expect(await checkNamesStillMatch(client, NOW + NEXT_START)).toBe('told');
    expect(messages()[1]!.text).toContain('QZZQ: the price source now gives a fund, "Harbor Daily ETF".');
    expect(messages()[1]!.text).not.toContain('KSTL');
  });

  it('waits for a second scan to say the same', async () => {
    expect(await checkNamesStillMatch(database({ KSTL: RENAMED }, {}).client, NOW)).toBe('none');
    expect(await checkNamesStillMatch(database({ KSTL: RENAMED }).client, NOW)).toBe('none');
    expect(await checkNamesStillMatch(database({}, { KSTL: RENAMED }).client, NOW)).toBe('none');
    expect(send).not.toHaveBeenCalled();
  });

  it('goes over to the next start when there are many', async () => {
    const many = Object.fromEntries(Array.from({ length: NAMES_IN_ONE_MESSAGE + 2 }, (_, index) => [`Q${String(index).padStart(2, '0')}`, RENAMED]));
    const { client } = database(many, many);
    expect(await checkNamesStillMatch(client, NOW)).toBe('told');
    expect(await checkNamesStillMatch(client, NOW + NEXT_START)).toBe('told');
    expect(await checkNamesStillMatch(client, NOW + 2 * NEXT_START)).toBe('already_told');
    expect(messages().map(({ text }) => text.match(/^Q\d\d: /gm)!.length)).toEqual([NAMES_IN_ONE_MESSAGE, 2]);
  });
});

describe('nothing is sent', () => {
  it('for a ticker held back for another reason', async () => {
    const other = { KSTL: 'no new bar for 9 trading days', QZZQ: "the provider's close is 9.10 on 2026-12-21, our last stored close is 98.00" };
    expect(await checkNamesStillMatch(database(other, other).client, NOW)).toBe('none');
    expect(nameLine('KSTL', undefined)).toBeNull();
  });

  it('without the ops chat, and then nothing is read either', async () => {
    vi.stubEnv('OPS_TELEGRAM_CHAT_ID', '');
    const from = vi.fn();
    expect(await checkNamesStillMatch({ from } as unknown as SupabaseLike, NOW)).toBe('off');
    expect(from).not.toHaveBeenCalled();
  });

  it.each(['runs', 'claims'])('when the database refuses the read of the %s', async (refuse) => {
    const { db, client } = database({ KSTL: RENAMED }, { KSTL: RENAMED });
    db.refuse = refuse;
    expect(await checkNamesStillMatch(client, NOW)).toBe('unknown');
    expect(send).not.toHaveBeenCalled();
  });

  it('by a second start that overlaps the first', async () => {
    const { client } = database({ KSTL: RENAMED }, { KSTL: RENAMED });
    expect((await Promise.all([checkNamesStillMatch(client, NOW), checkNamesStillMatch(client, NOW)])).sort()).toEqual(['not_sent', 'told']);
    expect(send).toHaveBeenCalledTimes(1);
  });
});

it('is sent again at the next start when Telegram said no', async () => {
  const { db, client } = database({ KSTL: RENAMED }, { KSTL: RENAMED });
  send.mockImplementationOnce(async () => new Response('{}', { status: 502 }));
  expect(await checkNamesStillMatch(client, NOW)).toBe('not_sent');
  expect(db.rows.has(nameToldRow('KSTL'))).toBe(false);
  expect(await checkNamesStillMatch(client, NOW + NEXT_START)).toBe('told');
});

it('is sent again, never lost, when the mark could not be kept', async () => {
  const { db, client } = database({ KSTL: RENAMED }, { KSTL: RENAMED });
  db.refuse = 'record';
  expect(await checkNamesStillMatch(client, NOW)).toBe('told');
  db.refuse = '';
  expect(await checkNamesStillMatch(client, NOW + NEXT_START)).toBe('told');
  expect(await checkNamesStillMatch(client, NOW + 2 * NEXT_START)).toBe('already_told');
});

it('logs nothing, keeps no name, and never waits on the stopped-scan message', async () => {
  const said = (['log', 'info', 'warn', 'error'] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => undefined));
  const { db, client } = database({ KSTL: RENAMED }, { KSTL: RENAMED });
  db.rows.set(SENDING_ROW, { claim_hash: SENDING_ROW, state: 'held', claimed_at: new Date(NOW).toISOString() });
  expect(await checkNamesStillMatch(client, NOW)).toBe('told');
  said.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  expect([...db.rows.keys()].sort()).toEqual([SENDING_ROW, NAMES_SENDING_ROW, nameToldRow('KSTL')].sort());
  expect(JSON.stringify([...db.rows.values()])).not.toMatch(/KSTL|Kestrel|Harbor/);
});

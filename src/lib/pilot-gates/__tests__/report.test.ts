/** The pilot gate numbers: what is counted, who is left out, and what is shown when a read fails. */
import { describe, expect, it } from 'vitest';
import type { Totals } from '@/lib/messaging/ledger';
import { loadPilotGates, type PilotDb, type PilotQuery, type PilotSources } from '@/lib/pilot-gates/report';

type Row = Record<string, unknown>;

/** A table-backed stand-in that applies the filters, so a wrong filter gives a wrong number. */
function fakeDb(tables: Record<string, Row[]>, broken: string[] = []): PilotDb {
  return {
    from: (table) => ({
      select: () => {
        let rows = [...(tables[table] ?? [])];
        const query: PilotQuery = {
          eq: (c, v) => ((rows = rows.filter((r) => r[c] === v)), query),
          gt: (c, v) => ((rows = rows.filter((r) => (r[c] as number) > (v as number))), query),
          not: (c) => ((rows = rows.filter((r) => r[c] != null)), query),
          gte: (c, v) => ((rows = rows.filter((r) => String(r[c]) >= String(v))), query),
          in: (c, v) => ((rows = rows.filter((r) => v.includes(r[c]))), query),
          order: () => query,
          range: (from, to) => ((rows = rows.slice(from, to + 1)), query),
          then: (done, fail) =>
            Promise.resolve(broken.includes(table) ? { data: null, error: { code: 'x' } } : { data: rows, error: null }).then(done, fail),
        };
        return query;
      },
    }),
  };
}

const account = (n: number, extra: Row = {}) => ({ id: `p${n}`, auth_user_id: `u${n}`, is_test: false, ...extra });
const held = (user: string, extra: Row = {}) => ({ user_id: user, is_active: true, quantity: 2, stop_loss_price: null, take_profit_price: null, ...extra });

const tables = (): Record<string, Row[]> => ({
  people: [
    account(1), account(2), account(3), account(4),
    account(5, { is_test: true }),
    { id: 'c1', auth_user_id: null, is_test: false },
    { id: 'c2', auth_user_id: null, is_test: true },
  ],
  identities: [
    { kind: 'telegram', value: '100', person_id: 'p1' },
    { kind: 'telegram', value: '200', person_id: 'c1' },
    { kind: 'telegram', value: '300', person_id: 'c2' },
  ],
  circle_members: [{ chat_id: '100', person_id: 'p1' }],
  portfolio_positions: [held('u1'), held('u1'), held('u2', { stop_loss_price: 10 }), held('u3', { is_active: false }), held('u4', { quantity: 0 }), held('u5')],
  watchlist_items: [{ user_id: 'u3', is_active: true, target_price: 5 }, { user_id: 'u4', is_active: true, target_price: null }],
  holding_plans: [{ user_id: 'u1', level: 12 }, { user_id: 'u5', level: 12 }],
});

const sources = (over: Partial<PilotSources> = {}): PilotSources => ({
  db: fakeDb(tables()),
  memberIds: async () => ['100', '200', '300'],
  ledgerDay: async (back): Promise<Totals> => (back <= 3 ? { 'daily_read|telegram|accepted|all|code': 2, 'daily_read|telegram|accepted|small|code': 2, 'alert|app|failed|all|code': 1 } : {}),
  ...over,
});

const line = async (s: PilotSources, gate: number, label: RegExp) =>
  (await loadPilotGates(s))[gate - 1]!.lines.find((entry) => label.test(entry.label))!;

describe('gate 1', () => {
  it('counts days with a send and totals each type once', async () => {
    const read = await line(sources(), 1, /^daily read/);
    expect(read.value).toBe('3 of 7');
    expect(read.note).toBe('6 accepted, 0 failed');
    expect((await line(sources(), 1, /^alert/)).note).toBe('0 accepted, 3 failed');
    expect((await line(sources(), 1, /exam case/)).value).toBe('10 of 10');
  });

  it('says not enough data when the ledger is empty or unreadable', async () => {
    expect((await line(sources({ ledgerDay: async () => ({}) }), 1, /^Sends counted/)).value).toBeNull();
    const unread = await line(sources({ ledgerDay: async () => Promise.reject(new Error('no store')) }), 1, /^Sends counted/);
    expect(unread.value).toBeNull();
    expect(unread.note).toBe('The send ledger could not be read.');
  });
});

describe('gate 2', () => {
  it('counts members in the database and members joined to an account', async () => {
    expect((await line(sources(), 2, /Redis/)).value).toBe('3');
    expect((await line(sources(), 2, /also has on file/)).value).toBe('1 of 3');
    expect((await line(sources(), 2, /joined to an app account/)).value).toBe('1 of 3');
  });
});

describe('gate 3', () => {
  it('counts real readers once, and leaves test people out', async () => {
    // u1-u4 (u5 is test) plus the circle member with no account; the test circle member is left out.
    expect((await line(sources(), 3, /real holding/)).value).toBe('2 of 5 (40%)');
    // u1 by a plan level, u2 by a stop, u3 by a watch target.
    expect((await line(sources(), 3, /one rule/)).value).toBe('3 of 5 (60%)');
    expect((await line(sources(), 3, /Readers counted/)).value).toBe('4 accounts, 1 circle only');
  });

  it('leaves the canary account out, and shows no share for too few readers', async () => {
    const few = await line(sources({ canaryUserId: 'u1' }), 3, /real holding/);
    expect(few.value).toBeNull();
    expect(few.note).toBe('4 readers; a share is shown from 5.');
  });

  it.each(['people', 'portfolio_positions', 'holding_plans'])('shows no number when %s cannot be read', async (table) => {
    expect((await line(sources({ db: fakeDb(tables(), [table]) }), 3, /real holding/)).value).toBeNull();
  });

  it('reads past the first thousand rows', async () => {
    const many = Array.from({ length: 1200 }, (_, i) => account(i));
    const db = fakeDb({ ...tables(), people: many, portfolio_positions: many.map((p) => held(p.auth_user_id)) });
    expect((await line(sources({ db, memberIds: async () => [] }), 3, /real holding/)).value).toBe('1200 of 1200 (100%)');
  });
});

const NOW = Date.parse('2026-12-13T09:00:00Z');
const rating = (n: number, run: string, extra: Row = {}) => ({ generation_id: run, reader_ref: `r${n}`, user_id: null, rating: 'up', created_at: '2026-12-01T00:00:00.000Z', ...extra });
const sent = (user: string, cause: string, at: string, channel = 'telegram') => ({ user_id: user, cause, channel, sent_at: at });
const later = (extra: Record<string, Row[]>, over: Partial<PilotSources> = {}) => sources({ db: fakeDb({ ...tables(), ...extra }), now: NOW, ...over });

describe('gate 4', () => {
  const runs = [{ id: 'w', agent_name: 'weekly_report' }, { id: 'd', agent_name: 'daily_read' }];

  it('counts weekly review ratings apart, within four weeks, without test accounts', async () => {
    const s = later({
      ai_runs: runs,
      content_feedback: [
        rating(1, 'w'),
        rating(2, 'w', { rating: 'down' }),
        rating(3, 'w', { user_id: 'u5' }),
        rating(4, 'w', { created_at: '2026-10-01T00:00:00.000Z' }),
        rating(5, 'd'),
        rating(6, 'w', { rating: null }),
      ],
    });
    expect((await line(s, 4, /^Weekly review/)).value).toBe('1 up, 1 down, from 2 readers');
    expect((await line(s, 4, /^Ratings of other/)).value).toBe('1 up, 0 down, from 1 readers');
  });

  it('says not enough data with no weekly rating, and when ratings cannot be read', async () => {
    expect((await line(later({ ai_runs: runs, content_feedback: [rating(1, 'd')] }), 4, /^Weekly review/)).value).toBeNull();
    const broken = later({}, { db: fakeDb(tables(), ['content_feedback']) });
    expect((await line(broken, 4, /^Weekly review/)).note).toBe('Ratings could not be read.');
  });
});

describe('gate 5', () => {
  it('counts a scheduled message sent twice in one Sydney day, and nothing else', async () => {
    const s = later({
      message_log: [
        sent('u1', 'schedule:ai_briefing', '2026-12-12T09:00:00.000Z'),
        sent('u1', 'schedule:ai_briefing', '2026-12-12T09:05:00.000Z'),
        sent('u1', 'schedule:ai_briefing', '2026-12-12T09:05:00.000Z', 'app'),
        sent('u1', 'schedule:daily_digest', '2026-12-12T09:00:00.000Z'),
        // The next Sydney morning, still the same UTC day.
        sent('u1', 'schedule:ai_briefing', '2026-12-12T20:00:00.000Z'),
        sent('u1', 'schedule:daily_read_part', '2026-12-12T09:00:00.000Z'),
        sent('u1', 'rule:signal_alert', '2026-12-12T09:00:00.000Z'),
        sent('u1', 'rule:signal_alert', '2026-12-12T09:01:00.000Z'),
        sent('u5', 'schedule:ai_briefing', '2026-12-12T09:00:00.000Z'),
        sent('u1', 'schedule:ai_briefing', '2026-11-01T09:00:00.000Z'),
      ],
    });
    expect((await line(s, 5, /sent twice/)).value).toBe('1 repeats in 5 sends');
  });

  it('does not count a send that did not go: a failed try and then the read is one message, not a repeat', async () => {
    const s = later({
      message_log: [
        sent('u1', 'schedule:daily_read_not_delivered', '2026-12-12T09:00:00.000Z'),
        sent('u1', 'schedule:daily_read_not_delivered', '2026-12-12T09:10:00.000Z'),
        sent('u1', 'schedule:daily_read', '2026-12-12T09:30:00.000Z'),
      ],
    });
    expect((await line(s, 5, /sent twice/)).value).toBe('0 repeats in 1 sends');
  });

  it('says not enough data when nothing is logged, and gives no number for what is not recorded', async () => {
    expect((await line(later({}), 5, /sent twice/)).value).toBeNull();
    expect((await line(later({}), 5, /reflection/)).value).toBeNull();
    expect((await line(later({}), 5, /forced to retry/)).value).toBe('checked by hand');
    expect((await line(later({}), 3, /own rule/)).note).toContain('call_records');
  });
});

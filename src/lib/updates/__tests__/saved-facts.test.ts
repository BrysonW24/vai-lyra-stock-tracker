/**
 * The database's copy of a session's facts (migration 152). On 25 Dec 2026 the shared store stopped
 * answering: no read could be published, because the facts a read is checked against lived only there.
 * Pins that a session's facts are saved once and not written over, that old rows go, that "could not
 * say" is never taken for "none saved", and that a saved read is only given figures from its own facts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SessionFacts } from '@/lib/updates/facts';
import type { LatestRead } from '@/lib/updates/last-read';
import { KEEP_DAYS, loadFactsCopy, loadSavedReadFor, saveFactsCopy, withSavedFigures } from '@/lib/updates/saved-facts';
import type { PublishedRead } from '@/lib/updates/store';

const CLOSE = '2026-12-23T21:00:00Z';
const BEFORE = '2026-12-22T21:00:00Z';

function facts(session: string, hash: string, close = 101.8): SessionFacts {
  return {
    session, listed: 1, hash, computedAt: `${session}T22:01:00Z`,
    rows: [{
      symbol: 'NVDA', category: 'ai_infrastructure',
      stock_signals: [{ candle_time: CLOSE, signal_score: 72, signal_status: 'watchlist', volume_ratio: 1.2 }, { candle_time: BEFORE, signal_score: 68, signal_status: 'watchlist', volume_ratio: null }],
      stock_candles: [{ candle_time: CLOSE, close }, { candle_time: BEFORE, close: 100 }],
    }],
  };
}

const read: PublishedRead = {
  kind: 'market_read', session: '2026-12-23', factsHash: 'wed', publishedAt: '2026-12-23T22:03:00Z',
  figures: [{ title: 'The close', lines: ['1 closed higher.'] }], prose: 'One name closed higher.', proseNote: null, writer: null,
};

type Answer = { data?: unknown; error?: { code?: string } | null };
type Row = Record<string, unknown> & { session_day: string };

/** A database with the two tables, shaped as supabase-js answers. */
function database(tables: Record<string, Row[]> = {}, refuse: Answer['error'] = null) {
  const asked: string[] = [];
  const rows = (table: string) => (tables[table] ??= []);
  const client = {
    from: (table: string) => ({
      upsert: async (row: Row, options: { onConflict: string; ignoreDuplicates?: boolean }): Promise<Answer> => {
        asked.push(`upsert ${table}${options.ignoreDuplicates ? ' keeping the first' : ' replacing'}`);
        if (refuse) return { error: refuse };
        const at = rows(table).findIndex((kept) => kept.session_day === row.session_day);
        if (at < 0) rows(table).push(row);
        else if (!options.ignoreDuplicates) rows(table)[at] = row;
        return { error: null };
      },
      select: () => ({
        eq: (column: string, value: string) => ({
          limit: async (count: number): Promise<Answer> => {
            asked.push(`select ${table} where ${column} is ${value}`);
            if (refuse) return { error: refuse };
            return { data: rows(table).filter((row) => row[column] === value).slice(0, count), error: null };
          },
        }),
      }),
      delete: () => ({
        lt: async (column: string, value: string): Promise<Answer> => {
          asked.push(`delete ${table} where ${column} before ${value}`);
          if (refuse) return { error: refuse };
          tables[table] = rows(table).filter((row) => !((row[column] as string) < value));
          return { error: null };
        },
      }),
    }),
  };
  return { client, tables, asked };
}

afterEach(() => vi.restoreAllMocks());

describe("a session's facts in the database", () => {
  it('are saved once: a later computation of the same session does not write over them', async () => {
    const db = database();
    expect(await saveFactsCopy(facts('2026-12-23', 'first'), {}, db.client)).toBe(true);
    expect(await saveFactsCopy(facts('2026-12-23', 'second', 103), {}, db.client)).toBe(true);
    expect(await loadFactsCopy('2026-12-23', db.client)).toMatchObject({ hash: 'first', computedAt: '2026-12-23T22:01:00Z' });
    expect(db.tables.published_read_facts).toHaveLength(1);
  });

  it('are replaced only when asked to: the rewrite from the final volume', async () => {
    const db = database();
    await saveFactsCopy(facts('2026-12-23', 'first'), {}, db.client);
    expect(await saveFactsCopy(facts('2026-12-23', 'final', 103), { replace: true }, db.client)).toBe(true);
    expect(await loadFactsCopy('2026-12-23', db.client)).toMatchObject({ hash: 'final' });
  });

  it(`deletes rows more than ${KEEP_DAYS} days older than the session saved, counted from the session and not the clock`, async () => {
    const db = database({ published_read_facts: [{ session_day: '2026-11-20' }, { session_day: '2026-11-23' }, { session_day: '2026-12-22' }] });
    await saveFactsCopy(facts('2026-12-23', 'wed'), {}, db.client);
    expect(db.asked.at(-1)).toBe('delete published_read_facts where session_day before 2026-11-23');
    expect(db.tables.published_read_facts.map((row) => row.session_day)).toEqual(['2026-11-23', '2026-12-22', '2026-12-23']);
  });

  it('says "none" only when the database answered with no row', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await loadFactsCopy('2026-12-23', database().client)).toBeNull();
    // Not applied yet, failing, or no database at all: it could not say, which is not "none saved".
    expect(await loadFactsCopy('2026-12-23', database({}, { code: '42P01' }).client)).toBe('unreadable');
    expect(await loadFactsCopy('2026-12-23', { from: () => { throw new Error('network'); } })).toBe('unreadable');
    expect(await loadFactsCopy('2026-12-23', null)).toBe('unreadable');
  });

  it('never throws on a save, and reports it as not saved', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await saveFactsCopy(facts('2026-12-23', 'wed'), {}, database({}, { code: '42P01' }).client)).toBe(false);
    expect(await saveFactsCopy(facts('2026-12-23', 'wed'), {}, { from: () => { throw new Error('network'); } })).toBe(false);
    expect(await saveFactsCopy(facts('2026-12-23', 'wed'), {}, null)).toBe(false);
    // The outcome only: no row's contents are logged.
    expect(warned.mock.calls.flat().join(' ')).not.toContain('NVDA');
  });

  it('are not used when the row is damaged, or is not the session or the hash it is filed under', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const whole = facts('2026-12-23', 'wed');
    const row = (over: Partial<Row>): Row => ({ session_day: '2026-12-23', facts: whole, facts_hash: 'wed', ...over });
    const load = (kept: Row) => loadFactsCopy('2026-12-23', database({ published_read_facts: [kept] }).client);
    expect(await load(row({}))).toMatchObject({ hash: 'wed' });
    expect(await load(row({ facts: { ...whole, rows: 'gone' } }))).toBe('unreadable');
    expect(await load(row({ facts: facts('2026-12-22', 'wed') }))).toBe('unreadable');
    expect(await load(row({ facts_hash: 'other' }))).toBe('unreadable');
  });
});

describe("one session's saved read", () => {
  it('is the read filed under that session, and nothing when there is none or it is damaged', async () => {
    const db = database({ published_reads: [{ session_day: '2026-12-23', read }, { session_day: '2026-12-22', read: { ...read, figures: 'gone' } }] });
    expect(await loadSavedReadFor('2026-12-23', db.client)).toEqual(read);
    expect(await loadSavedReadFor('2026-12-22', db.client)).toBeNull();
    expect(await loadSavedReadFor('2026-12-21', db.client)).toBeNull();
    expect(await loadSavedReadFor('2026-12-23', database({}, { code: '42P01' }).client)).toBeNull();
    expect(await loadSavedReadFor('2026-12-23', null)).toBeNull();
  });
});

describe('the figures of a saved read', () => {
  const saved: LatestRead = { read, figures: null, failed: { lastGoodAt: null, saved: true } };

  it('are drawn from the facts saved for its session, when they are the facts it quotes', async () => {
    const withFigures = await withSavedFigures(saved, async () => facts('2026-12-23', 'wed'));
    expect(withFigures?.figures?.computedAt).toBe('2026-12-23T22:01:00Z');
    expect(withFigures?.figures?.view.names).toBe(1);
    // Still the saved read, so the page still says which day it is from.
    expect(withFigures?.failed).toEqual({ lastGoodAt: null, saved: true });
  });

  it("are left out when the saved facts are another read's, are missing, or cannot be read", async () => {
    expect(await withSavedFigures(saved, async () => facts('2026-12-23', 'other'))).toBe(saved);
    expect(await withSavedFigures(saved, async () => null)).toBe(saved);
    expect(await withSavedFigures(saved, async () => { throw new Error('database away'); })).toBe(saved);
  });

  it('asks the database nothing unless the read shown is the saved copy', async () => {
    const asked = vi.fn(async () => facts('2026-12-23', 'wed'));
    const fromStore: LatestRead = { read, figures: null };
    const kept: LatestRead = { read, figures: null, failed: { lastGoodAt: '2026-12-23T22:10:00Z' } };
    const none: LatestRead = { read: null, figures: null, failed: { lastGoodAt: null } };
    for (const latest of [fromStore, kept, none, null]) expect(await withSavedFigures(latest, asked)).toBe(latest);
    expect(asked).not.toHaveBeenCalled();
  });
});

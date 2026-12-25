/**
 * The database's copy of each published read (migration 147). On 25 Dec 2026 the shared store stopped
 * answering and the Updates page had no read to show. The copy is written at publish and read back
 * only then; a refused write never throws, and a damaged row is no read at all.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COPY_LIMIT_MS, loadSavedRead, saveReadCopy } from '@/lib/updates/saved-read';
import type { PublishedRead } from '@/lib/updates/store';

const friday: PublishedRead = {
  kind: 'market_read', session: '2026-12-11', factsHash: 'fri', publishedAt: '2026-12-11T22:10:00Z',
  figures: [{ title: 'The session', lines: ['41 closed higher, 20 lower, 3 flat.'] }],
  prose: 'Forty-one names closed higher.', proseNote: null, writer: { provider: 'local', model: 'made-up-model' },
};

type Answer = { data?: unknown; error?: { code?: string } | null };

/** A database with one table, shaped as supabase-js answers. */
function database(rows: Array<{ session_day: string; read: unknown }> = [], refuse: Answer['error'] = null) {
  const asked: string[] = [];
  const client = {
    from: (table: string) => ({
      upsert: async (row: { session_day: string; read: unknown }, options: { onConflict: string }): Promise<Answer> => {
        asked.push(`upsert ${table} on ${options.onConflict}`);
        if (refuse) return { error: refuse };
        const at = rows.findIndex((kept) => kept.session_day === row.session_day);
        if (at >= 0) rows[at] = row;
        else rows.push(row);
        return { error: null };
      },
      select: (columns: string) => ({
        order: (column: string, { ascending }: { ascending: boolean }) => ({
          limit: async (count: number): Promise<Answer> => {
            asked.push(`select ${columns} from ${table} by ${column} ${ascending ? 'up' : 'down'} limit ${count}`);
            if (refuse) return { error: refuse };
            return { data: [...rows].sort((a, b) => (a.session_day < b.session_day ? 1 : -1)).slice(0, count), error: null };
          },
        }),
      }),
    }),
  };
  return { client, rows, asked };
}

afterEach(() => vi.restoreAllMocks());

describe('the copy written at publish', () => {
  it('is one row per session, replaced when that session is published again', async () => {
    const db = database();
    expect(await saveReadCopy(friday, db.client)).toBe(true);
    expect(await saveReadCopy({ ...friday, prose: 'Written again from the final volume.', updatedAt: '2026-12-12T01:00:00Z' }, db.client)).toBe(true);
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({ session_day: '2026-12-11', published_at: '2026-12-11T22:10:00Z', read: { prose: 'Written again from the final volume.' } });
    expect(db.asked).toEqual(['upsert published_reads on session_day', 'upsert published_reads on session_day']);
  });

  it('never throws: a table not applied yet, a database that fails and no database at all are each just not saved', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await saveReadCopy(friday, database([], { code: '42P01' }).client)).toBe(false);
    expect(await saveReadCopy(friday, { from: () => { throw new Error('network'); } })).toBe(false);
    expect(await saveReadCopy(friday, null)).toBe(false);
    // The outcome is logged, never the read's words.
    expect(warned.mock.calls.map(([line]) => JSON.parse(line as string))).toEqual([
      { at: 'published_reads', event: 'copy_not_saved', code: '42P01' },
      { at: 'published_reads', event: 'copy_not_saved', code: 'error' },
    ]);
  });
});

describe('a database that never answers', () => {
  /** Every call hangs for good, as a lost connection does. */
  const silent = { from: () => ({ upsert: () => new Promise(() => undefined), select: () => ({ order: () => ({ limit: () => new Promise(() => undefined) }) }) }) };

  it('is given a short limit, then counts as not saved and nothing to show', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const started = Date.now();
    expect(await saveReadCopy(friday, silent, 20)).toBe(false);
    expect(await loadSavedRead(silent, 20)).toBeNull();
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(warned.mock.calls.map(([line]) => JSON.parse(line as string))).toEqual([
      { at: 'published_reads', event: 'copy_not_saved', code: 'timed_out' },
      { at: 'published_reads', event: 'copy_not_read', code: 'timed_out' },
    ]);
  });

  it('has a limit of its own, no longer than the store is given', () => {
    expect(COPY_LIMIT_MS).toBeGreaterThan(0);
    expect(COPY_LIMIT_MS).toBeLessThanOrEqual(1_500);
  });
});

describe('the copy read back', () => {
  it('is the newest session, exactly as it was published', async () => {
    const db = database();
    await saveReadCopy(friday, db.client);
    await saveReadCopy({ ...friday, session: '2026-12-14', factsHash: 'mon' }, db.client);
    await saveReadCopy({ ...friday, session: '2026-12-10', factsHash: 'thu' }, db.client);
    expect(await loadSavedRead(db.client)).toEqual({ ...friday, session: '2026-12-14', factsHash: 'mon' });
    expect(db.asked.at(-1)).toBe('select session_day, read from published_reads by session_day down limit 1');
  });

  it('is null when nothing is saved, when the database refuses or fails, and with no database', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await loadSavedRead(database().client)).toBeNull();
    expect(await loadSavedRead(database([{ session_day: '2026-12-11', read: friday }], { code: '42P01' }).client)).toBeNull();
    expect(await loadSavedRead({ from: () => { throw new Error('network'); } })).toBeNull();
    expect(await loadSavedRead(null)).toBeNull();
  });

  it('is null for a damaged row or one filed under another day: never half a read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { figures: _figures, ...noFigures } = friday;
    expect(await loadSavedRead(database([{ session_day: '2026-12-11', read: noFigures }]).client)).toBeNull();
    expect(await loadSavedRead(database([{ session_day: '2026-12-11', read: 'not a read' }]).client)).toBeNull();
    expect(await loadSavedRead(database([{ session_day: '2026-12-14', read: friday }]).client)).toBeNull();
  });
});

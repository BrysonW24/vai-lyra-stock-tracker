import { describe, expect, it } from 'vitest';
import { fetchAllRows } from '@/lib/supabase/paging';

/**
 * PostgREST returns at most 1000 rows a request, silently. The public track record asked for 5000,
 * got 1000 of 1,587, and published that as the all-time record. This is the read that fixes it.
 */
const table = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }));
const pager = (rows: { id: number }[], cap = 1000) => {
  const seen: Array<[number, number]> = [];
  const fetchPage = async (from: number, to: number) => {
    seen.push([from, to]);
    return { data: rows.slice(from, Math.min(to + 1, from + cap)), error: null };
  };
  return { fetchPage, seen };
};

describe('fetchAllRows', () => {
  it('reads past the 1000-row cap until a short page', async () => {
    const { fetchPage, seen } = pager(table(1587));
    const { rows, complete } = await fetchAllRows(fetchPage);
    expect(rows).toHaveLength(1587);
    expect(complete).toBe(true);
    expect(seen).toEqual([[0, 999], [1000, 1999]]);
  });

  it('asks for one more page when the count lands exactly on a page boundary', async () => {
    const { fetchPage, seen } = pager(table(2000));
    const { rows, complete } = await fetchAllRows(fetchPage);
    expect(rows).toHaveLength(2000);
    expect(complete).toBe(true);
    expect(seen).toHaveLength(3);
  });

  it('says so when a later page fails - a partial set is never reported as complete', async () => {
    let call = 0;
    const { rows, complete } = await fetchAllRows(async (from) => {
      call += 1;
      return call === 1 ? { data: table(1000).map((r) => ({ id: r.id + from })), error: null } : { data: null, error: { message: 'boom' } };
    });
    expect(rows).toHaveLength(1000);
    expect(complete).toBe(false);
  });

  it('says so when the page budget runs out before the data does', async () => {
    const { fetchPage } = pager(table(5000));
    const { rows, complete } = await fetchAllRows(fetchPage, { maxPages: 2 });
    expect(rows).toHaveLength(2000);
    expect(complete).toBe(false);
  });

  describe('several pages at once', () => {
    /** Later pages answer first, as a real database may. Counts how many are waiting together. */
    const backwards = (rows: { id: number }[]) => {
      const { fetchPage, seen } = pager(rows);
      const waiting = { now: 0, most: 0 };
      return {
        seen,
        waiting,
        fetchPage: async (from: number, to: number) => {
          waiting.most = Math.max(waiting.most, ++waiting.now);
          for (let turn = 0; turn < 20 - from / 1000; turn++) await Promise.resolve();
          waiting.now -= 1;
          return fetchPage(from, to);
        },
      };
    };

    it.each([0, 999, 1000, 1001, 6000, 7350])('gives the same %i rows in the same order as one at a time', async (count) => {
      const alone = await fetchAllRows(pager(table(count)).fetchPage);
      const { fetchPage, waiting } = backwards(table(count));
      expect(await fetchAllRows(fetchPage, { atOnce: 5 })).toEqual(alone);
      expect(alone).toEqual({ rows: table(count), complete: true });
      expect(waiting.most).toBeLessThanOrEqual(5);
    });

    it('reads the first page alone, then five together', async () => {
      const short = backwards(table(400));
      await fetchAllRows(short.fetchPage, { atOnce: 5 });
      expect(short.seen).toEqual([[0, 999]]);
      const long = backwards(table(7350));
      await fetchAllRows(long.fetchPage, { atOnce: 5 });
      expect(long.waiting.most).toBe(5);
    });

    it('is not complete when a page in the middle fails, and never keeps the rows after it', async () => {
      const { fetchPage } = pager(table(5000));
      const answer = await fetchAllRows(async (from, to) => (from === 2000 ? { data: null, error: { message: 'boom' } } : fetchPage(from, to)), { atOnce: 5 });
      expect(answer).toEqual({ rows: table(2000), complete: false });
    });

    it('passes on a page that throws, unless it lies beyond the end', async () => {
      const throwsAt = (at: number, rows: number) => {
        const { fetchPage } = pager(table(rows));
        return fetchAllRows(async (from, to) => {
          if (from === at) throw new Error('connection reset');
          return fetchPage(from, to);
        }, { atOnce: 5 });
      };
      await expect(throwsAt(2000, 5000)).rejects.toThrow('connection reset');
      expect((await throwsAt(4000, 1500)).complete).toBe(true);
    });

    it('stops at the page budget', async () => {
      const { fetchPage, seen } = pager(table(9000));
      expect(await fetchAllRows(fetchPage, { maxPages: 3, atOnce: 5 })).toEqual({ rows: table(3000), complete: false });
      expect(seen).toHaveLength(3);
    });
  });

  it('handles an empty table', async () => {
    expect(await fetchAllRows(pager([]).fetchPage)).toEqual({ rows: [], complete: true });
  });
});

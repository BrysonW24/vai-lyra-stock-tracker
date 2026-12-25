/** Today's idea for one reader: nothing at a weekend, and a failed read is never shown as "nothing today". */
import { beforeEach, describe, expect, it } from 'vitest';
import { resetCacheForTests } from '@/lib/cache';
import { readTodaysIdea } from '@/lib/loop/read-idea';

/** A client whose every read ends as the database would end it: with rows, or with an error. */
const client = (answer: { data: unknown[] | null; error: unknown }) => {
  const asked: string[] = [];
  const chain: Record<string, unknown> = {};
  const step = () => chain;
  for (const name of ['select', 'eq', 'in', 'or', 'gte', 'gt', 'lt', 'lte', 'order', 'limit', 'range', 'not', 'is', 'neq']) chain[name] = step;
  chain.then = (done: (value: typeof answer) => unknown) => Promise.resolve(answer).then(done);
  return { asked, from: (table: string) => (asked.push(table), chain) };
};

beforeEach(() => resetCacheForTests());

describe("today's idea, read for one reader", () => {
  it('shows no company on a Saturday in Sydney, and reads nothing of theirs', async () => {
    const db = client({ data: [], error: null });
    // Saturday 26 December 2026, 1pm in Sydney.
    expect(await readTodaysIdea(db, 'reader-1', Date.parse('2026-12-26T02:00:00Z'))).toEqual({ state: 'none' });
    expect(db.asked).toEqual([]);
  });

  it('says the read failed when the database gives errors, never that there is nothing today', async () => {
    const db = client({ data: null, error: { message: 'down' } });
    // Thursday 24 December 2026, 1pm in Sydney.
    expect(await readTodaysIdea(db, 'reader-1', Date.parse('2026-12-24T02:00:00Z'))).toEqual({ state: 'failed' });
  });

  it('keeps nothing from a failed read, so the next open asks the database again', async () => {
    const db = client({ data: null, error: { message: 'down' } });
    const thursday = Date.parse('2026-12-24T02:00:00Z');
    await readTodaysIdea(db, 'reader-1', thursday);
    const first = db.asked.filter((table) => table === 'stock_tickers').length;
    await readTodaysIdea(db, 'reader-1', thursday);
    expect(first).toBeGreaterThan(0);
    expect(db.asked.filter((table) => table === 'stock_tickers').length).toBe(first * 2);
  });

  it('reads the reader\'s own holdings, watchlist and mutes on every open', async () => {
    const db = client({ data: null, error: { message: 'down' } });
    const thursday = Date.parse('2026-12-24T02:00:00Z');
    await readTodaysIdea(db, 'reader-1', thursday);
    await readTodaysIdea(db, 'reader-1', thursday);
    for (const table of ['portfolio_positions', 'watchlist_items', 'user_alert_preferences']) expect(db.asked.filter((asked) => asked === table)).toHaveLength(2);
  });

  it('still counts Friday evening in New York as Saturday in Sydney', async () => {
    const db = client({ data: [], error: null });
    // Friday 25 December 2026, 8pm in New York: Saturday 26 December, noon in Sydney.
    expect(await readTodaysIdea(db, 'reader-1', Date.parse('2026-12-26T01:00:00Z'))).toEqual({ state: 'none' });
  });
});

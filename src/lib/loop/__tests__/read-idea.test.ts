/** Today's idea for one reader: nothing at a weekend, and a failed read is never shown as "nothing today". */
import { describe, expect, it } from 'vitest';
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

  it('still counts Friday evening in New York as Saturday in Sydney', async () => {
    const db = client({ data: [], error: null });
    // Friday 25 December 2026, 8pm in New York: Saturday 26 December, noon in Sydney.
    expect(await readTodaysIdea(db, 'reader-1', Date.parse('2026-12-26T01:00:00Z'))).toEqual({ state: 'none' });
  });
});

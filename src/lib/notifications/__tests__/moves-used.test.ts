import { describe, expect, it } from 'vitest';
import { movesUsed, readMovesUsed } from '../moves-used';

/** A client that answers the one question asked, and remembers how it was asked. */
function client(answer: { data?: unknown; error?: unknown }) {
  const asked: unknown[][] = [];
  const node: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'order']) node[method] = (...args: unknown[]) => { asked.push([method, ...args]); return node; };
  node.limit = async () => ({ data: null, error: null, ...answer });
  return { db: { from: () => node }, asked };
}

describe('the moves a holding has used', () => {
  it('reads the size and the way from the key the scanner writes, an ASX ticker included', () => {
    expect(movesUsed(['portfolio_price_move:NVDA:up:5', 'portfolio_price_move:NVDA:down:10', 'portfolio_price_move:BHP.AX:up:15'])).toEqual({ NVDA: [5, -10], 'BHP.AX': [15] });
  });

  it('leaves out every other key, and a row with none', () => {
    expect(movesUsed([null, undefined, 'watchlist_price_move:NVDA:up:5', 'reader_level:NVDA:above:100.00:2026-12-24'])).toEqual({});
  });

  it('asks for the reader\'s own rows alone', async () => {
    const { db, asked } = client({ data: [{ dedupe_key: 'portfolio_price_move:NVDA:up:5' }] });
    expect(await readMovesUsed(db, 'u1')).toEqual({ NVDA: [5] });
    expect(asked).toContainEqual(['eq', 'user_id', 'u1']);
  });

  it('is null, never none used, when the read fails or may be cut short', async () => {
    expect(await readMovesUsed(client({ error: { message: 'boom' } }).db, 'u1')).toBeNull();
    expect(await readMovesUsed({ from: () => { throw new Error('down'); } }, 'u1')).toBeNull();
    expect(await readMovesUsed(client({ data: Array(1000).fill({ dedupe_key: 'portfolio_price_move:NVDA:up:5' }) }).db, 'u1')).toBeNull();
  });
});

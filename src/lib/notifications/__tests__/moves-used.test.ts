import { describe, expect, it } from 'vitest';
import { movesUsed, readMovesUsed, sortMoves } from '../moves-used';

const NOW = Date.parse('2026-12-26T00:00:00Z');
const row = (dedupe_key: unknown, created_at: unknown = '2026-12-20T00:00:00Z') => ({ dedupe_key, created_at });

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
    expect(movesUsed([row('portfolio_price_move:NVDA:up:5'), row('portfolio_price_move:NVDA:down:10'), row('portfolio_price_move:BHP.AX:up:15')], NOW)).toEqual({
      NVDA: [{ step: 5, recent: true }, { step: -10, recent: true }],
      'BHP.AX': [{ step: 15, recent: true }],
    });
  });

  it('is recent for 30 days, and when its time cannot be read', () => {
    const recent = (at: unknown) => movesUsed([row('portfolio_price_move:NVDA:up:10', at)], NOW).NVDA![0]!.recent;
    expect(recent('2026-11-26T00:00:01Z')).toBe(true);
    expect(recent('2026-11-25T23:59:59Z')).toBe(false);
    expect(recent(null)).toBe(true);
    expect(recent('not a time')).toBe(true);
  });

  it('leaves out every other key, and a row with none', () => {
    expect(movesUsed([row(null), {}, row('watchlist_price_move:NVDA:up:5'), row('reader_level:NVDA:above:100.00:2026-12-24')], NOW)).toEqual({});
  });

  it("asks for the reader's own rows alone", async () => {
    const { db, asked } = client({ data: [row('portfolio_price_move:NVDA:up:5')] });
    expect(await readMovesUsed(db, 'u1', NOW)).toEqual({ NVDA: [{ step: 5, recent: true }] });
    expect(asked).toContainEqual(['eq', 'user_id', 'u1']);
  });

  it('is null, never none used, when the read fails or may be cut short', async () => {
    expect(await readMovesUsed(client({ error: { message: 'boom' } }).db, 'u1')).toBeNull();
    expect(await readMovesUsed({ from: () => { throw new Error('down'); } }, 'u1')).toBeNull();
    expect(await readMovesUsed(client({ data: Array(1000).fill(row('portfolio_price_move:NVDA:up:5')) }).db, 'u1')).toBeNull();
  });
});

describe('which sizes can still be sent', () => {
  const SIZES = [-20, -15, -10, -5, 5, 10, 15, 20];

  it('holds back the smaller sizes the same way while a bigger one is recent, and never the other way', () => {
    expect(sortMoves(SIZES, [{ step: 10, recent: true }])).toEqual({ open: [-20, -15, -10, -5, 15, 20], used: [10], heldBack: [5] });
    expect(sortMoves(SIZES, [{ step: -15, recent: true }])).toEqual({ open: [-20, 5, 10, 15, 20], used: [-15], heldBack: [-10, -5] });
  });

  it('gives the smaller sizes back after that, and never the used one', () => {
    expect(sortMoves(SIZES, [{ step: 10, recent: false }])).toEqual({ open: [-20, -15, -10, -5, 5, 15, 20], used: [10], heldBack: [] });
  });
});

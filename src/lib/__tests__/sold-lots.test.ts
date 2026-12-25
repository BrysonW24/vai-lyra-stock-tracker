/** Which sales of a broker file are new, which are already kept, and how kept ones are read back for the return. */
import { describe, expect, it } from 'vitest';
import { parseBrokerFiles, splitCsv } from '@/lib/portfolio-import/parse';
import { isSoldLot, planSales, soldFromLots, soldLots, type FileSale, type SoldLot, type StoredLot } from '@/lib/true-return/sold-lots';

const sale = (over: Partial<FileSale> = {}): FileSale => ({
  symbol: 'CBA.AX', currency: 'AUD', soldOn: '2026-05-04', shares: 10, price: 150, fee: 10, tradeNumber: null,
  pieces: [{ shares: 10, boughtOn: '2025-02-03', cost: 1010 }], ...over,
});
let id = 0;
const kept = (...sales: FileSale[]): StoredLot[] => soldLots(sales).map((lot) => ({ ...lot, id: `row-${(id += 1)}` }));
/** A row of the table's own kind for a sale nobody could cost. */
const uncosted = (one: FileSale): StoredLot[] => kept(one).map((lot) => ({ ...lot, boughtOn: null, cost: null }));
const plan = (sales: FileSale[], stored: StoredLot[] = []) => planSales(soldLots(sales), stored);
/** What the table holds once a plan is carried out. */
const after = (stored: StoredLot[], sales: FileSale[]) => {
  const { insert, undo } = plan(sales, stored);
  return [...stored.filter((row) => !undo.includes(row.id)), ...insert.map((lot) => ({ ...lot, id: `row-${(id += 1)}` }))];
};

describe('soldLots', () => {
  it('writes a row for each purchase a sale used, sharing what it brought in and its fee', () => {
    const rows = soldLots([sale({ pieces: [{ shares: 4, boughtOn: '2025-02-03', cost: 404 }, { shares: 6, boughtOn: '2025-03-03', cost: 666 }] })]);
    expect(rows.map(({ quantity, cost, proceeds, piece }) => [quantity, cost, proceeds, piece])).toEqual([[4, 404, 596, 1], [6, 666, 894, 2]]);
    expect(new Set(rows.map(({ fingerprint }) => fingerprint))).toEqual(new Set(['2026-05-04|CBA.AX|sell|10|150|1']));
  });

  it('writes nothing for a sale no purchase matches', () => {
    expect(soldLots([sale({ pieces: [] })])).toEqual([]);
  });

  it('writes one whole row, with no purchase, for a sale of a share the files sell more of than they show bought', () => {
    const rows = soldLots([sale({ symbol: 'BHP.AX' })], [sale({ pieces: [] }), sale({ pieces: [] })]);
    expect(rows.slice(1)).toEqual([
      { symbol: 'CBA.AX', currency: 'AUD', quantity: 10, boughtOn: null, cost: null, soldOn: '2026-05-04', proceeds: 1490, tradeNumber: null, fingerprint: '2026-05-04|CBA.AX|sell|10|150|1', piece: 1 },
      { symbol: 'CBA.AX', currency: 'AUD', quantity: 10, boughtOn: null, cost: null, soldOn: '2026-05-04', proceeds: 1490, tradeNumber: null, fingerprint: '2026-05-04|CBA.AX|sell|10|150|2', piece: 1 },
    ]);
    expect(rows.every(isSoldLot)).toBe(true);
  });
});

describe('planSales', () => {
  it('counts a file read twice once, with a trade number or without', () => {
    for (const one of [sale(), sale({ tradeNumber: 'commsec:123' })]) {
      expect(plan([one], kept(one))).toEqual({ insert: [], undo: [], added: 0, already: 1 });
    }
  });

  it('keeps both of two equal sales in a day, and neither twice', () => {
    expect(plan([sale(), sale()])).toMatchObject({ added: 2 });
    expect(plan([sale(), sale()], kept(sale()))).toMatchObject({ added: 1, already: 1, undo: [] });
    expect(plan([sale()], kept(sale(), sale()))).toMatchObject({ added: 0, already: 1, insert: [] });
  });

  it('goes by the trade number alone when both have one', () => {
    const stored = kept(sale({ tradeNumber: 'commsec:123' }));
    // One broker's files can write the day and the price differently.
    expect(plan([sale({ tradeNumber: 'commsec:123', soldOn: '2026-05-06', price: 150.004 })], stored)).toMatchObject({ added: 0, already: 1, insert: [] });
    expect(plan([sale({ tradeNumber: 'commsec:124' })], stored)).toMatchObject({ added: 1, already: 0 });
  });

  it('knows a numbered sale from the same one with no number, either way round', () => {
    const numbered = sale({ tradeNumber: 'commsec:123' });
    expect(plan([numbered], kept(sale()))).toMatchObject({ added: 0, already: 1, insert: [] });
    expect(plan([sale()], kept(numbered))).toMatchObject({ added: 0, already: 1, insert: [] });
    // Kept one at a time, each is the first of its day; read together they are the first and the second.
    const two = [...kept(numbered), ...kept(sale({ tradeNumber: 'commsec:124' }))];
    expect(plan([sale(), sale(), sale()], two)).toMatchObject({ added: 1, already: 2 });
  });

  it('lets an exact match go first, so a looser one cannot take its place', () => {
    const [, second] = kept(sale(), sale());
    const now = after([second], [sale(), sale()]);
    expect(now.map(({ fingerprint }) => fingerprint.slice(-1)).sort()).toEqual(['1', '2']);
  });

  it.each([
    ['fewer places in the price', { price: 150.1234 }, { price: 150.12 }],
    ['more places in the price', { price: 150.12 }, { price: 150.1234 }],
    ['fewer places in the count', { shares: 10.12346, pieces: [{ shares: 10.12346, boughtOn: '2025-02-03', cost: 1010 }] }, { shares: 10.12, pieces: [{ shares: 10.12, boughtOn: '2025-02-03', cost: 1010 }] }],
  ])('knows a sale with no number when the next file writes %s', (_what, first, next) => {
    expect(plan([sale(next)], kept(sale(first)))).toEqual({ insert: [], undo: [], added: 0, already: 1 });
    expect(plan([sale({ ...next, tradeNumber: 'commsec:123' })], kept(sale(first)))).toMatchObject({ insert: [], added: 0, already: 1 });
  });

  it.each([['price', { price: 150.13 }], ['share count', { shares: 10.5 }], ['day', { soldOn: '2026-05-05' }], ['share', { symbol: 'BHP.AX' }]])('still saves another sale whose %s is really different', (_what, other) => {
    expect(plan([sale({ price: 150.12, ...other })], kept(sale({ price: 150.12 })))).toMatchObject({ added: 1, already: 0 });
  });

  it('takes the exact sale before one that only rounds to it', () => {
    const two = [sale({ price: 0.05 }), sale({ price: 0.052 })];
    expect(plan([...two].reverse(), kept(...two))).toEqual({ insert: [], undo: [], added: 0, already: 2 });
  });

  it('keeps a sale with no purchase once, replaces it when a longer file shows the purchase, and not the other way', () => {
    const bare = soldLots([], [sale({ pieces: [] })]);
    const first = planSales(bare, []);
    expect(first).toEqual({ insert: bare, undo: [], added: 1, already: 0, noPurchase: ['CBA.AX'] });
    const stored = bare.map((lot, i) => ({ ...lot, id: `bare-${i}` }));
    expect(planSales(bare, stored)).toEqual({ insert: [], undo: [], added: 0, already: 1, noPurchase: ['CBA.AX'] });
    const fuller = planSales(soldLots([sale()]), stored);
    expect(fuller.undo).toEqual(['bare-0']);
    expect(fuller.insert).toMatchObject([{ boughtOn: '2025-02-03', cost: 1010 }]);
    expect(fuller.noPurchase).toBeUndefined();
    // The full history first, then a short file: the purchase stays, and nothing is said to have none.
    expect(planSales(bare, kept(sale()))).toEqual({ insert: [], undo: [], added: 0, already: 1 });
  });

  it('never puts a sale with no purchase in the place of a row kept with a cost and no purchase day', () => {
    const undated = kept(sale()).map((lot) => ({ ...lot, boughtOn: null }));
    const later = sale({ soldOn: '2026-06-09', shares: 3, pieces: [] });
    const { insert, undo } = planSales(soldLots([], [sale({ pieces: [] }), later]), undated);
    expect(undo).toEqual([]);
    expect(insert.map(({ soldOn }) => soldOn)).toEqual(['2026-06-09']);
  });

  it('adds a later sale with no purchase beside the costed ones a longer file left, and moves none of them', () => {
    const stored = kept(sale());
    const later = sale({ soldOn: '2026-06-09', shares: 3, pieces: [] });
    const { insert, undo, added, already } = planSales(soldLots([], [sale({ pieces: [] }), later]), stored);
    expect({ undo, added, already }).toEqual({ undo: [], added: 1, already: 1 });
    expect(insert).toMatchObject([{ soldOn: '2026-06-09', quantity: 3, boughtOn: null, cost: null }]);
    expect(planSales(soldLots([], [sale({ pieces: [] }), later]), stored).noPurchase).toEqual(['CBA.AX']);
  });

  it('replaces a sale with no purchase day once a file shows it, and not the other way', () => {
    const before = uncosted(sale());
    expect(plan([sale()], before)).toMatchObject({ undo: [before[0].id], added: 0, already: 1, insert: [{ cost: 1010 }] });
    const undated = sale({ pieces: [{ shares: 10, boughtOn: null, cost: 1010 }] });
    expect(plan([undated], after(before, [sale()]))).toMatchObject({ insert: [], undo: [] });
  });

  it('replaces purchases with earlier ones a longer file shows, and settles there', () => {
    const earlier = sale({ pieces: [{ shares: 10, boughtOn: '2023-02-03', cost: 800 }] });
    const now = after(kept(sale()), [earlier]);
    expect(now).toMatchObject([{ boughtOn: '2023-02-03', cost: 800 }]);
    for (const file of [sale(), earlier]) expect(plan([file], now)).toMatchObject({ insert: [], undo: [], already: 1 });
  });

  it('keeps the trade number when a fuller file has none', () => {
    expect(plan([sale()], uncosted(sale({ tradeNumber: 'commsec:123' }))).insert).toMatchObject([{ tradeNumber: 'commsec:123', cost: 1010 }]);
  });
});

/** Trades of one share in the order they were made, and the sales a file of them gives, oldest purchase first. */
type Trade = { broker: 'a' | 'b'; day: string; shares: number; price: number; sell?: true };
const fromFile = (trades: Trade[]): FileSale[] => {
  const open: { shares: number; boughtOn: string; price: number }[] = [];
  return trades.flatMap(({ day, shares, price, sell }) => {
    if (!sell) return open.push({ shares, boughtOn: day, price }), [];
    const pieces: FileSale['pieces'] = [];
    for (let left = shares; left > 0 && open.length;) {
      const used = Math.min(left, open[0].shares);
      pieces.push({ shares: used, boughtOn: open[0].boughtOn, cost: used * open[0].price });
      left -= used;
      open[0].shares -= used;
      if (!open[0].shares) open.shift();
    }
    return [sale({ soldOn: day, shares, price, fee: 0, pieces })];
  });
};
/** The purchases counted more often than they were made. Every purchase here has a price of its own. */
const countedTwice = (rows: StoredLot[], trades: Trade[]) =>
  trades.filter(({ sell, shares, price }) => !sell && rows.filter(({ cost, quantity }) => Math.abs(cost! / quantity - price) < 0.001).reduce((sum, { quantity }) => sum + quantity, 0) > shares + 0.001);
const paid = (rows: StoredLot[]) => rows.reduce((sum, { cost }) => sum + cost!, 0);

describe('one purchase is never counted for two sales', () => {
  it('when two brokers are saved one at a time, then both together', () => {
    const trades: Trade[] = [
      { broker: 'a', day: '2025-01-06', shares: 10, price: 100 }, { broker: 'b', day: '2025-02-03', shares: 10, price: 140 },
      { broker: 'b', day: '2026-03-02', shares: 10, price: 150, sell: true }, { broker: 'a', day: '2026-04-06', shares: 10, price: 160, sell: true },
    ];
    const one = after([], fromFile(trades.filter(({ broker }) => broker === 'a')));
    const both = after(after(one, fromFile(trades.filter(({ broker }) => broker === 'b'))), fromFile(trades));
    expect(countedTwice(both, trades)).toEqual([]);
    expect(paid(both)).toBe(2400);
  });

  it('when a file saved at midday is followed by the whole day', () => {
    // The whole day's file lists the two purchases of one day the other way round.
    const cheap = { shares: 10, boughtOn: '2026-05-04', cost: 500 };
    const dear = { shares: 10, boughtOn: '2026-05-04', cost: 800 };
    const day = after(kept(sale({ pieces: [cheap] })), [sale({ pieces: [dear] }), sale({ price: 155, pieces: [cheap] })]);
    expect(day.map(({ cost }) => cost).sort()).toEqual([500, 800]);
  });

  it('when a shorter file adds a sale, and what the longer one found is kept', () => {
    const trades: Trade[] = [
      { broker: 'a', day: '2025-01-06', shares: 10, price: 100 }, { broker: 'a', day: '2025-06-02', shares: 20, price: 120 },
      { broker: 'a', day: '2026-03-02', shares: 10, price: 150, sell: true }, { broker: 'a', day: '2026-04-06', shares: 10, price: 160, sell: true },
    ];
    const rows = after(after([], fromFile(trades.slice(0, 3))), fromFile(trades.slice(1)));
    expect(countedTwice(rows, trades)).toEqual([]);
    expect(paid(rows)).toBe(2200);
  });

  describe('read from the files themselves, ends as the files read together from the start', () => {
    const file = (name: string, ...lines: string[]) =>
      ({ name, sources: [{ lines: splitCsv(['Date,Reference,Type,Code,Quantity,Unit Price,Brokerage', ...lines].join('\n')) }] });
    const saved = (stored: StoredLot[], ...files: ReturnType<typeof file>[]) => {
      const read = parseBrokerFiles(files, { market: 'ASX' });
      if (!read.ok) throw new Error(read.error);
      return after(stored, read.sales);
    };
    const facts = (rows: StoredLot[]) => rows.map(({ soldOn, quantity, boughtOn, cost }) => `${soldOn} ${quantity} ${boughtOn} ${cost}`).sort();

    it('for two brokers, one at a time and then together', () => {
      const a = file('a.csv', '03/02/2023,A1,B,ZZA,10,100,0', '04/03/2025,A2,S,ZZA,-10,150,0', '05/03/2025,A3,B,ZZA,1,150,0');
      const b = file('b.csv', '05/02/2024,B1,B,ZZA,10,140,0', '04/06/2024,B2,S,ZZA,-10,145,0', '05/06/2024,B3,B,ZZA,1,145,0');
      const rows = saved(saved(saved([], a), b), a, b);
      expect(paid(rows)).toBe(2400);
      expect(facts(rows)).toEqual(facts(saved([], a, b)));
    });

    it('for a file made at midday, then the whole day', () => {
      const midday = ['03/02/2023,N1,B,ZZA,10,100,0', '03/02/2024,N2,B,ZZA,10,200,0', '04/05/2026,N3,S,ZZA,-9,250,0'];
      const whole = file('n.csv', ...midday, '04/05/2026,N4,S,ZZA,-4,251,0');
      const rows = saved(saved([], file('n.csv', ...midday)), whole);
      expect(paid(rows)).toBe(1600);
      expect(facts(rows)).toEqual(facts(saved([], whole)));
    });
  });

  it('in any of 2,000 made-up histories, saved broker by broker or part by part, then whole', () => {
    let seed = 7;
    const under = (most: number) => (seed = (seed * 48271) % 2147483647) % most;
    for (let run = 0; run < 2000; run += 1) {
      const held = { a: 0, b: 0 };
      const trades = Array.from({ length: 4 + under(8) }, (_, i): Trade => {
        const broker = under(2) ? 'a' : 'b';
        const day = new Date(Date.UTC(2025, 0, 6) + Math.floor(i / 2) * 86_400_000 * 9).toJSON().slice(0, 10);
        const shares = 1 + under(9);
        if (held[broker] >= shares && under(2)) {
          held[broker] -= shares;
          return { broker, day, shares, price: 200 + i, sell: true };
        }
        held[broker] += shares;
        return { broker, day, shares, price: 100 + i * 7 };
      });
      const cut = 1 + under(trades.length);
      const parts = under(2)
        ? [trades.filter(({ broker }) => broker === 'a'), trades.filter(({ broker }) => broker === 'b')]
        : [trades.slice(0, cut)];
      const rows = [...parts, trades].reduce((stored, part) => after(stored, fromFile(part)), [] as StoredLot[]);
      expect(countedTwice(rows, trades), JSON.stringify(trades)).toEqual([]);
      expect(new Set(rows.map(({ fingerprint }) => fingerprint)).size).toBe(trades.filter(({ sell }) => sell).length);
    }
  });
});

describe('isSoldLot', () => {
  const [good] = soldLots([sale()]);
  it('takes a row the table would take', () => {
    expect(isSoldLot(good)).toBe(true);
    expect(isSoldLot({ ...good, boughtOn: null })).toBe(true);
  });
  it('takes a whole sale with no purchase at all, and not a piece of one', () => {
    expect(isSoldLot({ ...good, boughtOn: null, cost: null })).toBe(true);
    expect(isSoldLot({ ...good, boughtOn: null, cost: null, piece: 2 })).toBe(false);
    expect(isSoldLot({ ...good, boughtOn: null, cost: undefined } as unknown as SoldLot)).toBe(false);
  });
  it.each<[string, Partial<Record<keyof SoldLot, unknown>>]>([
    ['no shares', { quantity: 0 }], ['words for a figure', { proceeds: '10' }], ['a day that does not exist', { soldOn: '2026-02-30' }],
    ['bought after it was sold', { boughtOn: '2026-06-01' }], ['a free purchase', { cost: 0 }], ['no purchase matched', { cost: null }], ['a code too long', { symbol: 'ABCDEFGHIJKLM' }],
    ['no currency', { currency: '' }], ['no fingerprint', { fingerprint: '' }], ['a long number', { tradeNumber: 'x'.repeat(121) }], ['no piece', { piece: 0 }],
  ])('refuses %s', (_why, wrong) => expect(isSoldLot({ ...good, ...wrong } as SoldLot)).toBe(false));
  it('refuses nothing at all', () => expect(isSoldLot(null)).toBe(false));
});

describe('soldFromLots', () => {
  const read = (sales: FileSale[], splits: Parameters<typeof soldFromLots>[1] = { 'CBA.AX': { splits: [], closes: {} } }) => soldFromLots(soldLots(sales), splits, '2026-12-25');

  it('gives the return each parcel, with its identity and its twelve-month date', () => {
    expect(read([sale({ tradeNumber: 'commsec:123' })])).toMatchObject({
      parcels: [{ symbol: 'CBA.AX', shares: 10, sharesToday: 10, boughtOn: '2025-02-03', cost: 1010, soldOn: '2026-05-04', worth: 1490, tradeNumber: 'commsec:123', tax: { heldOverTwelveMonths: true, taxYear: '2025-26' } }],
      leftOut: [],
    });
  });

  it('counts shares sold before a split in the shares of today', () => {
    const splits = { 'CBA.AX': { splits: [{ date: '2026-08-03', factor: 2, label: '2-for-1' }], closes: { '2026-05-04': 75 } } };
    expect(read([sale()], splits).parcels).toMatchObject([{ shares: 10, sharesToday: 20 }]);
  });

  it('names what it cannot count, and why', () => {
    const reasons = (...args: Parameters<typeof read>) => read(...args).leftOut.map(({ reason, worth }) => [reason, worth]);
    expect(soldFromLots(uncosted(sale()), {}, '2026-12-25').leftOut).toMatchObject([{ reason: 'record', worth: 1490 }]);
    expect(reasons([sale({ pieces: [{ shares: 10, boughtOn: null, cost: 1010 }] })])).toEqual([['date', 1490]]);
    expect(reasons([sale()], { 'CBA.AX': null })).toEqual([['split', 1490]]);
    expect(reasons([sale()], null)).toEqual([['checking', 1490]]);
  });
});

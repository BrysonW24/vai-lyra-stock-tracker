/** One sale counts once, however it came to be listed twice. Every person, share and figure here is made up. */
import { describe, expect, it } from 'vitest';
import { parseBrokerFiles, splitCsv } from '@/lib/portfolio-import/parse';
import type { LocalHolding } from '@/lib/local-portfolio';
import type { LocalTradeLog } from '@/lib/local-trades';
import { everySale, planSales, soldFromLots, soldLots, type FileSale, type ReadLot, type StoredLot } from '@/lib/true-return/sold-lots';

type Kept = StoredLot & { savedAt: string };
const TODAY = '2026-12-25';
const noSplits = { ZZA: { splits: [], closes: {} }, 'ZZA.AX': { splits: [], closes: {} } };

const sale = (over: Partial<FileSale> = {}): FileSale => ({
  symbol: 'ZZA', currency: 'USD', soldOn: '2026-05-04', shares: 10, price: 150, fee: 0, tradeNumber: null,
  pieces: [{ shares: over.shares ?? 10, boughtOn: '2025-02-03', cost: (over.shares ?? 10) * 100 }], ...over,
});

let id = 0;
/** Saves each list in turn, the way an import does, and gives what is kept then. Each press of Save is a minute after the last. */
const saved = (...files: FileSale[][]): Kept[] =>
  files.reduce<Kept[]>((kept, sales, i) => {
    const { insert, undo } = planSales(soldLots(sales), kept);
    const savedAt = `2026-12-20T03:0${i}:00.000000+00:00`;
    return [...kept.filter((row) => !undo.includes(row.id)), ...insert.map((lot) => ({ ...lot, id: `row-${(id += 1)}`, savedAt }))];
  }, []);

const counted = ({ parcels }: ReturnType<typeof soldFromLots>) => parcels.map(({ soldOn, shares, worth }) => [soldOn, shares, worth]);
const named = ({ leftOut }: ReturnType<typeof soldFromLots>) => leftOut.map(({ soldOn, shares, reason }) => [soldOn, shares, reason]);
const read = (lots: ReadLot[]) => soldFromLots(lots, noSplits, TODAY);

/** One purchase of `held` shares and the sales typed after it, as the device's log keeps them. */
const typed = (sales: { shares: number; price: number; on?: string; loggedOn?: string }[], held = 100): { logs: LocalTradeLog[]; holdings: LocalHolding[] } => {
  let left = held;
  const holding = (): LocalHolding | null => (left > 0 ? { symbol: 'ZZA', quantity: left, averageBuyPrice: 100, purchaseDate: '2025-02-03' } : null);
  const log = (over: Partial<LocalTradeLog>): LocalTradeLog => ({
    id: `typed-${(id += 1)}`, symbol: 'ZZA', side: 'buy', notional_value: 0, quantity_delta: held, fill_price: 100, cash_delta: 0, status: 'applied', source: null,
    created_at: '2025-02-03T03:00:00.000Z', undone_at: null, currency: 'USD', traded_on: '2025-02-03', holding_before: null, holding_after: holding(), ...over,
  });
  const logs = [log({})];
  sales.forEach(({ shares, price, on, loggedOn }, i) => {
    const before = holding();
    left -= shares;
    logs.push(log({ side: 'sell', quantity_delta: -shares, fill_price: price, created_at: `${loggedOn ?? on}T03:0${i}:00.000Z`, traded_on: on, holding_before: before, holding_after: holding() }));
  });
  const now = holding();
  return { logs, holdings: now ? [now] : [] };
};
const all = (byHand: ReturnType<typeof typed>, lots: ReadLot[]) => everySale(byHand.logs, byHand.holdings, lots, noSplits, TODAY);

describe('the same sale in two files', () => {
  it('counts once when one file has the day of the sale and the other the day the money moved', () => {
    const kept = saved([sale()], [sale({ soldOn: '2026-05-06' })]);
    expect(kept).toHaveLength(2);
    expect(counted(read(kept))).toEqual([['2026-05-06', 10, 1500]]);
    expect(named(read(kept))).toEqual([['2026-05-04', 10, 'twice']]);
  });

  it('counts once when one file has the whole order and the other its parts, whichever came first', () => {
    const whole = [sale({ shares: 100, price: 150.4 })];
    const parts = [sale({ shares: 60, price: 150 }), sale({ shares: 40, price: 151 })];
    expect(saved(whole, parts)).toHaveLength(3);
    expect(counted(read(saved(whole, parts))).map(([, shares]) => shares)).toEqual([60, 40]);
    expect(named(read(saved(whole, parts)))).toEqual([['2026-05-04', 100, 'twice']]);
    expect(counted(read(saved(parts, whole))).map(([, shares]) => shares)).toEqual([100]);
    expect(named(read(saved(parts, whole))).map(([, shares]) => shares)).toEqual([60, 40]);
  });

  it('counts once when two saves at the same moment each kept it, one with its trade number', () => {
    const [plain] = saved([sale()]);
    const [numbered] = saved([sale({ tradeNumber: 'commsec:123' })]);
    const both = [plain, { ...numbered, savedAt: '2026-12-20T03:00:00.200000+00:00' }];
    expect(read(both).parcels).toMatchObject([{ tradeNumber: 'commsec:123', worth: 1500 }]);
    expect(named(read(both))).toEqual([]);
  });

  it('reads the files themselves that way too', () => {
    const file = (...lines: string[]) => {
      const answer = parseBrokerFiles([{ name: 'a.csv', sources: [{ lines: splitCsv(['Date,Reference,Type,Code,Quantity,Unit Price,Brokerage', ...lines].join('\n')) }] }], { market: 'ASX' });
      if (!answer.ok) throw new Error(answer.error);
      return answer.sales;
    };
    const kept = saved(file('03/02/2025,N1,B,ZZA,20,100,0', '04/05/2026,N2,S,ZZA,-10,150,0'), file('03/02/2025,N1,B,ZZA,20,100,0', '06/05/2026,N3,S,ZZA,-10,150,0'));
    expect(counted(read(kept))).toEqual([['2026-05-06', 10, 1500]]);
  });
});

describe('a file imported again after an edit', () => {
  it.each<[string, Partial<FileSale>, [string, number, number]]>([
    ['price', { price: 155 }, ['2026-05-04', 10, 1550]],
    ['share count', { shares: 12 }, ['2026-05-04', 12, 1800]],
    ['day, by a little', { soldOn: '2026-05-05' }, ['2026-05-05', 10, 1500]],
    ['day, by months', { soldOn: '2026-09-04' }, ['2026-09-04', 10, 1500]],
  ])('counts the sale once, as it was last saved, when its %s changed', (_what, edit, last) => {
    const kept = saved([sale()], [sale(edit)]);
    expect(kept).toHaveLength(2);
    expect(counted(read(kept))).toEqual([last]);
    expect(named(read(kept))).toEqual([['2026-05-04', 10, 'twice']]);
  });

  it('counts once after a second edit', () => {
    expect(counted(read(saved([sale()], [sale({ price: 155 })], [sale({ price: 156 })])))).toEqual([['2026-05-04', 10, 1560]]);
  });

  it('counts the edited sale once and leaves the others in the file alone', () => {
    const other = sale({ soldOn: '2026-08-03', shares: 5, price: 170 });
    expect(counted(read(saved([sale(), other], [sale({ price: 155 }), other])))).toEqual([['2026-05-04', 10, 1550], ['2026-08-03', 5, 850]]);
  });

  it('leaves out every piece of a sale that used two purchases', () => {
    const pieces = [{ shares: 4, boughtOn: '2025-02-03', cost: 400 }, { shares: 6, boughtOn: '2025-03-03', cost: 660 }];
    const answer = read(saved([sale({ pieces })], [sale({ pieces, price: 155 })]));
    expect(answer.parcels.map(({ cost }) => cost)).toEqual([400, 660]);
    expect(answer.leftOut.map(({ shares, reason }) => [shares, reason])).toEqual([[4, 'twice'], [6, 'twice']]);
  });
});

describe('a sale typed by hand and then imported', () => {
  it('counts the file\'s and says nothing when the two agree', () => {
    const answer = all(typed([{ shares: 10, price: 150, on: '2026-05-04' }]), saved([sale({ fee: 9.5 })]));
    expect(counted(answer)).toEqual([['2026-05-04', 10, 1490.5]]);
    expect(answer.leftOut).toEqual([]);
  });

  it('still counts the shares left as they were bought', () => {
    const byHand = typed([{ shares: 10, price: 150, on: '2026-05-04' }]);
    expect(all(byHand, saved([sale()])).kept).toEqual({ ZZA: [{ boughtOn: '2025-02-03', shares: 90, cost: 9000 }] });
  });

  it.each<[string, Parameters<typeof typed>[0]]>([
    ['a rough price', [{ shares: 10, price: 148, on: '2026-05-04' }]],
    ['a day two days late', [{ shares: 10, price: 150, on: '2026-05-06' }]],
    ['no day, weeks after', [{ shares: 10, price: 150, loggedOn: '2026-06-20' }]],
    ['two parts of the one order', [{ shares: 6, price: 150, on: '2026-05-04' }, { shares: 4, price: 151, on: '2026-05-04' }]],
  ])('counts the file\'s and names the typed one when it was typed with %s', (_what, sales) => {
    const answer = all(typed(sales), saved([sale()]));
    expect(counted(answer)).toEqual([['2026-05-04', 10, 1500]]);
    expect(answer.leftOut.map(({ shares, reason }) => [shares, reason])).toEqual(sales.map(({ shares }) => [shares, 'twice']));
  });

  it('counts one typed as a whole order once when the file has its parts', () => {
    const answer = all(typed([{ shares: 100, price: 150.4, on: '2026-05-04' }], 200), saved([sale({ shares: 60, price: 150 }), sale({ shares: 40, price: 151 })]));
    expect(counted(answer).map(([, shares]) => shares)).toEqual([60, 40]);
    expect(named(answer)).toEqual([['2026-05-04', 100, 'twice']]);
  });

  it('counts once a sale typed, imported, edited and imported again', () => {
    const answer = all(typed([{ shares: 10, price: 150, on: '2026-05-04' }]), saved([sale()], [sale({ price: 155 })]));
    expect(counted(answer)).toEqual([['2026-05-04', 10, 1550]]);
    expect(named(answer)).toEqual([['2026-05-04', 10, 'twice']]);
  });
});

describe('typed roughly, imported, then edited in the file', () => {
  it.each<[string, Parameters<typeof typed>[0][number], Partial<FileSale>, string | null]>([
    ['a rough price, then another count', { shares: 10, price: 148, on: '2026-05-04' }, { shares: 13 }, null],
    ['a rough price, then another count under the same trade number', { shares: 10, price: 148, on: '2026-05-04' }, { shares: 13 }, 'stake:1'],
    ['no day, then another count under the same trade number', { shares: 10, price: 150, loggedOn: '2026-06-20' }, { shares: 13 }, 'stake:1'],
  ])('counts once with %s', (_what, byHand, edit, tradeNumber) => {
    const answer = all(typed([byHand]), saved([sale({ tradeNumber })], [sale({ ...edit, tradeNumber })]));
    expect(counted(answer)).toEqual([['2026-05-04', 13, 1950]]);
    expect(answer.leftOut.every(({ reason }) => reason === 'twice')).toBe(true);
  });

  it('matches a sale typed with no day to the one it agrees with best', () => {
    const files = saved([sale({ price: 120 }), sale({ soldOn: '2026-05-20', price: 150 })]);
    const answer = all(typed([{ shares: 10, price: 150, loggedOn: '2026-06-20' }, { shares: 10, price: 119, on: '2026-05-04' }]), files);
    expect(counted(answer)).toEqual([['2026-05-04', 10, 1200], ['2026-05-20', 10, 1500]]);
  });

  it('matches one of two sales on a day by its count before the other', () => {
    const [big, small] = [sale({ shares: 19, price: 103.29, tradeNumber: 'stake:1' }), sale({ shares: 2, price: 134.95, tradeNumber: 'stake:2' })];
    const answer = all(typed([{ shares: 19, price: 103, on: '2026-05-04' }, { shares: 2, price: 134.95, loggedOn: '2026-06-20' }]), saved([big, small], [big, { ...small, shares: 5, pieces: [{ shares: 5, boughtOn: '2025-02-03', cost: 500 }] }]));
    expect(answer.parcels.map(({ shares }) => shares).sort()).toEqual([19, 5]);
  });
});

describe('a whole order and its parts', () => {
  const whole = { shares: 100, price: 150.4 };
  const parts = [sale({ shares: 60, price: 150 }), sale({ shares: 40, price: 151 })];
  const other = sale({ shares: 20, price: 140 });
  const sharesOf = (answer: ReturnType<typeof soldFromLots>) => counted(answer).map(([, shares]) => shares).sort();

  it.each<[string, Parameters<typeof typed>[0][number]]>([
    ['the next day', { ...whole, on: '2026-05-05' }],
    ['with no day, a week later', { ...whole, loggedOn: '2026-05-11' }],
  ])('counts once when the whole was typed %s', (_when, byHand) => {
    const answer = all(typed([byHand], 200), saved(parts));
    expect(sharesOf(answer)).toEqual([40, 60]);
    expect(answer.leftOut.map(({ shares, reason }) => [shares, reason])).toEqual([[100, 'twice']]);
  });

  it('counts once when one file has the parts on the day of the sale and the other the whole on the day the money moved', () => {
    const late = [sale({ ...whole, soldOn: '2026-05-06' })];
    expect(sharesOf(read(saved(parts, late)))).toEqual([100]);
    expect(sharesOf(read(saved(late, parts)))).toEqual([40, 60]);
  });

  it('counts once, and the other sale of that day too, whichever file has the other', () => {
    for (const kept of [saved([sale(whole)], [...parts, other]), saved([sale(whole), other], parts), saved([...parts, other], [sale(whole)]), saved(parts, [sale(whole), other])]) {
      expect(counted(read(kept)).reduce((sum, [, shares]) => sum + Number(shares), 0)).toBe(120);
      expect(named(read(kept)).reduce((sum, [, shares]) => sum + Number(shares), 0)).toBe(100);
    }
  });

  it('keeps a typed sale of its own beside one that is in the file in parts', () => {
    const answer = all(typed([{ ...whole, on: '2026-05-04' }, { shares: 20, price: 140, on: '2026-05-04' }], 200), saved(parts));
    expect(sharesOf(answer)).toEqual([20, 40, 60]);
    expect(named(answer)).toEqual([['2026-05-04', 100, 'twice']]);
  });

  it('counts once when the parts are in one file, the whole in the next, and both were typed or typed in parts', () => {
    const files = [saved(parts, [sale(whole)]), saved([sale(whole)], parts)];
    for (const kept of files) {
      const inParts = all(typed([{ shares: 60, price: 150, on: '2026-05-04' }, { shares: 40, price: 151, on: '2026-05-04' }], 200), kept);
      const atOnce = all(typed([{ ...whole, on: '2026-05-04' }], 200), kept);
      for (const answer of [inParts, atOnce]) expect(counted(answer).reduce((sum, [, shares]) => sum + Number(shares), 0)).toBe(100);
    }
  });

  const split = (...shares: number[]) => shares.map((count) => sale({ shares: count }));
  const sum = (answer: ReturnType<typeof soldFromLots>) => counted(answer).reduce((total, [, shares]) => total + Number(shares), 0);

  it.each<[string, FileSale[][]]>([
    ['no part the same', [split(52, 115, 8), split(27, 148)]],
    ['one part the same', [split(52, 115, 8), split(8, 27, 140)]],
    ['three files', [split(52, 115, 8), split(27, 148), split(100, 75)]],
    ['three files, the last as the first', [split(52, 115, 8), split(27, 148), split(52, 115, 8)]],
    ['three files, a part of the first again in the second', [split(3, 172), split(1, 3, 171), split(175)]],
    ['five files', [split(52, 115, 8), split(27, 148), split(175), split(60, 60, 55), split(1, 174)]],
  ])('counts an order once when each file splits it its own way: %s', (_what, files) => {
    expect(sum(read(saved(...files)))).toBe(175);
  });

  it('counts an order once when it was typed the way an older file splits it', () => {
    const byHand = typed([52, 115, 8].map((shares) => ({ shares, price: 150, on: '2026-05-04' })), 200);
    expect(sum(all(byHand, saved(split(52, 115, 8), split(27, 148))))).toBe(175);
  });

  it('counts another sale of the day beside an order the two files split differently', () => {
    expect(sum(read(saved([...split(52, 115, 8), other], [...split(27, 148), other])))).toBe(195);
    expect(sum(read(saved(split(52, 115, 8), [...split(27, 148), other])))).toBe(195);
  });

  it('does not take sales for parts when their prices do not come to the order\'s', () => {
    expect(sharesOf(read(saved([sale(whole)], [sale({ shares: 60, price: 190 }), sale({ shares: 40, price: 195 })])))).toEqual([100, 40, 60]);
  });
});

it('counts once a sale that a file gives again in the shares after a split', () => {
  const answer = read(saved([sale()], [sale({ shares: 100, price: 15 })]));
  expect(counted(answer)).toEqual([['2026-05-04', 100, 1500]]);
  expect(named(answer)).toEqual([['2026-05-04', 10, 'twice']]);
});

it('counts each once when two sales of one day were edited, whichever is like which', () => {
  const answer = read(saved([sale(), sale({ price: 160 })], [sale({ price: 165 }), sale({ shares: 12 })]));
  expect(counted(answer).map(([, shares]) => shares).sort()).toEqual([10, 12]);
  expect(answer.leftOut).toHaveLength(2);
});

it('does not take two edited sales for the parts of a third', () => {
  const before = [27, 35, 20, 10].map((shares, i) => sale({ shares, price: 100 + i / 100 }));
  const after = [30, 35, 23, 13].map((shares, i) => sale({ shares, price: shares === 35 ? 105 : 100 + i / 100 }));
  expect(counted(read(saved(before, after))).map(([, shares]) => shares).sort()).toEqual([13, 23, 30, 35]);
});

describe('sales that are really two', () => {
  it('counts both when they were saved together', () => {
    expect(counted(read(saved([sale(), sale(), sale({ price: 155 }), sale({ soldOn: '2026-05-05' })])))).toHaveLength(4);
  });

  it('counts both of two equal sales in a day when the second came with a later file', () => {
    expect(counted(read(saved([sale()], [sale(), sale()])))).toHaveLength(2);
  });

  it('counts both when each has a trade number of its own', () => {
    expect(counted(read(saved([sale({ tradeNumber: 'commsec:123' })], [sale({ tradeNumber: 'commsec:124', price: 151 })])))).toHaveLength(2);
  });

  it('counts both when a later file adds a sale of another day, or another share', () => {
    const kept = saved([sale()], [sale(), sale({ soldOn: '2026-07-01', price: 160 }), sale({ symbol: 'ZZB' })]);
    expect(kept).toHaveLength(3);
    expect(soldFromLots(kept, { ...noSplits, ZZB: { splits: [], closes: {} } }, TODAY).parcels).toHaveLength(3);
  });

  it('counts a typed sale no file has, beside the ones a file has', () => {
    const answer = all(typed([{ shares: 10, price: 150, on: '2026-05-04' }, { shares: 7, price: 180, on: '2026-11-02' }]), saved([sale()]));
    expect(counted(answer)).toEqual([['2026-05-04', 10, 1500], ['2026-11-02', 7, 1260]]);
    expect(answer.leftOut).toEqual([]);
  });

  it('counts a second equal sale typed the same day when the file has only one', () => {
    const two = [{ shares: 10, price: 150, on: '2026-05-04' }, { shares: 10, price: 150, on: '2026-05-04' }];
    expect(counted(all(typed(two), saved([sale()])))).toHaveLength(2);
  });

  it('gives the log\'s own sales when nothing has been imported', () => {
    expect(counted(all(typed([{ shares: 10, price: 150, on: '2026-05-04' }]), []))).toEqual([['2026-05-04', 10, 1500]]);
  });
});

it('changes none of the rows it reads', () => {
  const kept = saved([sale()], [sale({ price: 155 })]);
  const before = structuredClone(kept);
  read(kept);
  all(typed([{ shares: 10, price: 150, on: '2026-05-04' }]), kept);
  expect(kept).toEqual(before);
});

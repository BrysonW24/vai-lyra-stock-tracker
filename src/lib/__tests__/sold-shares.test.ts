/** What a sale in the device's trade log sold: oldest purchase first, with its cost, its days, and no made-up figure. */
import { describe, expect, it } from 'vitest';
import type { SplitActions } from '@/lib/holding-splits';
import type { LocalHolding } from '@/lib/local-portfolio';
import type { LocalTradeLog } from '@/lib/local-trades';
import { soldShares as readSold, taxYearOf } from '@/lib/true-return/sold-shares';

const noSplits: SplitActions = { splits: [], closes: {} };
const read = { NVDA: noSplits, 'BHP.AX': noSplits };

/** What the device holds once the log has run, unless a test says the reader changed it since. */
const heldAfter = (logs: LocalTradeLog[]): LocalHolding[] => {
  const last = new Map<string, LocalHolding | null | undefined>();
  for (const log of [...logs].sort((a, b) => a.created_at.localeCompare(b.created_at))) if (log.status === 'applied') last.set(log.symbol, log.holding_after);
  return [...last.values()].filter((holding): holding is LocalHolding => !!holding);
};
const soldShares = (logs: LocalTradeLog[], splits: Parameters<typeof readSold>[2], zone?: string, holdings = heldAfter(logs)) => readSold(logs, holdings, splits, '2026-12-24', zone);

interface Trade {
  side: 'buy' | 'sell';
  shares: number;
  price: number;
  on?: string;
  fee?: number;
  symbol?: string;
  at?: string;
  status?: 'applied' | 'undone';
  before?: LocalHolding | null;
  after?: LocalHolding | null;
}

/** A log as the store wrote it up to 26 December 2026 (a sale's fee went on the holding's fees too), and as many are kept, each trade a minute after the last. The holding is kept beside each unless given. */
function book(trades: Trade[], start: LocalHolding | null = null): LocalTradeLog[] {
  let held = start;
  return trades.map((trade, i) => {
    const symbol = trade.symbol ?? 'NVDA';
    const before = 'before' in trade ? trade.before : held;
    const had = before ?? { symbol, quantity: 0, averageBuyPrice: 0 };
    const signed = trade.side === 'buy' ? trade.shares : -trade.shares;
    const quantity = had.quantity + signed;
    const averageBuyPrice = trade.side === 'buy' ? (had.quantity * had.averageBuyPrice + trade.shares * trade.price) / quantity : had.averageBuyPrice;
    const purchaseDate = [had.purchaseDate, trade.side === 'buy' ? trade.on : undefined].filter(Boolean).sort()[0];
    const brokerageFee = (had.brokerageFee ?? 0) + (trade.fee ?? 0);
    const after: LocalHolding | null | undefined = 'after' in trade ? trade.after : quantity > 0 ? { symbol, quantity, averageBuyPrice, ...(purchaseDate ? { purchaseDate } : {}), ...(brokerageFee ? { brokerageFee } : {}) } : null;
    if (trade.status !== 'undone') held = after ?? null;
    return {
      id: `local-${i}`,
      symbol,
      side: trade.side,
      notional_value: trade.shares * trade.price,
      quantity_delta: signed,
      fill_price: trade.price,
      cash_delta: 0,
      status: trade.status ?? 'applied',
      source: null,
      created_at: trade.at ?? `2026-12-01T03:${String(i).padStart(2, '0')}:00.000Z`,
      undone_at: null,
      ...(trade.fee ? { fee: trade.fee } : {}),
      ...(trade.on ? { traded_on: trade.on } : {}),
      ...(before !== undefined ? { holding_before: before } : {}),
      ...(after !== undefined ? { holding_after: after } : {}),
    };
  });
}

describe('the shares a sale sold', () => {
  it('takes them off the oldest purchase first, with its own price and day', () => {
    const logs = book([
      { side: 'buy', shares: 10, price: 100, on: '2025-03-03' },
      { side: 'buy', shares: 10, price: 200, on: '2026-06-01' },
      { side: 'sell', shares: 15, price: 300, on: '2026-11-02' },
    ]);
    const { parcels, leftOut } = soldShares(logs, read);
    expect(leftOut).toEqual([]);
    expect(parcels.map(({ boughtOn, shares, cost, worth }) => ({ boughtOn, shares, cost, worth }))).toEqual([
      { boughtOn: '2025-03-03', shares: 10, cost: 1000, worth: 3000 },
      { boughtOn: '2026-06-01', shares: 5, cost: 1000, worth: 1500 },
    ]);
  });

  it('shares each fee out over the shares it was paid on', () => {
    const logs = book([
      { side: 'buy', shares: 10, price: 100, on: '2026-01-05', fee: 20 },
      { side: 'sell', shares: 4, price: 150, on: '2026-02-02', fee: 10 },
      { side: 'sell', shares: 6, price: 150, on: '2026-03-02', fee: 10 },
    ]);
    const { parcels } = soldShares(logs, read);
    expect(parcels.map(({ cost, worth }) => [cost, worth])).toEqual([[408, 590], [612, 890]]);
  });

  it('reads the log in the order it was written, however it is handed over', () => {
    const logs = book([
      { side: 'buy', shares: 10, price: 100, on: '2026-01-05' },
      { side: 'sell', shares: 10, price: 120, on: '2026-02-02' },
    ]);
    expect(soldShares([...logs].reverse(), read).parcels).toHaveLength(1);
  });

  it('starts from a holding that was typed in before the log', () => {
    const start: LocalHolding = { symbol: 'NVDA', quantity: 8, averageBuyPrice: 50, purchaseDate: '2024-05-06', brokerageFee: 8 };
    const { parcels } = soldShares(book([{ side: 'sell', shares: 4, price: 90, on: '2026-02-02' }], start), read);
    expect(parcels).toMatchObject([{ boughtOn: '2024-05-06', cost: 204, worth: 360 }]);
  });

  it('leaves out a trade that was undone', () => {
    const logs = book([
      { side: 'buy', shares: 10, price: 100, on: '2026-01-05' },
      { side: 'sell', shares: 5, price: 120, on: '2026-02-02', status: 'undone' },
      { side: 'sell', shares: 10, price: 130, on: '2026-03-02' },
    ]);
    expect(soldShares(logs, read).parcels).toMatchObject([{ shares: 10, worth: 1300 }]);
  });

  it('never sells a share bought after the sale, whatever order the two were typed in', () => {
    const logs = book([
      { side: 'buy', shares: 5, price: 100, on: '2026-01-05' },
      { side: 'buy', shares: 5, price: 200, on: '2026-06-01' },
      { side: 'sell', shares: 7, price: 150, on: '2026-03-02' },
    ]);
    const { parcels, leftOut, kept } = soldShares(logs, read);
    expect(parcels).toEqual([]);
    expect(leftOut).toEqual([{ symbol: 'NVDA', currency: 'USD', soldOn: '2026-03-02', shares: 7, reason: 'record' }]);
    // Three are held, and which three cannot be told.
    expect(kept.NVDA).toEqual([{ boughtOn: null, shares: 3, cost: 450 }]);
  });

  it('keeps each share apart, in its own currency', () => {
    const logs = [
      ...book([{ side: 'buy', shares: 10, price: 100, on: '2026-01-05' }, { side: 'sell', shares: 10, price: 110, on: '2026-02-02' }]),
      ...book([{ side: 'buy', shares: 20, price: 40, on: '2026-01-05', symbol: 'BHP.AX' }, { side: 'sell', shares: 20, price: 45, on: '2026-02-02', symbol: 'BHP.AX' }]),
    ];
    expect(soldShares(logs, read).parcels.map(({ symbol, currency }) => [symbol, currency])).toEqual([['BHP.AX', 'AUD'], ['NVDA', 'USD']]);
  });

  it('dates a trade saved without a day by the day it was logged, where the reader is', () => {
    // 11:30pm on 2 December in Sydney, already 3 December in Auckland.
    const logs = book([
      { side: 'buy', shares: 1, price: 100, on: '2026-01-05' },
      { side: 'sell', shares: 1, price: 110, at: '2026-12-02T12:30:00.000Z' },
    ]);
    expect(soldShares(logs, read, 'Australia/Sydney').parcels[0]?.soldOn).toBe('2026-12-02');
    expect(soldShares(logs, read, 'Pacific/Auckland').parcels[0]?.soldOn).toBe('2026-12-03');
  });
});

describe('a purchase logged with no day given', () => {
  it('has no purchase day, so its sale is named and not costed, and the day it was logged is never used', () => {
    const logs = book([
      { side: 'buy', shares: 10, price: 100 },
      { side: 'sell', shares: 10, price: 150, on: '2026-12-20' },
    ]);
    const { parcels, leftOut } = soldShares(logs, read);
    expect(parcels).toEqual([]);
    expect(leftOut).toEqual([{ symbol: 'NVDA', currency: 'USD', soldOn: '2026-12-20', shares: 10, reason: 'date' }]);
  });

  it('leaves the purchases that do have a day costed when every share was sold', () => {
    const logs = book([
      { side: 'buy', shares: 10, price: 100, on: '2025-03-03' },
      { side: 'buy', shares: 5, price: 200 },
      { side: 'sell', shares: 15, price: 300, on: '2026-12-20' },
    ]);
    const { parcels, leftOut } = soldShares(logs, read);
    expect(parcels.map(({ boughtOn, shares, cost }) => ({ boughtOn, shares, cost }))).toEqual([{ boughtOn: '2025-03-03', shares: 10, cost: 1000 }]);
    expect(leftOut.map(({ shares, reason }) => ({ shares, reason }))).toEqual([{ shares: 5, reason: 'date' }]);
  });

  it('does not say which shares went when only some were sold, and what is kept still adds up', () => {
    const logs = book([
      { side: 'buy', shares: 10, price: 100, on: '2025-03-03' },
      { side: 'buy', shares: 10, price: 200 },
      { side: 'sell', shares: 10, price: 300, on: '2026-12-20' },
    ]);
    const { parcels, leftOut, kept } = soldShares(logs, read);
    expect(parcels).toEqual([]);
    expect(leftOut.map(({ shares, reason }) => ({ shares, reason }))).toEqual([{ shares: 10, reason: 'date' }]);
    expect(kept.NVDA).toEqual([{ boughtOn: null, shares: 10, cost: 1500 }]);
  });
});

describe('a holding the reader edited between trades', () => {
  it('goes by the edited holding from then on', () => {
    const logs = book([
      { side: 'buy', shares: 10, price: 100, on: '2026-01-05' },
      { side: 'sell', shares: 5, price: 150, on: '2026-03-02', before: { symbol: 'NVDA', quantity: 12, averageBuyPrice: 90, purchaseDate: '2026-01-03' } },
    ]);
    expect(soldShares(logs, read).parcels).toMatchObject([{ boughtOn: '2026-01-03', cost: 450 }]);
  });

  it('gives no day when the edited holding was built on several days', () => {
    const logs = book([
      { side: 'buy', shares: 10, price: 100, on: '2025-01-06' },
      { side: 'buy', shares: 10, price: 200, on: '2026-06-01' },
      { side: 'sell', shares: 5, price: 150, on: '2026-07-02', before: { symbol: 'NVDA', quantity: 25, averageBuyPrice: 140, purchaseDate: '2025-01-06' } },
    ]);
    const { parcels, leftOut } = soldShares(logs, read);
    expect(parcels).toEqual([]);
    expect(leftOut).toEqual([{ symbol: 'NVDA', currency: 'USD', soldOn: '2026-07-02', shares: 5, reason: 'date' }]);
  });
});

describe('the day of an edited holding', () => {
  const trades: Trade[] = [
    { side: 'buy', shares: 10, price: 100, on: '2025-03-03' },
    { side: 'buy', shares: 10, price: 100, on: '2026-06-01' },
    { side: 'sell', shares: 10, price: 150, on: '2026-07-01' },
  ];
  const lastSale = (purchaseDate: string) =>
    soldShares(book([...trades, { side: 'sell', shares: 5, price: 160, on: '2026-11-02', before: { symbol: 'NVDA', quantity: 11, averageBuyPrice: 100, purchaseDate } }]), read);

  it('is not the first purchase\'s once those shares are sold', () => {
    const { parcels, leftOut } = lastSale('2025-03-03');
    expect(parcels).toMatchObject([{ soldOn: '2026-07-01', boughtOn: '2025-03-03' }]);
    expect(leftOut).toEqual([{ symbol: 'NVDA', currency: 'USD', soldOn: '2026-11-02', shares: 5, reason: 'date' }]);
  });

  it('is the reader\'s own when they changed it', () => {
    expect(lastSale('2026-05-29').parcels[1]).toMatchObject({ soldOn: '2026-11-02', boughtOn: '2026-05-29', tax: { heldOverTwelveMonths: false } });
  });
});

describe('the shares kept', () => {
  it('are always the holding\'s, whatever was sold, back-dated or edited', () => {
    // A small fixed generator, so every run reads the same 500 books.
    let seed = 7;
    const pick = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    const day = () => `2026-${String(1 + pick(11)).padStart(2, '0')}-15`;
    for (let n = 0; n < 500; n++) {
      const trades: Trade[] = [];
      let quantity = 0;
      for (let i = 0; i < 8; i++) {
        const sell = quantity > 1 && pick(2) === 0;
        const shares = sell ? 1 + pick(quantity) : 1 + pick(20);
        quantity += sell ? -shares : shares;
        trades.push({ side: sell ? 'sell' : 'buy', shares, price: 50 + pick(200), on: day(), fee: pick(10) });
      }
      const logs = book(trades);
      const last = heldAfter(logs);
      const now = last[0] && pick(3) === 0 ? [{ ...last[0], quantity: last[0].quantity + 1 }] : last;
      const { kept, parcels, leftOut } = soldShares(logs, read, undefined, now);
      const sum = (rows: Array<{ shares: number }>) => rows.reduce((total, { shares }) => total + shares, 0);
      expect(sum(kept.NVDA ?? [])).toBeCloseTo(now[0]?.quantity ?? 0, 6);
      // Every share sold is costed or named, once.
      expect(sum(parcels) + sum(leftOut)).toBeCloseTo(sum(trades.filter(({ side }) => side === 'sell')), 6);
    }
  });

  const trades: Trade[] = [
    { side: 'buy', shares: 10, price: 100, on: '2025-03-03', fee: 10 },
    { side: 'buy', shares: 10, price: 200, on: '2026-06-01', fee: 10 },
    { side: 'sell', shares: 15, price: 300, on: '2026-11-02', fee: 10 },
  ];

  it('add up with the shares sold to everything that was paid', () => {
    const { parcels, kept } = soldShares(book(trades), read);
    expect(kept).toEqual({ NVDA: [{ boughtOn: '2026-06-01', shares: 5, cost: 1005 }] });
    expect(parcels.reduce((sum, { cost }) => sum + cost, 0) + kept.NVDA![0]!.cost).toBe(3020);
  });

  it('has nothing for a share sold out', () => {
    expect(soldShares(book([...trades, { side: 'sell', shares: 5, price: 310, on: '2026-12-01' }]), read).kept).toEqual({});
  });

  it('leaves the sale out, by name, when the holding was changed after it and the two no longer add up', () => {
    const logs = book(trades);
    const { parcels, leftOut, kept } = soldShares(logs, read, undefined, [{ ...heldAfter(logs)[0]!, quantity: 6 }]);
    expect(parcels).toEqual([]);
    expect(kept.NVDA).toMatchObject([{ boughtOn: null, shares: 6 }]);
    expect(leftOut.map(({ soldOn, shares, reason }) => [soldOn, shares, reason])).toEqual([['2026-11-02', 10, 'edited'], ['2026-11-02', 5, 'edited']]);
  });

  it('still counts the sale when the rest was removed, or when every purchase cost the same', () => {
    expect(soldShares(book(trades), read, undefined, []).parcels).toHaveLength(2);
    const level = book([{ side: 'buy', shares: 10, price: 100, on: '2026-01-05' }, { side: 'sell', shares: 4, price: 120, on: '2026-02-02' }]);
    expect(soldShares(level, read, undefined, [{ ...heldAfter(level)[0]!, quantity: 7 }]).parcels).toHaveLength(1);
  });
});

describe('a sale the record cannot cost', () => {
  const sale: Trade = { side: 'sell', shares: 5, price: 150, on: '2026-03-02' };
  const why = (logs: LocalTradeLog[], splits: Parameters<typeof soldShares>[1] = read) => {
    const { parcels, leftOut } = soldShares(logs, splits);
    expect(parcels).toEqual([]);
    return leftOut.map(({ reason }) => reason);
  };
  const holding: LocalHolding = { symbol: 'NVDA', quantity: 10, averageBuyPrice: 100, purchaseDate: '2026-01-05' };

  it('names an entry from before the log kept the holding beside it', () => {
    expect(why(book([{ ...sale, before: undefined, after: undefined }]))).toEqual(['record']);
  });

  it('names a holding with no purchase day, and one with no price paid', () => {
    expect(why(book([sale], { ...holding, purchaseDate: undefined }))).toEqual(['date']);
    expect(why(book([sale], { ...holding, averageBuyPrice: 0 }))).toEqual(['cost']);
  });

  it('says splits are being read, then that they could not be', () => {
    expect(why(book([sale], holding), null)).toEqual(['checking']);
    expect(why(book([sale], holding), { NVDA: null })).toEqual(['split']);
    expect(why(book([sale], holding), {})).toEqual(['split']);
    expect(why(book([sale], holding), { NVDA: { ...noSplits, splitsKnown: false } })).toEqual(['split']);
  });

  it('leaves out a sale with a split between it and the purchase', () => {
    const split = { splits: [{ date: '2026-02-02', factor: 10, label: '10-for-1' }], closes: { '2026-01-05': 10 } };
    expect(why(book([sale], holding), { NVDA: split })).toEqual(['split']);
  });
});

describe('a split after the sale', () => {
  it('changes how dividends count the shares, and no money', () => {
    const split = { splits: [{ date: '2026-08-03', factor: 4, label: '4-for-1' }], closes: { '2026-01-05': 25 } };
    const logs = book([{ side: 'buy', shares: 10, price: 100, on: '2026-01-05' }, { side: 'sell', shares: 10, price: 120, on: '2026-03-02' }]);
    expect(soldShares(logs, { NVDA: split }).parcels).toMatchObject([{ shares: 10, sharesToday: 40, cost: 1000, worth: 1200 }]);
  });

  it('is not counted again when the trade was typed in the new shares', () => {
    const split = { splits: [{ date: '2026-08-03', factor: 4, label: '4-for-1' }], closes: { '2026-01-05': 25 } };
    const typed = (price: number) => book([{ side: 'buy', shares: 40, price, on: '2026-01-05' }, { side: 'sell', shares: 40, price: 30, on: '2026-03-02' }]);
    expect(soldShares(typed(25), { NVDA: split }).parcels).toMatchObject([{ shares: 40, sharesToday: 40 }]);
    // A price that fits neither side: the count cannot be told.
    expect(soldShares(typed(50), { NVDA: split }).leftOut).toMatchObject([{ shares: 40, reason: 'split' }]);
  });
});

describe('the tax dates of a sale', () => {
  const taxOf = (bought: string, sold: string) =>
    soldShares(book([{ side: 'buy', shares: 1, price: 100, on: bought }, { side: 'sell', shares: 1, price: 110, on: sold }]), read).parcels[0]?.tax;

  it('counts twelve months from the day after the anniversary', () => {
    expect(taxOf('2025-03-03', '2026-03-03')).toEqual({ twelveMonthsOn: '2026-03-03', heldOverTwelveMonths: false, taxYear: '2025-26' });
    expect(taxOf('2025-03-03', '2026-03-04')).toMatchObject({ heldOverTwelveMonths: true });
    expect(taxOf('2024-02-29', '2025-03-01')).toMatchObject({ twelveMonthsOn: '2025-02-28', heldOverTwelveMonths: true });
  });

  it('puts a sale in the tax year from July to June', () => {
    expect(taxYearOf('2026-06-30')).toBe('2025-26');
    expect(taxYearOf('2026-07-01')).toBe('2026-27');
    expect(taxYearOf('2099-12-31')).toBe('2099-00');
  });
});

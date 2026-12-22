/** Files whose columns Lyra cannot name by itself. Every one is made up here - no real person's export. */
import { describe, expect, it } from 'vitest';
import { mergeLots, parseBrokerFiles, splitCsv, type ParseResult, type ReadChoices, type Unmatched } from '../parse';

const parse = (lines: string[], choices?: ReadChoices) =>
  parseBrokerFiles([{ name: 'mine.csv', sources: [{ lines: splitCsv(lines.join('\n')) }] }], choices);
const read = (result: ParseResult) => {
  if (!result.ok) throw new Error(result.error);
  return result as Extract<ParseResult, { ok: true }>;
};
const unmatched = (result: ParseResult): Unmatched | undefined => (result.ok ? undefined : result.unmatched);

const TITLED = ['My shares', '', 'Holding,Number held,Paid each,Bought on,Currency', 'BHP,100,45.10,03/02/2026,AUD', 'AAPL,5,200,04/02/2026,USD'];

describe('a file whose columns Lyra does not know', () => {
  it('finds the table under its title, with the first value of each column', () => {
    expect(unmatched(parse(TITLED))).toEqual({
      file: 'mine.csv', sheet: 0, line: 2, named: true,
      names: ['Holding', 'Number held', 'Paid each', 'Bought on', 'Currency'],
      sample: ['BHP', '100', '45.10', '03/02/2026', 'AUD'],
      known: {},
    });
  });

  it('keeps the columns it did know', () => {
    expect(unmatched(parse(['Company,Units,Paid,Brokerage', 'BHP,100,45.10,10']))?.known).toEqual({ quantity: 1, fee: 3 });
  });

  it('reads the file by the columns picked, and still uses its currency', () => {
    const table = unmatched(parse(TITLED))!;
    const result = read(parse(TITLED, { matches: [{ ...table, picks: { symbol: 0, quantity: 1, price: 2, date: 3 } }] }));
    expect(result.rows).toEqual([
      { symbol: 'BHP.AX', quantity: 100, averageBuyPrice: 45.1, brokerageFee: 0, purchaseDate: '2026-02-03' },
      { symbol: 'AAPL', quantity: 5, averageBuyPrice: 200, brokerageFee: 0, purchaseDate: '2026-02-04' },
    ]);
    expect(result.unplaced).toBeUndefined();
  });

  it('counts the first line when the columns have no names', () => {
    const lines = ['BHP,100,45.10', 'CSL,5,250'];
    const table = unmatched(parse(lines))!;
    expect(table).toMatchObject({ named: false, line: 0, names: ['Column 1', 'Column 2', 'Column 3'] });
    const result = read(parse(lines, { matches: [{ ...table, picks: { symbol: 0, quantity: 1, price: 2 } }], market: 'ASX' }));
    expect(result.rows.map(({ symbol, quantity }) => `${symbol} ${quantity}`)).toEqual(['BHP.AX 100', 'CSL.AX 5']);
  });

  it('takes sales off when a buy or sell column is picked', () => {
    const lines = ['Deal,Holding,Number held,Paid each,Bought on', 'Buy,BHP,100,45,03/02/2026', 'Sell,BHP,40,50,03/03/2026'];
    const table = unmatched(parse(lines))!;
    const result = read(parse(lines, { matches: [{ ...table, picks: { side: 0, symbol: 1, quantity: 2, price: 3, date: 4 } }], market: 'ASX' }));
    expect(result.rows).toMatchObject([{ symbol: 'BHP.AX', quantity: 60 }]);
  });

  it('offers nothing to match in a file too small to hold a share, or one that has its own answer', () => {
    expect(unmatched(parse(['hello,world', '1,2']))).toBeUndefined();
    expect(unmatched(parse(['Date,Reference,Details,Debit($),Credit($),Balance($)', '03/02/2026,C1,B 100 BHP @ 45,4500,,100']))).toBeUndefined();
  });
});

describe('codes with no market', () => {
  const lines = ['Date,Code,Quantity,Price', '03/02/2026,BHP,100,45', '03/02/2026,CBA.AX,10,120'];

  it('says the market is not given, and adds .AX only when told', () => {
    expect(read(parse(lines))).toMatchObject({ unplaced: ['BHP'], rows: [{ symbol: 'BHP' }, { symbol: 'CBA.AX' }] });
    const asx = read(parse(lines, { market: 'ASX' }));
    expect(asx).toMatchObject({ unplaced: ['BHP.AX'], rows: [{ symbol: 'BHP.AX' }, { symbol: 'CBA.AX' }] });
    expect(asx.notes.some((note) => /which exchange/.test(note))).toBe(false);
    expect(read(parse(lines, { market: 'US' })).rows[0].symbol).toBe('BHP');
  });

  it('never moves a share whose market the file gives', () => {
    const result = read(parse(['Date,Code,Quantity,Price,Currency', '03/02/2026,AAPL,10,200,USD'], { market: 'ASX' }));
    expect(result).toMatchObject({ rows: [{ symbol: 'AAPL' }] });
    expect(result.unplaced).toBeUndefined();
  });
});

it('mergeLots joins purchases that are the same after a correction', () => {
  const lot = { symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 45, brokerageFee: 5, purchaseDate: '2026-02-03' };
  expect(mergeLots([lot, { ...lot, quantity: 5 }, { ...lot, averageBuyPrice: 46 }])).toMatchObject([{ quantity: 15, brokerageFee: 10 }, { quantity: 10 }]);
});

it('never reads two figures in one cell as one number, and still reads a space between thousands', () => {
  const result = read(parse(['Date,Code,Quantity,Price,Currency', '03/02/2026,BHP,3 100,45,AUD', '03/02/2026,CSL,5 12,250,AUD']));
  expect(result.rows).toMatchObject([{ symbol: 'BHP.AX', quantity: 3100 }]);
  expect(result.issues).toMatchObject([{ symbol: 'CSL.AX' }]);
});

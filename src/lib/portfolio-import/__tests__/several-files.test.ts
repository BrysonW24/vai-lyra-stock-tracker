/** Several files chosen together. Every file here is made up - no real person's export. */
import { describe, expect, it } from 'vitest';
import { parseBrokerFiles, splitCsv, type ParseResult } from '../parse';

const STAKE = ['Trade Date,Settlement Date,Symbol,Name,Side,Trade Identifier,Units,Avg. Price,Value,Fees,GST,Total Value,Currency'];
const FLEX = ['"ClientAccountID","CurrencyPrimary","AssetClass","Symbol","ListingExchange","TradeID","TradeDate","Quantity","TradePrice","IBCommission","Buy/Sell","LevelOfDetail"'];
const HELD = ['Statement,Header,Field Name,Field Value', 'Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price'];
const stake = (id: string, date: string, code: string, side: string, units: number, price: number) =>
  `${date},,${code},,${side},${id},${units},${price},,3,0,,USD`;

const files = (...lists: string[][]) =>
  parseBrokerFiles(lists.map((lines, i) => ({ name: `year-${i + 1}.csv`, sources: [{ lines: splitCsv(lines.join('\n')) }] })));
const read = (result: ParseResult) => {
  if (!result.ok) throw new Error(result.error);
  return result as Extract<ParseResult, { ok: true }>;
};

const BUY = stake('1', '2025-02-03', 'AAPL', 'Buy', 10, 200);
const JUNE = stake('2', '2025-06-30', 'NVDA', 'Buy', 5, 100);
const SELL = stake('3', '2025-09-01', 'AAPL', 'Sell', 4, 220);

describe('several broker files', () => {
  it.each(['oldest first', 'newest first'])('takes a sale in one year off a buy in another, %s', (order) => {
    const years = [[...STAKE, BUY, JUNE], [...STAKE, SELL]];
    const result = read(files(...(order === 'oldest first' ? years : years.reverse())));
    expect(result.issues).toEqual([]);
    expect(result.notes).toContain('The trades run from 3 Feb 2025 to 1 Sept 2025.');
    expect(result.rows).toEqual([
      { symbol: 'AAPL', quantity: 6, averageBuyPrice: 200, brokerageFee: 1.8, purchaseDate: '2025-02-03' },
      { symbol: 'NVDA', quantity: 5, averageBuyPrice: 100, brokerageFee: 3, purchaseDate: '2025-06-30' },
    ]);
  });

  it('counts a trade that is in two files once, and says so', () => {
    const result = read(files([...STAKE, BUY, JUNE], [...STAKE, JUNE, SELL]));
    expect(result.rows.find((row) => row.symbol === 'NVDA')?.quantity).toBe(5);
    expect(result.notes).toContain('1 trade that was in more than one file is counted once.');
  });

  it('keeps two equal trades with no number that one file lists, with or without a second file that repeats them', () => {
    const unnumbered = stake('', '2025-06-30', 'NVDA', 'Buy', 5, 100);
    const twice = [...STAKE, unnumbered, unnumbered];
    expect(read(files(twice)).rows[0].quantity).toBe(10);
    expect(read(files(twice, twice)).rows[0].quantity).toBe(10);
    expect(read(files(twice)).notes.join(' ')).not.toMatch(/counted once/);
  });

  describe('one numbered trade listed twice in one file, figure for figure', () => {
    const said = (where: string) => `Trade 2 is listed twice in ${where}, so it is counted once: 5 NVDA bought on 30 June 2025.`;
    const byHand = 'If your broker put one number on two equal trades, add the second by hand.';

    it('counts it once and says which trade, so a second real one can be added by hand', () => {
      const result = read(files([...STAKE, JUNE, JUNE]));
      expect(result.rows).toEqual([{ symbol: 'NVDA', quantity: 5, averageBuyPrice: 100, brokerageFee: 3, purchaseDate: '2025-06-30' }]);
      expect(result.issues).toEqual([]);
      expect(result.notes).toEqual(expect.arrayContaining([said('this file'), byHand]));
    });

    it('takes a sale listed twice off the buys once', () => {
      const result = read(files([...STAKE, BUY, SELL, SELL]));
      expect(result.rows[0]).toMatchObject({ symbol: 'AAPL', quantity: 6 });
      expect(result.notes).toContain('Trade 3 is listed twice in this file, so it is counted once: 4 AAPL sold on 1 Sept 2025.');
    });

    it('names the file when several are chosen, and keeps the count of trades that are in more than one file', () => {
      const result = read(files([...STAKE, JUNE, JUNE], [...STAKE, JUNE, BUY]));
      expect(result.rows.find((row) => row.symbol === 'NVDA')?.quantity).toBe(5);
      expect(result.notes).toEqual(expect.arrayContaining([said('year-1.csv'), '1 trade that was in more than one file is counted once.']));
    });

    it('names three and counts the rest when a whole file is listed twice', () => {
      const buys = ['AAPL', 'MSFT', 'NVDA', 'AMD', 'CRM'].map((code, i) => stake(String(i + 1), '2025-02-03', code, 'Buy', 10, 200));
      const result = read(files([...STAKE, ...buys, ...buys]));
      expect(result.rows.map((row) => row.quantity)).toEqual([10, 10, 10, 10, 10]);
      expect(result.notes.filter((note) => note.startsWith('Trade '))).toHaveLength(3);
      expect(result.notes).toContain('2 more trades are listed more than once in one file and counted once.');
    });

    it('is two different trades when any figure differs, the fee too', () => {
      const otherFee = JUNE.replace(',,3,0,', ',,4,0,');
      expect(otherFee).not.toBe(JUNE);
      const result = read(files([...STAKE, BUY, JUNE, otherFee]));
      expect(result.rows.map((row) => row.symbol)).toEqual(['AAPL']);
      expect(result.issues).toHaveLength(2);
      expect(result.notes.join(' ')).not.toMatch(/listed twice/);
    });
  });

  it('keeps trades that differ only in their id', () => {
    const other = stake('9', '2025-06-30', 'NVDA', 'Buy', 5, 100);
    expect(read(files([...STAKE, JUNE], [...STAKE, other])).rows[0].quantity).toBe(10);
  });

  describe('one trade number on two different trades', () => {
    const leftOut = (id: string, symbol: string) => `Trade number ${id} is on two different trades, so ${symbol} is left out for you to add by hand.`;

    it('in one file: the share is left out and both rows are named, never added together', () => {
      const result = read(files([...STAKE, BUY, JUNE, stake('2', '2025-06-30', 'NVDA', 'Buy', 7, 100)]));
      expect(result.rows.map((row) => row.symbol)).toEqual(['AAPL']);
      expect(result.issues).toEqual([
        { line: 3, symbol: 'NVDA', reason: leftOut('2', 'NVDA') },
        { line: 4, symbol: 'NVDA', reason: leftOut('2', 'NVDA') },
      ]);
    });

    it('across two files: another price under the number is not taken for a second trade', () => {
      const result = read(files([...STAKE, BUY, JUNE], [...STAKE, stake('2', '2025-06-30', 'NVDA', 'Buy', 5, 101)]));
      expect(result.rows.map((row) => row.symbol)).toEqual(['AAPL']);
      expect(result.issues).toEqual([
        { file: 'year-1.csv', line: 3, symbol: 'NVDA', reason: leftOut('2', 'NVDA') },
        { file: 'year-2.csv', line: 2, symbol: 'NVDA', reason: leftOut('2', 'NVDA') },
      ]);
    });

    it('names every row under the number, the ones that agree with each other too', () => {
      const result = read(files([...STAKE, BUY, JUNE, JUNE, stake('2', '2025-06-30', 'NVDA', 'Buy', 7, 100)]));
      expect(result.issues.map(({ line }) => line)).toEqual([3, 4, 5]);
      expect(result.notes.join(' ')).not.toMatch(/counted once/);
    });

    it('on two different shares: both are left out', () => {
      const result = read(files([...STAKE, BUY, JUNE, stake('2', '2025-06-30', 'MSFT', 'Buy', 5, 100)]));
      expect(result.rows.map((row) => row.symbol)).toEqual(['AAPL']);
      expect(result.issues.map(({ line, symbol }) => [line, symbol])).toEqual([[3, 'NVDA'], [4, 'MSFT']]);
    });

    it('says nothing of rows that agree, or of rows with no number', () => {
      const unnumbered = stake('', '2025-06-30', 'NVDA', 'Buy', 5, 100);
      expect(read(files([...STAKE, JUNE, JUNE])).issues).toEqual([]);
      expect(read(files([...STAKE, unnumbered, stake('', '2025-07-01', 'NVDA', 'Buy', 7, 90)])).issues).toEqual([]);
    });
  });

  it('adds files from different brokers together', () => {
    const held = [...HELD, 'Open Positions,Data,Summary,Stocks,USD,AAPL,2,1,190'];
    const result = read(files([...STAKE, BUY], held));
    expect(result.broker).toBe('several');
    expect(result.rows.map((row) => row.quantity).sort()).toEqual([10, 2]);
  });

  it('names the file and the line of a problem', () => {
    const result = read(files([...STAKE, JUNE], [...STAKE, SELL]));
    expect(result.issues).toMatchObject([{ file: 'year-2.csv', line: 2, symbol: 'AAPL' }]);
    expect(result.issues[0].reason).toMatch(/add the earlier ones/);
  });

  it('stops at a file it cannot read, and names it', () => {
    expect(files([...STAKE, BUY], ['a,b,c', '1,2,3'])).toMatchObject({ ok: false, file: 'year-2.csv' });
  });

  it('skips a year with no trades', () => {
    expect(read(files([...STAKE, BUY], STAKE)).rows).toHaveLength(1);
    expect(files(STAKE, STAKE)).toEqual({ ok: false, error: 'These files have the right columns but no trades in them.' });
  });

  it('never adds two lists of what is held, or a list and trades from the same broker', () => {
    const held = [...HELD, 'Open Positions,Data,Summary,Stocks,USD,AAPL,2,1,190'];
    const flex = [...FLEX, '"U0","USD","STK","AAPL","NASDAQ","9","20260203","2","190","-1","BUY","EXECUTION"'];
    const two = files(held, held);
    const mixed = files(held, flex);
    expect(two.ok ? '' : two.error).toMatch(/only the newest/);
    expect(mixed.ok ? '' : mixed.error).toMatch(/one kind or the other/);
  });

  it('names the lines it skips, such as reinvested dividends', () => {
    const drp = stake('7', '2025-05-01', 'AAPL', 'DRP', 0.5, 190);
    const result = read(files([...STAKE, BUY, drp, drp, stake('8', '2025-05-02', 'NVDA', 'Dividend', 5, 1)]));
    expect(result.rows).toHaveLength(1);
    expect(result.notes).toContain('Not counted, as they are not a buy or a sell: AAPL (DRP) x 2, NVDA (Dividend).');
  });

  it('asks for a file with no dates on its own', () => {
    const undated = ['Symbol,Side,Units,Price,Currency', 'NVDA,Buy,10,100,USD'];
    expect(files([...STAKE, BUY], undated)).toMatchObject({ ok: false, file: 'year-2.csv' });
    expect(read(files(undated)).rows).toHaveLength(1);
  });
});

describe('Interactive Brokers Flex detail levels', () => {
  const row = (level: string, id: string, quantity: number) =>
    `"U0","AUD","STK","BHP","ASX","${id}","20260203","${quantity}","45","-6","BUY","${level}"`;

  it('counts executions and leaves out the order and closed lots that repeat them', () => {
    const result = read(files([...FLEX, row('ORDER', '', 100), row('EXECUTION', '8', 60), row('EXECUTION', '9', 40), row('CLOSED_LOT', '', 100)]));
    expect(result.rows).toEqual([{ symbol: 'BHP.AX', quantity: 100, averageBuyPrice: 45, brokerageFee: 12, purchaseDate: '2026-02-03' }]);
  });

  it('counts orders when there are no executions', () => {
    expect(read(files([...FLEX, row('ORDER', '', 100)])).rows[0].quantity).toBe(100);
  });
});

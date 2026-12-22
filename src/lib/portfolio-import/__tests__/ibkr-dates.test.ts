/** Purchase dates for an Interactive Brokers holding. Every file here is made up - no real person's export. */
import { describe, expect, it } from 'vitest';
import { parseBrokerFiles, splitCsv, type ParseResult } from '../parse';

const POSITIONS = 'Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis,Close Price,Value,Unrealized P/L,Code';
const TRADES = 'Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,C. Price,Proceeds,Comm/Fee,Basis,Realized P/L,MTM P/L,Code';
const held = (code: string, quantity: number, cost: number) => `Open Positions,Data,Summary,Stocks,AUD,${code},${quantity},1,${cost},0,0,0,0,`;
const trade = (code: string, date: string, quantity: number, price: number) =>
  `Trades,Data,Order,Stocks,AUD,${code},"${date}, 10:30:00",${quantity},${price},0,0,-6,0,0,0,O`;
const statement = (period: string, ...lines: string[]) => ['Statement,Header,Field Name,Field Value', `Statement,Data,Period,"${period}"`, ...lines];

const files = (...lists: string[][]) =>
  parseBrokerFiles(lists.map((lines, i) => ({ name: `file-${i + 1}.csv`, sources: [{ lines: splitCsv(lines.join('\n')) }] })));
const read = (result: ParseResult) => {
  if (!result.ok) throw new Error(result.error);
  return result as Extract<ParseResult, { ok: true }>;
};

const Y2024 = statement('January 1, 2024 - December 31, 2024', POSITIONS, held('BHP', 100, 40.06), TRADES, trade('BHP', '2024-05-01', 100, 40));
const Y2025 = statement('January 1, 2025 - December 31, 2025', POSITIONS, held('BHP', 130, 42), held('CBA', 7, 120), TRADES, trade('BHP', '2025-03-03', 50, 48), trade('BHP', '2025-08-01', -20, 50), trade('CBA', '2025-04-04', 5, 118));

describe('Interactive Brokers purchase dates', () => {
  it('dates a holding when the trades add up to it, and leaves the rest undated', () => {
    const result = read(files(statement('December 31, 2025', POSITIONS, held('BHP', 100, 45.06), held('CBA', 7, 120), TRADES, trade('BHP', '2025-02-03', 100, 45), trade('CBA', '2025-04-04', 5, 118))));
    expect(result.rows).toEqual([
      { symbol: 'BHP.AX', quantity: 100, averageBuyPrice: 45, brokerageFee: 6, purchaseDate: '2025-02-03' },
      { symbol: 'CBA.AX', quantity: 7, averageBuyPrice: 120, brokerageFee: 0 },
    ]);
    expect(result.notes).toContain('There is no purchase date for CBA.AX, as the trades and the holding show different quantities.');
  });

  it.each(['oldest first', 'newest first'])('takes the quantity from the newest statement and the dates from every year, %s', (order) => {
    const result = read(order === 'oldest first' ? files(Y2024, Y2025) : files(Y2025, Y2024));
    expect(result.rows).toEqual([
      { symbol: 'BHP.AX', quantity: 80, averageBuyPrice: 40, brokerageFee: 4.8, purchaseDate: '2024-05-01' },
      { symbol: 'BHP.AX', quantity: 50, averageBuyPrice: 48, brokerageFee: 6, purchaseDate: '2025-03-03' },
      { symbol: 'CBA.AX', quantity: 7, averageBuyPrice: 120, brokerageFee: 0 },
    ]);
    expect(result.issues).toEqual([]);
  });

  it('uses the newest statement alone when an older year is missing', () => {
    const result = read(files(Y2025));
    expect(result.rows.find((row) => row.symbol === 'BHP.AX')).toEqual({ symbol: 'BHP.AX', quantity: 130, averageBuyPrice: 42, brokerageFee: 0 });
  });

  it('asks for the newest when it cannot tell which statement that is', () => {
    const same = files(Y2025, Y2025);
    const noPeriod = files(Y2024, Y2025.filter((line) => !line.includes('Period')));
    for (const result of [same, noPeriod]) expect(result.ok ? '' : result.error).toMatch(/only the newest/);
  });

  it('adds a dated holding to the same share at another broker', () => {
    const commsec = ['Date,Reference,Type,Code,Quantity,Unit Price,Brokerage', '03/02/2023,N1,B,BHP,10,30,10'];
    const result = read(files(Y2024, commsec));
    expect(result.rows.map((row) => [row.quantity, row.purchaseDate])).toEqual([[100, '2024-05-01'], [10, '2023-02-03']]);
  });
});

describe('Interactive Brokers Flex open positions', () => {
  const FLEX = ['"ClientAccountID","CurrencyPrimary","AssetClass","Symbol","Quantity","MarkPrice","CostBasisPrice","OpenDateTime","LevelOfDetail"'];

  it('reads the lots with their own dates, not the summary that repeats them', () => {
    const result = read(files([...FLEX,
      '"U0","AUD","STK","BHP","100","46","45","","SUMMARY"',
      '"U0","AUD","STK","BHP","60","46","40","20240501;103000","LOT"',
      '"U0","AUD","STK","BHP","40","46","52.5","20250303;103000","LOT"',
    ]));
    expect(result.rows).toEqual([
      { symbol: 'BHP.AX', quantity: 60, averageBuyPrice: 40, brokerageFee: 0, purchaseDate: '2024-05-01' },
      { symbol: 'BHP.AX', quantity: 40, averageBuyPrice: 52.5, brokerageFee: 0, purchaseDate: '2025-03-03' },
    ]);
  });

  it('stops at the header of the next section in the same file', () => {
    const result = read(files([...FLEX, '"U0","AUD","STK","BHP","100","46","45","","SUMMARY"',
      '"ClientAccountID","CurrencyPrimary","Symbol","TradeDate","Quantity"', '"U0","AUD","CBA","20250303","5"']));
    expect(result.rows.map((row) => row.symbol)).toEqual(['BHP.AX']);
  });
});

/**
 * moomoo and Webull give a list of orders, not of trades: cancelled ones are in it, and one order can fill in parts.
 * The layouts are from public parsers' own test files for US accounts (fixture-shapes.test.ts names them). Neither
 * is confirmed for an Australian account. Every order is made up.
 */
import { describe, expect, it } from 'vitest';
import { parseBrokerCsv, parseBrokerFiles, splitCsv, type ParseResult } from '../parse';

const read = (result: ParseResult) => {
  if (!result.ok) throw new Error(result.error);
  return result;
};

/** One moomoo order: what was asked for, what filled, and the first part it filled in. */
const order = (side: string, symbol: string, asked: number, status: string, filled: string, time: string, part: string, fees: string) =>
  `"${side}","${symbol}","Sample Co","2.43","${asked}","444.69","${status}","${filled}","${time}","Limit","Day","","RTH","","","US","USD","","${part}","2.37","196.71","${part && time}","US","USD","","","0.99","0.55","0","","","${fees}"`;
const PART = '"","","","","","","","","","","","","","","","","","","100","2.36","236.00","Jun 8, 2026 04:57:06 ET","US","USD","","","","","","","",""';

describe('moomoo, order history', () => {
  it('counts what each order filled, once, with its fees, and leaves out what was cancelled', () => {
    const result = read(parseBrokerCsv([
      '"Side","Symbol","Name","Order Price","Order Qty","Order Amount","Status","Filled@Avg Price","Order Time","Order Type","Time-in-Force","Allow Pre-Market","Session","Trigger price","Position Opening","Markets","Currency","Order Source","Fill Qty","Fill Price","Fill Amount","Fill Time","Markets","Currency","Counterparty","Remarks","Platform Fees","Settlement Fees","Consolidated Audit Trail Fees","SEC Fees","Trading Activity Fees","Total"',
      order('Sell', 'ACME', 83, 'Filled', '83@3.00', 'Nov 10, 2026 10:00:00 ET', '83', '1.54'),
      order('Buy', 'ACME', 500, 'Cancelled', '', 'Jun 9, 2026 09:31:00 ET', '', ''),
      // Asked for 183, filled as 83 and 100: the second part is on a line of its own.
      order('Buy', 'ACME', 183, 'Filled', '183@2.36454', 'Jun 8, 2026 04:57:06 ET', '83', '1.83'),
      PART,
      // Asked for 1,000, and 40 filled before the rest was cancelled.
      order('Buy', 'WIDG', 1000, 'Partially Cancelled', '40@5.00', 'Jun 10, 2026 11:00:00 ET', '40', '1.00'),
    ].join('\n')));
    expect(result.issues).toEqual([]);
    expect(result.rows).toEqual([
      // 83 of 183 sold: 100/183 of the $1.83 stays.
      { symbol: 'ACME', quantity: 100, averageBuyPrice: 2.36454, brokerageFee: 1, purchaseDate: '2026-06-08' },
      { symbol: 'WIDG', quantity: 40, averageBuyPrice: 5, brokerageFee: 1, purchaseDate: '2026-06-10' },
    ]);
    expect(result.unplaced).toBeUndefined();
  });

  it('an order marked Filled that does not say how many leaves its share out, and says so', () => {
    const result = read(parseBrokerCsv([
      '"Side","Symbol","Name","Order Price","Order Qty","Order Amount","Status","Filled@Avg Price","Order Time","Order Type","Time-in-Force","Allow Pre-Market","Session","Trigger price","Position Opening","Markets","Currency","Order Source","Fill Qty","Fill Price","Fill Amount","Fill Time","Markets","Currency","Counterparty","Remarks","Platform Fees","Settlement Fees","Consolidated Audit Trail Fees","SEC Fees","Trading Activity Fees","Total"',
      order('Buy', 'ACME', 183, 'Filled', '', 'Jun 8, 2026 04:57:06 ET', '83', '1.83'),
      order('Buy', 'WIDG', 40, 'Filled', '40@5.00', 'Jun 10, 2026 11:00:00 ET', '40', '1.00'),
    ].join('\n')));
    expect(result.rows.map(({ symbol }) => symbol)).toEqual(['WIDG']);
    expect(result.issues.map(({ line, symbol }) => [line, symbol])).toEqual([[2, 'ACME']]);
  });
});

describe('Webull, order history', () => {
  const lines = (rows: string[]) => [{ name: 'orders.csv', sources: [{ lines: splitCsv(rows.join('\n')) }] }];

  it('counts what filled at the average price, the month first where the file says it is New York time', () => {
    const result = read(parseBrokerFiles(lines([
      'Name,Symbol,Side,Status,Filled,Total Qty,Price,Avg Price,Time-in-Force,Placed Time,Filled Time',
      'Sample Co,ACME,Sell,Filled,4,4,120.00,120.50,DAY,11/10/2025 10:00:00 EST,11/10/2025 10:00:01 EST',
      'Sample Co,ACME,Buy,Cancelled,0,50,90.00,,DAY,03/04/2025 10:00:00 EST,',
      'Sample Co,ACME,Buy,Filled,10,10,@100.00,99.50,GTC,02/03/2025 09:53:38 EST,02/04/2025 09:53:38 EST',
    ]), { market: 'US' }));
    expect(result.issues).toEqual([]);
    expect(result.rows).toEqual([{ symbol: 'ACME', quantity: 6, averageBuyPrice: 99.5, brokerageFee: 0, purchaseDate: '2025-02-04' }]);
    expect(result.notes).toContain('This file does not list brokerage, so it is not in the cost.');
  });

  it('a day that could be read either way round is not guessed at', () => {
    const result = read(parseBrokerFiles(lines([
      'Name,Symbol,Side,Status,Filled,Total Qty,Price,Avg Price,Time-in-Force,Placed Time,Filled Time',
      'Sample Co,ACME,Buy,Filled,10,10,100.00,99.50,GTC,02/03/2025 09:53:38 AEDT,02/03/2025 09:53:38 AEDT',
      'Sample Co,WIDG,Buy,Filled,10,10,100.00,99.50,GTC,25/03/2025 09:53:38 AEDT,25/03/2025 09:53:38 AEDT',
    ]), { market: 'US' }));
    expect(result.rows).toEqual([{ symbol: 'WIDG', quantity: 10, averageBuyPrice: 99.5, brokerageFee: 0, purchaseDate: '2025-03-25' }]);
    expect(result.issues).toEqual([{ line: 2, symbol: 'ACME', reason: 'The date is not readable. ACME is left out so it is not half counted.' }]);
  });
});

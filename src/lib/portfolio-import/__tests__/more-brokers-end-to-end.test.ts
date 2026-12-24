/**
 * Sharesies, Pearler, Sharesight and the Interactive Brokers Transaction History, each from its own file to the
 * holdings it should give. The layouts are from public parsers, public sample files and import guides
 * (fixture-shapes.test.ts names each source and says none is checked against a real export). Every trade is made up.
 */
import { describe, expect, it } from 'vitest';
import { parseBrokerFiles, type ParseResult, type ReadChoices } from '../parse';
import { openBrokerFiles } from '../read-file';
import { xlsxFile } from './xlsx-file';

type Read = Extract<ParseResult, { ok: true }>;

const csv = (name: string, lines: string[]) => ({ name, size: 1, text: async () => lines.join('\n') }) as unknown as File;
const workbook = (name: string, sheets: Parameters<typeof xlsxFile>[0]) => {
  const data = xlsxFile(sheets);
  return { name, size: data.byteLength, arrayBuffer: async () => data } as unknown as File;
};
async function read(file: File, choices: ReadChoices = {}): Promise<Read> {
  const opened = await openBrokerFiles([file]);
  const result: ParseResult = Array.isArray(opened) ? parseBrokerFiles(opened, choices) : { ok: false, ...opened };
  if (!result.ok) throw new Error(result.error);
  return result;
}

describe('Sharesies, Transaction Report', () => {
  it('the code, the market and the fee are read under its own names, and a sale comes off the buy', async () => {
    const result = await read(csv('transaction-report.csv', [
      'Trade ID,Trade date,Instrument code,Instrument name,Market code,Quantity,Price,Transaction type,Currency,Amount,Transaction fee,Transaction method,Portfolio,Initiated by',
      'a-1,2025-02-03 20:00:01.120000 (UTC),ACME,Acme Sample Inc,NASDAQ,10.00000000,90.000,BUY,usd,900,2.00000,BUY,Growth,Investor',
      'a-2,2025-11-10 15:30:00.000000 (UTC),ACME,Acme Sample Inc,NASDAQ,4.00000000,120.000,SELL,usd,480,2.00000,SELL,Growth,Investor',
      'a-3,2025-03-05 23:00:01.000000 (UTC),CBA,Sample Bank,ASX,5.00000000,100.000,BUY,aud,500,1.50000,BUY,Growth,Investor',
      'a-4,2025-03-05 23:00:01.000000 (UTC),KIWI,Sample Kiwi,NZX,5.00000000,2.000,BUY,nzd,10,0.10000,BUY,Growth,Investor',
    ]));
    expect(result.rows).toEqual([
      // 4 of 10 sold: 6/10 of the $2 fee stays.
      { symbol: 'ACME', quantity: 6, averageBuyPrice: 90, brokerageFee: 1.2, purchaseDate: '2025-02-03' },
      { symbol: 'CBA.AX', quantity: 5, averageBuyPrice: 100, brokerageFee: 1.5, purchaseDate: '2025-03-06' },
    ]);
    expect(result.issues).toEqual([{ line: 5, symbol: 'KIWI', reason: 'Lyra covers US and ASX listings, not NZD ones.' }]);
    expect(result.unplaced).toBeUndefined();
  });
});

describe('a time given in UTC', () => {
  // 10am in Sydney is 11pm UTC the day before in summer and midnight UTC in winter. A US session is one day either way.
  it.each([
    ['an ASX trade in summer', '2025-03-05 23:00:01.000000 (UTC)', 'ASX', 'aud', '2025-03-06'],
    ['an ASX trade on New Year\'s Eve UTC', '2024-12-31T23:30:00Z', 'ASX', 'aud', '2025-01-01'],
    ['an ASX trade in winter', '2025-07-02 00:00:01.000000 (UTC)', 'ASX', 'aud', '2025-07-02'],
    ['an ASX close in winter', '2025-07-02 06:10:00.000000 (UTC)', 'ASX', 'aud', '2025-07-02'],
    ['a US trade', '2025-02-03 20:00:01.120000 (UTC)', 'NASDAQ', 'usd', '2025-02-03'],
    ['a US trade after hours', '2025-02-04 00:30:00.000000 (UTC)', 'NASDAQ', 'usd', '2025-02-03'],
  ])('is the day at the exchange: %s', async (_, when, market, currency, day) => {
    const result = await read(csv('transaction-report.csv', [
      'Trade ID,Trade date,Instrument code,Instrument name,Market code,Quantity,Price,Transaction type,Currency,Amount,Transaction fee,Transaction method,Portfolio,Initiated by',
      `a-1,${when},ACME,Acme Sample,${market},5.00000000,100.000,BUY,${currency},500,1.50000,BUY,Growth,Investor`,
    ]));
    expect(result.issues).toEqual([]);
    expect(result.rows[0].purchaseDate).toBe(day);
  });

  it.each([
    ['an ASX code in summer', '2025-03-05T23:00:00Z', 'CBA.AX', '2025-03-06'],
    ['an ASX code at 10am in winter', '2025-07-02T00:00:00Z', 'CBA.AX', '2025-07-02'],
    ['an ASX code a minute later', '2025-07-02T00:01:00Z', 'CBA.AX', '2025-07-02'],
    // Midnight UTC is how some files write a day with no time. As a US time it would be the evening before, here a Sunday.
    ['a US share at midnight UTC, winter', '2025-02-03T00:00:00Z', 'ACME', '2025-02-03'],
    ['a US share at midnight UTC, summer', '2025-07-02 00:00:00.000000 (UTC)', 'ACME', '2025-07-02'],
  ])('with no currency or market column, goes by the code: %s', async (_, when, code, day) => {
    const result = await read(csv('mine.csv', ['Symbol,Trade Date,Side,Quantity,Price', `${code},${when},Buy,5,100`]), { market: 'US' });
    expect(result.issues).toEqual([]);
    expect(result.rows).toEqual([{ symbol: code, quantity: 5, averageBuyPrice: 100, brokerageFee: 0, purchaseDate: day }]);
  });
});

describe('Pearler, historical trades', () => {
  it('Trade Type is the side and Brokerage Fee the fee', async () => {
    const result = await read(csv('trades.csv', [
      'Symbol,Exchange,Trade Date,Trade Type,Quantity,Price,Brokerage Fee',
      'CBA,ASX,03/02/2025,Buy,10,100,6.50',
      'CBA,ASX,09/11/2025,Sell,4,160,6.50',
    ]));
    expect(result.rows).toEqual([{ symbol: 'CBA.AX', quantity: 6, averageBuyPrice: 100, brokerageFee: 3.9, purchaseDate: '2025-02-03' }]);
  });
});

describe('Sharesight, All Trades', () => {
  it('the CSV: lines above and below the table, a star in two names, and a sale with a negative quantity', async () => {
    const result = await read(csv('All Trades Report.csv', [
      'Sample Portfolio - All Trades Report between 2025-01-01 and 2025-12-24,,,,,,,,,,,,',
      ',,,,,,,,,,,,',
      'Market,Code,Name,Type,Date,Quantity,Price *,Brokerage *,Currency,Exchange Rate,Value,,Comments',
      'NASDAQ,FOO,FOO Inc,Buy,03/02/2025,10,250,5,USD,1.5,1666.67,All Trades,',
      'NASDAQ,FOO,FOO Inc,Sell,09/11/2025,-4,300,5,USD,1.5,-800,All Trades,',
      ',,,,,,,,,,,,',
      '* Prices and brokerage are specified in market currency.,,,,,,,,,,,,',
    ]));
    expect(result.rows).toEqual([{ symbol: 'FOO', quantity: 6, averageBuyPrice: 250, brokerageFee: 3, purchaseDate: '2025-02-03' }]);
    expect(result.issues).toEqual([]);
  });

  it('the workbook: a trade on the Combined sheet and again on its market sheet is counted once, a reinvested dividend is counted', async () => {
    const header = ['Code', 'Market Code', 'Name', 'Date', 'Type', 'Qty', 'Price', 'Instrument Currency', 'Cost Base Per Share (nzd)', 'Brokerage', 'Brokerage Currency', 'Exch. Rate', 'Value', ''];
    const asx = [
      ['CBA', 'ASX', 'Sample Bank', '03/02/2025', 'Buy', 10, 100, 'AUD', 110, 5, 'AUD', 0.9, 1111, ''],
      ['CBA', 'ASX', 'Sample Bank', '26/09/2025', 'Reinvestment', 1, 150, 'AUD', 160, 0, 'AUD', 0.9, 166, ''],
      ['CBA', 'ASX', 'Sample Bank', '27/09/2025', 'Split', 5, 0, 'AUD', 0, 0, 'AUD', 0.9, 0, ''],
    ];
    const us = [['FOO', 'NASDAQ', 'FOO Inc', '05/03/2025', 'Buy', 3, 250, 'USD', 400, 4, 'NZD', 0.6, 1250, '']];
    const result = await read(workbook('AllTradesReport.xlsx', {
      Combined: [['Sample Portfolio'], [''], header, ...asx, ...us],
      ASX: [['Sample Portfolio'], [''], ['ASX'], header, ...asx],
      NASDAQ: [['Sample Portfolio'], [''], ['NASDAQ'], header, ...us],
    }));
    expect(result.issues).toEqual([]);
    expect(result.rows).toEqual([
      { symbol: 'CBA.AX', quantity: 10, averageBuyPrice: 100, brokerageFee: 5, purchaseDate: '2025-02-03' },
      { symbol: 'CBA.AX', quantity: 1, averageBuyPrice: 150, brokerageFee: 0, purchaseDate: '2025-09-26' },
      { symbol: 'FOO', quantity: 3, averageBuyPrice: 250, brokerageFee: 0, purchaseDate: '2025-03-05' },
    ]);
    expect(result.notes).toContain('The brokerage on FOO is in another currency than the share, or the file does not say which, so it is not in the cost.');
    expect(result.notes).toContain('Not counted, as they are not a buy or a sell: CBA (Split).');
  });
});

describe('Interactive Brokers, Transaction History', () => {
  it('the trades are counted and the dividend among them is named', async () => {
    const result = await read(csv('U0000000.TRANSACTIONS.csv', [
      'Statement,Header,Field Name,Field Value',
      'Statement,Data,Title,Transaction History',
      'Transaction History,Header,Date,Account,Description,Transaction Type,Symbol,Quantity,Price,Gross Amount ,Commission,Net Amount',
      'Transaction History,Data,2025-11-10,U***00000,SAMPLE FUND,Sell,VT,-4.0,120.0,480.0,-1.0,479.0',
      'Transaction History,Data,2025-11-03,U***00000,VT(US0000000000) Cash Dividend USD 0.50 per Share,Dividend,VT,-,-,5.0,-,5.0',
      'Transaction History,Data,2025-02-03,U***00000,SAMPLE FUND,Buy,VT,10.0,100.0,-1000.0,-1.0,-1001.0',
    ]), { market: 'US' });
    expect(result.broker).toBe('ibkr');
    expect(result.rows).toEqual([{ symbol: 'VT', quantity: 6, averageBuyPrice: 100, brokerageFee: 0.6, purchaseDate: '2025-02-03' }]);
    expect(result.notes).toContain('Not counted, as they are not a buy or a sell: VT (Dividend).');
  });
});

describe('Interactive Brokers, Transaction History with a Price Currency', () => {
  const history = (...lines: string[]) => csv('U0000000.TRANSACTIONS.csv', [
    'Statement,Header,Field Name,Field Value',
    ...lines,
    'Transaction History,Header,Date,Account,Description,Transaction Type,Symbol,Quantity,Price,Price Currency,Gross Amount ,Commission,Net Amount',
    'Transaction History,Data,2025-02-03,U***00000,SAMPLE FUND,Buy,VT,10.0,100.0,USD,-1550.0,-1.55,-1551.55',
    'Transaction History,Data,2025-02-03,U***00000,SAMPLE BANK,Buy,CBA,5.0,100.0,AUD,-500.0,-6.0,-506.0',
  ]);

  it('the commission is added only to a share in the account\'s own currency, and the review says so', async () => {
    const result = await read(history('Summary,Data,Base Currency,AUD'));
    expect(result.rows.map(({ symbol, brokerageFee }) => [symbol, brokerageFee])).toEqual([['VT', 0], ['CBA.AX', 6]]);
    expect(result.notes.filter((note) => /currency/i.test(note) && note.includes('VT') && !note.includes('CBA'))).toHaveLength(1);
  });

  it('with no line that names the account\'s currency, no commission is added', async () => {
    const result = await read(history());
    expect(result.rows.map(({ symbol, brokerageFee }) => [symbol, brokerageFee])).toEqual([['VT', 0], ['CBA.AX', 0]]);
    expect(result.notes.some((note) => note.includes('VT') && note.includes('CBA.AX'))).toBe(true);
  });
});

describe('CMC Invest, a reversed trade', () => {
  it('leaves the share out and says so, rather than counting a trade that was undone', async () => {
    const row = (code: string, id: string, reverses: string) => `0000000,SAMPLE HOLDER,${code},${id},Buy,,2025-02-03,2025-02-05,100,1.000000,100,10,10.00,1.00,0.00,0.00,0.00,0.00,0.00,1011,${reverses}`;
    const result = await read(csv('Confirmations.csv', [
      'Account Number,Account Name,AsxCode,Confirmation Number,Order Type,As at Date,Trade Date,Settlement Date,Avg Price,Exch Rate,Price,Quantity,Brokerage,GST,Stampduty,Application Fee,OtherCharge,Fee,Discount,Consideration,Reverse Confirmation Number',
      row('CBA', '30000001', '0'),
      row('BHP', '30000002', '0'),
      row('BHP', '30000003', '30000002'),
    ]));
    expect(result.rows.map(({ symbol }) => symbol)).toEqual(['CBA.AX']);
    expect(result.issues).toEqual([{ line: 4, symbol: 'BHP.AX', reason: 'This BHP.AX trade is marked as reversed, so BHP.AX is left out for you to add by hand.' }]);
  });
});

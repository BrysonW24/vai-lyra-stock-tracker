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
      { symbol: 'CBA.AX', quantity: 5, averageBuyPrice: 100, brokerageFee: 1.5, purchaseDate: '2025-03-05' },
    ]);
    expect(result.issues).toEqual([{ line: 5, symbol: 'KIWI', reason: 'Lyra covers US and ASX listings, not NZD ones.' }]);
    expect(result.unplaced).toBeUndefined();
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
    expect(result.notes).toContain('The brokerage on FOO is in another currency than the share, so it is not in the cost.');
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

/**
 * The other Australian brokers a friend may use: SelfWealth, CMC Invest, nabtrade, Superhero and Bell Direct.
 * The same three trades are written into each broker's own file, and each file must give the same book:
 * 10 CBA bought, 100 BHP bought, 4 CBA sold.
 *
 * The layouts are from public parsers, public sample files and import guides (fixture-shapes.test.ts names
 * each source and says none is checked against a real export). The trades are made up: no real person's
 * file is here.
 */
import { describe, expect, it } from 'vitest';
import { buildLocalPortfolioHoldings, type LocalQuotes } from '@/lib/local-dashboard';
import { compareWithIndex } from '@/lib/portfolio-frame';
import { mergeImported, parseBrokerFiles, type ParseResult, type ReadChoices } from '../parse';
import { openBrokerFiles } from '../read-file';
import { xlsxFile } from './xlsx-file';

type Read = Extract<ParseResult, { ok: true }>;

const csv = (name: string, lines: string[]) => ({ name, size: 1, text: async () => lines.join('\r\n') }) as unknown as File;

/** The screen's own read: open the file, then count it with what the reader chose. */
async function read(file: File, choices: ReadChoices = {}): Promise<Read> {
  const opened = await openBrokerFiles([file]);
  const result: ParseResult = Array.isArray(opened) ? parseBrokerFiles(opened, choices) : { ok: false, ...opened };
  if (!result.ok) throw new Error(result.error);
  return result;
}

/** What is held once the sale of 4 CBA is taken off the 10 bought: 6/10 of that buy's brokerage stays with it. */
const book = (brokerage: number) => [
  { symbol: 'CBA.AX', quantity: 6, averageBuyPrice: 100, brokerageFee: Math.round(brokerage * 0.6 * 1e6) / 1e6, purchaseDate: '2025-02-03' },
  { symbol: 'BHP.AX', quantity: 100, averageBuyPrice: 40, brokerageFee: brokerage, purchaseDate: '2025-03-05' },
];

/** SelfWealth, Trading Account, Movements: a trade or a transfer per row, the code bare, no market named. */
const SELFWEALTH = csv('Movements-SAMPLE2025-01-01-2025-12-24.csv', [
  'Trade Date,Settlement Date,Action,Reference,Code,Name,Units,Average Price,Consideration,Brokerage,Total',
  '2025-02-03 00:00:00,2025-02-05 00:00:00,Buy,2000001,CBA,SAMPLE BANK,10,100.000000,1000.0000,9.50,1009.50',
  '2025-03-05 00:00:00,2025-03-07 00:00:00,Buy,2000002,BHP,SAMPLE MINER,100,40.000000,4000.0000,9.50,4009.50',
  '2025-06-10 00:00:00,2025-06-10 00:00:00,In,2000003,BHP,SAMPLE MINER,3,,,,',
  '2025-11-09 00:00:00,2025-11-11 00:00:00,Sell,2000004,CBA,SAMPLE BANK,4,160.000000,640.0000,9.50,630.50',
]);

/** CMC Invest, Account, Confirmations: the brokerage is listed without its GST, which has a column of its own. */
const CMC = csv('Confirmations.csv', [
  'Account Number,Account Name,AsxCode,Confirmation Number,Order Type,As at Date,Trade Date,Settlement Date,Avg Price,Exch Rate,Price,Quantity,Brokerage,GST,Stampduty,Application Fee,OtherCharge,Fee,Discount,Consideration,Reverse Confirmation Number',
  '0000000,SAMPLE HOLDER,CBA,30000004,Sell,,2025-11-09,2025-11-11,160.0000,1.000000,160.00000000,4.000000000,10.00,1.00,0.00,0.00,0.00,0.00,0.00,629.0000,0',
  '0000000,SAMPLE HOLDER,BHP,30000003,Buy,,2025-03-05,2025-03-07,40.0000,1.000000,40.00000000,100.000000000,10.00,1.00,0.00,0.00,0.00,0.00,0.00,4011.0000,0',
  '0000000,SAMPLE HOLDER,CBA,30000001,Buy,,2025-02-03,2025-02-05,100.0000,1.000000,100.00000000,10.000000000,10.00,1.00,0.00,0.00,0.00,0.00,0.00,1011.0000,0',
]);

/** nabtrade, Confirmations: the code carries its exchange, and the fee includes GST. */
const NABTRADE = csv('Confirmation Notes 202512241456.csv', [
  'Date,Confirmation No.,Code,Quantity,Action,Avg. price,Fees,Settl. value',
  '09/11/2025,40000004,CBA.ASX,4.000000,Sell,160.00,14.95,625.05',
  '05/03/2025,40000003,BHP.ASX,100.000000,Buy,40.00,14.95,4014.95',
  '03/02/2025,40000001,CBA.ASX,10.000000,Buy,100.00,14.95,1014.95',
]);

/** Superhero, Reports, Transaction Statement: lines above the columns, money written with a dollar sign, a total line last. */
const SUPERHERO = csv('TransactionStatement.csv', [
  'Transaction Statement',
  'SAMPLE HOLDER',
  'Account,0000000',
  'From,01/01/2025',
  'To,24/12/2025',
  '',
  'Australian shares',
  '',
  '',
  'Transaction Date,Settlement Date,Security,Security Code,Transaction Type,Quantity,Average Price,Net Amount,Brokerage,GST,Tax',
  '03/02/2025,05/02/2025,Sample Bank,CBA,Buy,10,$100.00,"-$1,000.00",$5.00,$0.45,$0.00',
  '05/03/2025,07/03/2025,Sample Miner,BHP,Buy,100,$40.00,"-$4,000.00",$5.00,$0.45,$0.00',
  '09/11/2025,11/11/2025,Sample Bank,CBA,Sell,4,$160.00,$640.00,$5.00,$0.45,$0.00',
  'TOTAL,,,,,,,"-$4,360.00",$15.00,$1.35,$0.00',
]);

/** Bell Direct, Contract Note History: a workbook, a title line above the columns, the day written with its month's name. */
const bellDirect = () => {
  const data = xlsxFile({
    'Contract Note History': [
      ['Contract Note History Report for client ID:', '0000000'],
      ['Date Created', 'Date Completed', 'Settlement Date', 'Order', 'Buy/Sell', 'Stock Code', 'Description', 'Quantity', 'Average Transacted Price', 'Trade Value', 'Brokerage', 'Contract'],
      ['03 Feb 2025 10:47', '03 Feb 2025 10:47', '05 Feb 2025', '50000001', 'Buy', 'CBA', 'Buy 10 CBA @ Market To Limit $100.00', 10, 100, 1000, 15, '60000001'],
      ['05 Mar 2025 11:02', '05 Mar 2025 11:02', '07 Mar 2025', '50000002', 'Buy', 'BHP', 'Buy 100 BHP @ Market To Limit $40.00', 100, 40, 4000, 15, '60000002'],
      ['09 Nov 2025 14:30', '09 Nov 2025 14:30', '11 Nov 2025', '50000003', 'Sell', 'CBA', 'Sell 4 CBA @ Market To Limit $160.00', 4, 160, 640, 15, '60000003'],
    ],
  });
  return { name: 'ContractNoteHistory.xlsx', size: data.byteLength, arrayBuffer: async () => data } as unknown as File;
};

describe('the other Australian brokers, each from its own file to the same book', () => {
  it('CMC Invest: Buy and Sell are read from Order Type, the GST is added to the brokerage, and AsxCode means the ASX', async () => {
    const result = await read(CMC);
    expect(result.issues).toEqual([]);
    // 10.00 brokerage and 1.00 GST a trade: 11.00, and 6/10 of it left on the CBA still held.
    expect(result.rows).toEqual(book(11));
    expect(result.unplaced).toBeUndefined();
    expect([...result.traded].sort()).toEqual(['BHP.AX', 'CBA.AX']);
    expect(result.notes).toContain('Sales are taken off your oldest buys first.');
  });

  it('CMC Invest: from the file to a value and a return beside the ASX 200', async () => {
    const { holdings: local } = mergeImported([], (await read(CMC)).rows, []);
    const prices: LocalQuotes = { 'CBA.AX': { price: 150, currency: 'AUD' }, 'BHP.AX': { price: 45, currency: 'AUD' } };
    const holdings = buildLocalPortfolioHoldings(local, [], prices);
    expect(holdings.map(({ symbol, marketValue }) => [symbol, marketValue])).toEqual([['CBA.AX', 900], ['BHP.AX', 4500]]);
    // The ASX 200: up 10% since the February buy and 8800/8400 since the March one.
    const [against] = compareWithIndex(holdings, { AUD: { dates: ['2025-02-03', '2025-03-05', '2025-12-04'], closes: [8000, 8400, 8800] } });
    // Paid 600 + 6.60 and 4,000 + 11, and worth 5,400 now.
    const cost = 606.6 + 4011;
    expect(against).toMatchObject({ currency: 'AUD', counted: 2, skipped: 0, since: '2025-02-03' });
    expect(against.yoursPct).toBeCloseTo((5400 / cost - 1) * 100, 6);
    expect(against.indexPct).toBeCloseTo(((606.6 * 1.1 + 4011 * (8800 / 8400)) / cost - 1) * 100, 6);
  });

  // One row that is not a buy or a sell once put the whole file back to a list of what is held: 10 and 4 CBA, where 6 are.
  const CMC_HEADER = 'Account Number,Account Name,AsxCode,Confirmation Number,Order Type,As at Date,Trade Date,Settlement Date,Avg Price,Exch Rate,Price,Quantity,Brokerage,GST,Stampduty,Application Fee,OtherCharge,Fee,Discount,Consideration,Reverse Confirmation Number';
  const cmcRow = (code: string, id: string, side: string, date: string, price: string, quantity: string) =>
    `0000000,SAMPLE HOLDER,${code},${id},${side},,${date},,${price},1.000000,${price},${quantity},10.00,1.00,0.00,0.00,0.00,0.00,0.00,0,0`;
  const cmc = (buy: string, sell: string, ...others: string[]) => csv('Confirmations.csv', [
    CMC_HEADER,
    cmcRow('CBA', '30000004', sell, '2025-11-09', '160', '4'),
    ...others,
    cmcRow('BHP', '30000003', buy, '2025-03-05', '40', '100'),
    cmcRow('CBA', '30000001', buy, '2025-02-03', '100', '10'),
  ]);

  it.each([
    ['a dividend', cmcRow('CBA', '30000005', 'Dividend', '2025-09-26', '2.25', '10'), 'CBA (Dividend)'],
    ['a row with no side', cmcRow('CBA', '30000005', '', '2025-09-26', '2.25', '10'), 'CBA (blank)'],
    ['a total line', ',,Total,,,,,,,,,114,30.00,3.00,0.00,0.00,0.00,0.00,0.00,5651,', 'TOTAL (blank)'],
  ])('CMC Invest: %s among the trades is named as not counted, and the sale still comes off the buy', async (_, row, named) => {
    const result = await read(cmc('Buy', 'Sell', row));
    expect(result.issues).toEqual([]);
    expect(result.rows).toEqual(book(11));
    expect(result.notes).toContain(`Not counted, as they are not a buy or a sell: ${named}.`);
  });

  it('CMC Invest: a dividend beside buys alone is not counted as shares held', async () => {
    const result = await read(csv('Confirmations.csv', [
      CMC_HEADER,
      cmcRow('CBA', '30000005', 'Dividend', '2025-09-26', '2.25', '10'),
      cmcRow('CBA', '30000001', 'Buy', '2025-02-03', '100', '10'),
    ]));
    expect(result.rows).toEqual([{ symbol: 'CBA.AX', quantity: 10, averageBuyPrice: 100, brokerageFee: 11, purchaseDate: '2025-02-03' }]);
    expect(result.notes).toContain('Not counted, as they are not a buy or a sell: CBA (Dividend).');
  });

  it('CMC Invest: sides written B and S are a buy and a sale', async () => {
    const result = await read(cmc('B', 'S'));
    expect(result.issues).toEqual([]);
    expect(result.rows).toEqual(book(11));
  });

  it('Superhero: Buy and Sell are read from Transaction Type, the day from Transaction Date, and the GST is added', async () => {
    const result = await read(SUPERHERO, { market: 'ASX' });
    expect(result.issues).toEqual([]);
    // 5.00 brokerage and 0.45 GST a trade.
    expect(result.rows).toEqual(book(5.45));
  });

  it('Superhero: its file does not say the market, so the reader is asked', async () => {
    const result = await read(SUPERHERO);
    expect([...(result.unplaced ?? [])].sort()).toEqual(['BHP', 'CBA']);
  });

  it('SelfWealth: read by its columns and not called a CommSec file, a transfer in named as not counted', async () => {
    const result = await read(SELFWEALTH, { market: 'ASX' });
    expect(result.broker).toBe('unknown');
    expect(result.issues).toEqual([]);
    expect(result.rows).toEqual(book(9.5));
    expect(result.notes).toContain('Not counted, as they are not a buy or a sell: BHP (In).');
  });

  it('SelfWealth: its file does not say the market, so the reader is asked', async () => {
    expect([...((await read(SELFWEALTH)).unplaced ?? [])].sort()).toEqual(['BHP', 'CBA']);
  });

  it('nabtrade: the code with its exchange, day-first dates and a fee that includes GST', async () => {
    const result = await read(NABTRADE);
    expect(result.issues).toEqual([]);
    expect(result.rows).toEqual(book(14.95));
    expect(result.unplaced).toBeUndefined();
  });

  it('Bell Direct: the workbook is read, the price from Average Transacted Price and the day from Date Completed', async () => {
    const result = await read(bellDirect(), { market: 'ASX' });
    expect(result.issues).toEqual([]);
    expect(result.rows).toEqual(book(15));
  });
});

describe('a file whose Buy and Sell column has a name Lyra does not know', () => {
  it('is still read as trades, so a sale is never counted as a holding', async () => {
    const result = await read(csv('trades.csv', [
      'Date,Code,Deal,Quantity,Price',
      '03/02/2025,CBA,Buy,10,100',
      '09/11/2025,CBA,Sell,4,160',
    ]), { market: 'ASX' });
    expect(result.rows).toEqual([{ symbol: 'CBA.AX', quantity: 6, averageBuyPrice: 100, brokerageFee: 0, purchaseDate: '2025-02-03' }]);
  });

  const HELD_SIX = [{ symbol: 'CBA.AX', quantity: 6, averageBuyPrice: 100, brokerageFee: 0, purchaseDate: '2025-02-03' }];

  it.each([
    ['a dividend among them', 'Buy', 'Sell', '26/09/2025,CBA,Dividend,10,2.25'],
    ['more than one word', 'Buy - Market', 'Sell - Market', ''],
    ['single letters', 'B', 'S', ''],
    ['single letters and a dividend', 'B', 'S', '26/09/2025,CBA,Dividend,10,2.25'],
  ])('is read as trades with %s', async (_, buy, sell, other) => {
    const result = await read(csv('trades.csv', [
      'Date,Code,Deal,Quantity,Price',
      `03/02/2025,CBA,${buy},10,100`,
      other,
      `09/11/2025,CBA,${sell},4,160`,
    ]), { market: 'ASX' });
    expect(result.rows).toEqual(HELD_SIX);
    expect(result.notes.some((note) => note.includes('CBA (Dividend)'))).toBe(other !== '');
  });

  it('is read as trades when the reader named the other columns and left Buy or sell out', async () => {
    const lines = ['Opened,Company,Deal,Held,Paid', '03/02/2025,CBA,Buy,10,100', '09/11/2025,CBA,Sell,4,160'];
    const picks = { date: 0, symbol: 1, quantity: 3, price: 4 };
    const result = await read(csv('trades.csv', lines), { market: 'ASX', matches: [{ file: 'trades.csv', sheet: 0, line: 0, named: true, picks }] });
    expect(result.rows).toEqual(HELD_SIX);
  });

  it.each([
    ['read by its column names', undefined],
    ['with its columns named by hand', { date: 0, symbol: 1, quantity: 2, price: 3 }],
  ])('a note that starts with Sell is not taken for one, in a list %s', async (_, picks) => {
    const result = await read(csv('held.csv', [
      'Date,Code,Quantity,Price,Notes',
      '03/02/2025,CBA,10,100,',
      '05/03/2025,BHP,100,40,Sell above 50',
      '06/03/2025,WES,20,60,long term',
    ]), { market: 'ASX', ...(picks ? { matches: [{ file: 'held.csv', sheet: 0, line: 0, named: true, picks }] } : {}) });
    expect(result.issues).toEqual([]);
    expect(result.rows.map(({ symbol, quantity }) => [symbol, quantity])).toEqual([['CBA.AX', 10], ['BHP.AX', 100], ['WES.AX', 20]]);
  });

  it.each([
    ['Sold early', ''],
    ['Sell', 'Buy more later'],
  ])('is found when a comment before it says %s', async (onSale, onBuy) => {
    const result = await read(csv('trades.csv', [
      'Date,Code,Comment,Deal,Quantity,Price',
      `03/02/2025,CBA,${onBuy},Buy,10,100`,
      '26/09/2025,CBA,,Dividend,10,2.25',
      `09/11/2025,CBA,${onSale},Sell,4,160`,
      '10/11/2025,BHP,,Buy,100,40',
    ]), { market: 'ASX' });
    expect(result.issues).toEqual([]);
    expect(result.rows.map(({ symbol, quantity }) => [symbol, quantity])).toEqual([['CBA.AX', 6], ['BHP.AX', 100]]);
  });

  it('a sale and a dividend with no buy in the file are never counted as shares held', async () => {
    const opened = await openBrokerFiles([csv('trades.csv', [
      'Date,Code,Deal,Quantity,Price',
      '26/09/2025,CBA,Dividend,10,2.25',
      '09/11/2025,CBA,Sell,4,160',
    ])]);
    if (!Array.isArray(opened)) throw new Error(opened.error);
    expect(parseBrokerFiles(opened, { market: 'ASX' })).toMatchObject({ ok: true, rows: [], issues: [{ symbol: 'CBA.AX' }] });
  });

  it('single letters in a list with no dates are not taken for one', async () => {
    const result = await read(csv('held.csv', ['Code,Class,Quantity,Price', 'CBA,S,10,100', 'BHP,S,100,40']), { market: 'ASX' });
    expect(result.rows.map(({ symbol, quantity }) => [symbol, quantity])).toEqual([['CBA.AX', 10], ['BHP.AX', 100]]);
  });

  it('the kind of order in an Interactive Brokers file is not taken for one', async () => {
    const result = await read(csv('flex.csv', ['CurrencyPrimary,Symbol,OrderType,Quantity,CostBasisPrice', 'USD,MSFT,LMT,4,400']));
    expect(result.rows.map(({ symbol, quantity }) => [symbol, quantity])).toEqual([['MSFT', 4]]);
  });

  it('a column that only sometimes says Buy or Sell is not taken for one', async () => {
    const result = await read(csv('held.csv', [
      'Date,Code,View,Quantity,Price',
      '03/02/2025,CBA,Buy,10,100',
      '05/03/2025,BHP,Hold,100,40',
    ]), { market: 'ASX' });
    expect(result.rows.map(({ symbol, quantity }) => [symbol, quantity])).toEqual([['CBA.AX', 10], ['BHP.AX', 100]]);
  });
});

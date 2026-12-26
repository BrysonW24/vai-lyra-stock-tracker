/**
 * CommSec, from the file to the figure. Each file CommSec gives a customer is read, saved to the book on
 * this device, priced, and set against the ASX 200 the way the portfolio page does it.
 *
 * The layouts are CommSec's, taken from public parsers and from the text of real contract notes
 * (fixture-shapes.test.ts names each source). The trades are made up: no real person's file is here.
 */
import { describe, expect, it } from 'vitest';
import { buildLocalPortfolioHoldings, type LocalQuotes } from '@/lib/local-dashboard';
import { compareWithIndex } from '@/lib/portfolio-frame';
import { mergeImported, parseBrokerFiles, type ParseResult } from '../parse';
import { openBrokerFiles } from '../read-file';
import { lotToday, type SplitHistory } from '../splits';
import { pdfFile, type Placed } from './pdf-file';

type Read = Extract<ParseResult, { ok: true }>;

const csv = (name: string, lines: string[]) => ({ name, size: 1, text: async () => lines.join('\r\n') }) as unknown as File;
const pdf = (name: string, words: Placed[]) => {
  const data = pdfFile([words]);
  return { name, size: data.byteLength, arrayBuffer: async () => data } as unknown as File;
};

/** The screen's own read: open the files, then count them with the share splits it looked up. */
async function read(files: File[], splits?: SplitHistory): Promise<ParseResult> {
  const opened = await openBrokerFiles(files);
  return Array.isArray(opened) ? parseBrokerFiles(opened, { splits }) : { ok: false, ...opened };
}
async function readOk(files: File[], splits?: SplitHistory): Promise<Read> {
  const result = await read(files, splits);
  if (!result.ok) throw new Error(result.error);
  return result;
}
const why = (result: ParseResult) => (result.ok ? 'it was read' : result.error);

/** One trade per row, newest first, as the Confirmations page downloads it. */
const confirmations = (...rows: string[]) => csv('ConfirmationDetails.csv', [
  'Confirmation Number,Order Number,Trade Date,Buy/ Sell,Security,Units,Average Price ($),Brokerage (inc GST.),Net Proceeds ($),Settlement Date,Confirmation Status',
  ...rows,
]);
/** The cash account: a trade is a sentence in Details, and its amount has the brokerage in it. */
const transactions = (name: string, ...rows: string[]) => csv(name, [
  'Date,Reference,Details,Debit($),Credit($),Balance($)',
  ...rows,
]);
/** The end of year summary: one row per trade, with the brokerage in a column of its own name. */
const summary = (...rows: string[]) => csv('EOFYTransactions.csv', [
  'Code,Company,Date,Type,Quantity,Unit Price ($),Trade Value ($),Brokerage+GST ($),GST ($),Contract Note,Total Value ($)',
  ...rows,
]);

/** Where the labels and the second column start on a contract note. */
const LEFT = 40;
const RIGHT = 430;
interface Note { id: string; code: string; units: string; price: string; date: string; settles: string; consideration: string; brokerage: string; total: string }
const top: Placed[] = [[RIGHT, 590, 'TAX INVOICE'], [RIGHT, 578, 'CONFIRMATION'], [LEFT, 574, 'Please retain for taxation purposes']];
/** A buy, in the order a 2020 note prints it: the code stands alone between the company and the security. */
const bought = ({ id, code, units, price, date, settles, consideration, brokerage, total }: Note): Placed[] => [
  [LEFT, 590, 'BUY'], ...top,
  [LEFT, 560, 'WE HAVE BOUGHT THE FOLLOWING SECURITIES FOR YOU'],
  [LEFT, 546, 'COMPANY: EXAMPLE HOLDINGS LIMITED'],
  [RIGHT, 539, code],
  [LEFT, 532, 'SECURITY: ORDINARY FULLY PAID'],
  [LEFT, 518, `DATE: ${date}`], [RIGHT, 518, 'UNITS AT PRICE'],
  [LEFT, 504, `AS AT DATE: ${date}`], [RIGHT, 504, units], [RIGHT + 70, 504, price],
  [LEFT, 490, `CONFIRMATION NO: ${id}`],
  [RIGHT, 483, `AVERAGE PRICE: ${price}`],
  [LEFT, 476, `ORDER NO: N${id}`],
  [LEFT, 462, 'ACCOUNT NO: 1234567'], [RIGHT, 462, 'PID 1402 HIN 12345678'],
  [RIGHT, 455, 'ORDER COMPLETED'],
  [LEFT, 448, `TOTAL UNITS: ${units}`],
  [LEFT, 434, `CONSIDERATION (AUD): $${consideration}`], [RIGHT, 434, 'CONTRACT COMMENTS:'],
  [LEFT, 420, `BROKERAGE & COSTS INCL GST: $${brokerage}`], [RIGHT, 420, '55000000 0400000000'],
  [LEFT, 406, '(may include printed confirmation postal fee)'], [RIGHT, 406, '158'],
  [LEFT, 392, 'APPLICATION MONEY: $0.00'],
  [LEFT, 378, `TOTAL COST: $${total}`],
  [LEFT, 364, 'TOTAL GST: $0.91'],
  [LEFT, 350, `SETTLEMENT DATE: ${settles}`],
  [LEFT, 336, 'PAYMENT METHOD - DIRECT DEBIT OF CLEARED'],
];
/** A sale, as a 2020 note prints it: no colon after COMPANY or SECURITY, and the code at the end of the security's line. */
const sold = ({ id, code, units, price, date, settles, consideration, brokerage, total }: Note): Placed[] => [
  ...top,
  [LEFT, 560, 'WE HAVE SOLD THE FOLLOWING SECURITIES FOR YOU'], [RIGHT, 560, 'Ex Dividend'],
  [LEFT, 546, 'COMPANY EXAMPLE HOLDINGS LIMITED'],
  [LEFT, 532, 'SECURITY ORDINARY FULLY PAID'], [RIGHT, 532, code],
  [LEFT, 518, `DATE: ${date}`],
  [LEFT, 504, `AS AT DATE: ${date}`], [RIGHT, 504, 'UNITS AT PRICE'],
  [LEFT, 490, `CONFIRMATION NO: ${id}`], [RIGHT, 490, units], [RIGHT + 70, 490, price],
  [LEFT, 476, `ORDER NO: N${id}`],
  [LEFT, 462, 'ACCOUNT NO: 1234567'], [RIGHT, 462, `AVERAGE PRICE: ${price}`],
  [LEFT, 448, `TOTAL UNITS: ${units}`],
  [LEFT, 434, `CONSIDERATION (AUD): $${consideration}`], [RIGHT, 434, 'PID 1402 HIN 12345678'],
  [LEFT, 420, `BROKERAGE & COSTS INCL GST: $${brokerage}`], [RIGHT, 420, 'ORDER COMPLETED'],
  [LEFT, 406, '(may include printed confirmation postal fee)'], [RIGHT, 406, 'CONTRACT COMMENTS:'],
  [LEFT, 392, 'APPLICATION MONEY: $0.00'],
  [RIGHT, 385, '55000000 0400000000'],
  [LEFT, 378, `NET PROCEEDS: $${total}`],
  [LEFT, 364, 'TOTAL GST: $0.91'], [RIGHT, 364, '105'],
  [LEFT, 350, `SETTLEMENT DATE: ${settles}`],
  [LEFT, 336, 'PAYMENT METHOD - DIRECT CREDIT TO NOMINATED'],
];

/** The same three trades in every file: 10 CBA bought, 100 BHP bought, 4 CBA sold. */
const BOOK = [
  { symbol: 'CBA.AX', quantity: 6, averageBuyPrice: 100, brokerageFee: 6, purchaseDate: '2026-02-03' },
  { symbol: 'BHP.AX', quantity: 100, averageBuyPrice: 40, brokerageFee: 19.95, purchaseDate: '2026-03-05' },
];
const CONFIRMED = confirmations(
  '120000004,N150000004,09/11/2026,S,CBA,4,160.000,10.00,630.00,11/11/2026,Confirmed',
  '120000003,N150000003,5/03/2026,B,BHP,100,40.000,19.95,4019.95,9/03/2026,Confirmed',
  '120000001,N150000001,03/02/2026,B,CBA,10,100.000,10.00,1010.00,05/02/2026,Confirmed',
);
const LEDGER = transactions('Transactions_1234567_01012026_24122026.csv',
  '11/11/2026,P40000003,Direct Transfer - Payee SAMPLE HOLDER,630.00,,0.00',
  '09/11/2026,C120000004,S 4 CBA @ 160.000000,,630.00,630.00',
  '09/03/2026,R40000002,Direct Transfer,,4019.95,0.00',
  '05/03/2026,C120000003,B 100 BHP @ 40.000000,4019.95,,-4019.95',
  '05/02/2026,R40000001,Direct Transfer,,1010.00,0.00',
  '03/02/2026,C120000001,B 10 CBA @ 100.000000,1010.00,,-1010.00',
);

/** Today's prices, as the quote read gives them for a share outside the scan. */
const PRICES: LocalQuotes = { 'CBA.AX': { price: 150, currency: 'AUD' }, 'BHP.AX': { price: 45, currency: 'AUD' } };
/** The ASX 200: up 10% since the February buy and about 4.8% since the March one. */
const ASX200 = { dates: ['2026-02-03', '2026-03-05', '2026-12-04'], closes: [8000, 8400, 8800] };

/** Saved on this device with nothing held, then priced and set against the index. */
function saved(result: Read) {
  const { holdings: local } = mergeImported([], result.rows, []);
  const holdings = buildLocalPortfolioHoldings(local, [], PRICES);
  return { local, holdings, against: compareWithIndex(holdings, { AUD: ASX200 }) };
}

describe('CommSec files, from the file to the return', () => {
  it('the Confirmations CSV becomes a book, a value and a return against the ASX 200', async () => {
    const result = await readOk([CONFIRMED]);
    expect(result.broker).toBe('commsec');
    expect(result.issues).toEqual([]);
    expect(result.rows).toEqual(BOOK);

    const { local, holdings, against } = saved(result);
    expect(local).toEqual(BOOK);
    expect(holdings.map(({ symbol, currency, marketValue }) => [symbol, currency, marketValue])).toEqual([['CBA.AX', 'AUD', 900], ['BHP.AX', 'AUD', 4500]]);
    // Paid 606.00 and 4,019.95, brokerage in, and worth 5,400 now. The same money in the index grew 10% and 8800/8400.
    const cost = 606 + 4019.95;
    expect(against).toHaveLength(1);
    expect(against[0]).toMatchObject({ currency: 'AUD', index: 'ASX 200', counted: 2, skipped: 0, since: '2026-02-03', indexDate: '2026-12-04' });
    expect(against[0].yoursPct).toBeCloseTo((5400 / cost - 1) * 100, 6);
    expect(against[0].indexPct).toBeCloseTo(((606 * 1.1 + 4019.95 * (8800 / 8400)) / cost - 1) * 100, 6);
  });

  it('the account Transactions CSV gives the same book, with brokerage worked out from each amount', async () => {
    const result = await readOk([LEDGER]);
    expect(result.broker).toBe('commsec');
    expect(result.issues).toEqual([]);
    expect(result.rows).toEqual(BOOK);
    expect(result.notes).toContain('The trades run from 3 Feb 2026 to 9 Nov 2026.');
    expect(saved(result).against[0]).toMatchObject({ counted: 2, skipped: 0 });
  });

  it('a Transactions CSV with no trade in it says which file has them', async () => {
    const cash = transactions('Transactions_1234567_01122026_24122026.csv', '11/11/2026,P40000003,Direct Transfer - Payee SAMPLE HOLDER,630.00,,0.00');
    expect(why(await read([cash]))).toMatch(/no share trades.*Confirmations/);
  });

  it('the end of year Transaction Summary is read as CommSec, with its brokerage and a sale written as a negative', async () => {
    const result = await readOk([summary(
      'CBA,COMMONWEALTH BANK OF AUSTRALIA.,03/02/2026,Buy,10,100.00,1000.00,10.00,0.91,120000001,1010.00',
      'BHP,BHP GROUP LIMITED,05/03/2026,Buy,100,40.00,4000.00,19.95,1.81,120000003,4019.95',
      'CBA,COMMONWEALTH BANK OF AUSTRALIA.,09/11/2026,Sell,-4,160.00,-640.00,10.00,0.91,120000004,-630.00',
    )]);
    expect(result.broker).toBe('commsec');
    expect(result.unplaced).toBeUndefined();
    expect(result.rows).toEqual(BOOK);
  });

  it('contract notes, a buy and a sale chosen together, give the same book', async () => {
    const result = await readOk([
      pdf('120000001.pdf', bought({ id: '120000001', code: 'CBA', units: '10', price: '100.000000', date: '03/02/2026', settles: '05/02/2026', consideration: '1,000.00', brokerage: '10.00', total: '1,010.00' })),
      pdf('120000003.pdf', bought({ id: '120000003', code: 'BHP', units: '100', price: '40.000000', date: '05/03/2026', settles: '09/03/2026', consideration: '4,000.00', brokerage: '19.95', total: '4,019.95' })),
      pdf('120000004.pdf', sold({ id: '120000004', code: 'CBA', units: '4', price: '160.000000', date: '09/11/2026', settles: '11/11/2026', consideration: '640.00', brokerage: '10.00', total: '630.00' })),
    ]);
    expect(result.broker).toBe('commsec');
    expect(result.rows).toEqual(BOOK);
    expect(result.notes).toContain('A PDF can be misread, so check every row against it before saving.');
    expect(saved(result).against[0]).toMatchObject({ counted: 2, skipped: 0 });
  });

  it('a sale note with the code beside the security is read, thousands comma and all', async () => {
    const result = await readOk([
      pdf('buy.pdf', bought({ id: '120000010', code: 'WTC', units: '1,500', price: '20.000000', date: '03/02/2026', settles: '05/02/2026', consideration: '30,000.00', brokerage: '36.00', total: '30,036.00' })),
      pdf('sell.pdf', sold({ id: '120000011', code: 'WTC', units: '1,000', price: '28.060000', date: '09/09/2026', settles: '11/09/2026', consideration: '28,060.00', brokerage: '28.06', total: '28,031.94' })),
    ]);
    expect(result.rows).toEqual([{ symbol: 'WTC.AX', quantity: 500, averageBuyPrice: 20, brokerageFee: 12, purchaseDate: '2026-02-03' }]);
  });

  it('a sale note whose code runs on from the security is read', async () => {
    const note = { id: '120000004', code: 'CBA', units: '4', price: '160.000000', date: '09/11/2026', settles: '11/11/2026', consideration: '640.00', brokerage: '10.00', total: '630.00' };
    const runOn = (security: string) => pdf('sale.pdf', sold(note).flatMap((placed): Placed[] => (placed[2] === 'SECURITY ORDINARY FULLY PAID' ? [[LEFT, 532, security]] : placed[2] === 'CBA' ? [] : [placed])));
    const bought10 = confirmations('120000001,N150000001,03/02/2026,B,CBA,10,100.000,10.00,1010.00,05/02/2026,Confirmed');
    const result = await readOk([bought10, runOn('SECURITY ORDINARY FULLY PAID CBA')]);
    expect(result.issues).toEqual([]);
    expect(result.rows).toEqual([BOOK[0]]);
    // A word that still describes the security is not a code, so the note is refused whole.
    for (const word of ['CDI', 'ORD', 'SHARES', 'TRUST', 'ETF', 'STOCK', 'SECS', 'CPS']) {
      expect(why(await read([runOn(`SECURITY ORDINARY FULLY PAID ${word}`)])), word).toMatch(/could not be read/);
    }
    expect(why(await read([runOn('SECURITY ORDINARY FULLY PAID')]))).toMatch(/could not be read/);
  });

  it('a ledger line that starts as a trade and cannot be read leaves its share out, and says so', async () => {
    const result = await readOk([transactions('Transactions_1234567_01012026_24122026.csv',
      '09/11/2026,C120000004,S 4 CBA AT MARKET,,630.00,630.00',
      '05/03/2026,C120000003,B 100 BHP @ 40.000000,4019.95,,-4019.95',
      '03/02/2026,C120000001,B 10 CBA @ 100.000000,1010.00,,-1010.00',
    )]);
    expect(result.rows.map(({ symbol }) => symbol)).toEqual(['BHP.AX']);
    expect(result.issues).toEqual([{ line: 2, symbol: 'CBA.AX', reason: 'The buy price must be more than zero. CBA.AX is left out so it is not half counted.' }]);
  });

  it('a ledger that writes the words in full is read the same', async () => {
    const result = await readOk([transactions('Transactions_1234567_01012026_24122026.csv',
      '09/11/2026,C120000004,Sold 4 CBA @ 160.000000,,630.00,630.00',
      '03/02/2026,C120000001,Buy 10 CBA @ 100.000000,1010.00,,-1010.00',
    )]);
    expect(result.issues).toEqual([]);
    expect(result.rows).toEqual([{ symbol: 'CBA.AX', quantity: 6, averageBuyPrice: 100, brokerageFee: 6, purchaseDate: '2026-02-03' }]);
  });

  it.each([
    ['a line that says it is a reversal', '04/02/2026,R1,REVERSAL B 10 CBA @ 100.000000,,1010.00,0.00', 'A trade in it was reversed or corrected.'],
    ['a buy that paid money back', '04/02/2026,C120000009,B 10 CBA @ 100.000000,,1010.00,0.00', 'A trade in it was reversed or corrected.'],
    ['a sale that cost money', '04/02/2026,C120000009,S 10 CBA @ 100.000000,990.00,,0.00', 'A trade in it was reversed or corrected.'],
    ['the code before the shares', '09/11/2026,C120000004,S CBA 4 @ 160.000000,,630.00,0.00', 'This trade is not readable.'],
    ['an amount that is not these shares at this price', '09/11/2026,C120000004,B 10 CBA @ 1.000000,1010.00,,0.00', 'The amount paid does not match the shares and the price.'],
  ])('%s leaves the share out, and says so', async (_, line, why) => {
    const result = await readOk([transactions('Transactions_1234567_01012026_24122026.csv', line,
      '05/03/2026,C120000003,B 100 BHP @ 40.000000,4019.95,,-4019.95',
      '03/02/2026,C120000001,B 10 CBA @ 100.000000,1010.00,,-1010.00',
    )]);
    expect(result.rows.map(({ symbol }) => symbol)).toEqual(['BHP.AX']);
    expect(result.issues).toEqual([{ line: 2, symbol: 'CBA.AX', reason: `${why} CBA.AX is left out so it is not half counted.` }]);
  });

  // How CommSec writes any of these is not known, so each is made up.
  it.each([
    ['a reversal of a code that is all digits', '360', 'REVERSAL B 10 360 @ 100.000000', 'A trade in it was reversed or corrected.'],
    ['the code before the shares, where it starts with a digit', '88E', 'S 88E 4 @ 160.000000', 'This trade is not readable.'],
    ['a reversal that gives the trade number alone', 'CBA', 'REVERSAL C120000001', 'A trade in it was reversed or corrected.'],
    ['a reversal with no price', 'CBA', 'Reversal 10 CBA', 'A trade in it was reversed or corrected.'],
    ['a cancelled trade with an amount', 'CBA', 'Cancel trade 10 CBA $100.00', 'A trade in it was reversed or corrected.'],
    ['a word before the B', 'CBA', 'REV B 10 CBA @ 100.000000', 'This trade is not readable.'],
    ['a word before the S', 'CBA', 'Trade S 4 CBA @ 160.000000', 'This trade is not readable.'],
    ['Sale', 'CBA', 'Sale 4 CBA @ 160.000000', 'This trade is not readable.'],
    ['Sale with no price', 'CBA', 'Sale of 4 CBA', 'This trade is not readable.'],
    ['a buy back', 'CBA', 'Buy back 10 CBA @ 100.000000', 'This trade is not readable.'],
    ['a sale facility', 'CBA', 'Sell facility 10 CBA @ 100.000000', 'This trade is not readable.'],
  ])('%s leaves the share out, and says so', async (_, code, detail, why) => {
    const result = await readOk([transactions('Transactions_1234567_01012026_24122026.csv',
      `04/04/2026,X1,${detail},,1010.00,0.00`,
      '05/03/2026,C120000003,B 100 BHP @ 40.000000,4019.95,,-4019.95',
      `03/02/2026,C120000001,B 10 ${code} @ 100.000000,1010.00,,-1010.00`,
    )]);
    expect(result.rows.map(({ symbol }) => symbol)).toEqual(['BHP.AX']);
    expect(result.issues).toEqual([{ line: 2, symbol: `${code}.AX`, reason: `${why} ${code}.AX is left out so it is not half counted.` }]);
  });

  it('a reversal that shares the reference of its trade leaves that share out', async () => {
    const result = await readOk([transactions('Transactions_1234567_01012026_24122026.csv',
      '04/04/2026,C120000001,Reversal,,1010.00,0.00',
      '05/03/2026,C120000003,B 100 BHP @ 40.000000,4019.95,,-4019.95',
      '03/02/2026,C120000001,B 10 CBA @ 100.000000,1010.00,,-1010.00',
    )]);
    expect(result.rows.map(({ symbol }) => symbol)).toEqual(['BHP.AX']);
    expect(result.issues.map(({ line, symbol }) => [line, symbol])).toEqual([[2, 'CBA.AX']]);
  });

  it('a reversal that does not say which share is shown to the reader, and every share is kept', async () => {
    const result = await readOk([transactions('Transactions_1234567_01012026_24122026.csv',
      '04/04/2026,X1,REVERSAL C119999999,,1010.00,0.00',
      '03/02/2026,C120000001,B 10 CBA @ 100.000000,1010.00,,-1010.00',
    )]);
    expect(result.rows.map(({ symbol, quantity }) => [symbol, quantity])).toEqual([['CBA.AX', 10]]);
    expect(result.notes).toContain('Line 2 of the file does not say which share was reversed or corrected, so check your shares against CommSec: REVERSAL C119999999.');
  });

  it('interest, fees, dividends and transfers of money are still passed over, with nothing said', async () => {
    const trade = '03/02/2026,C120000001,B 10 CBA @ 100.000000,1010.00,,-1010.00';
    const alone = await readOk([transactions('Transactions_1234567_01012026_24122026.csv', trade)]);
    const among = await readOk([transactions('Transactions_1234567_01012026_24122026.csv',
      '30/06/2026,I1,Debit interest 1000.00 @ 9.5%,9.50,,0.00',
      '29/06/2026,I2,Interest adjustment 1000 AUD @ 4.5%,,4.50,0.00',
      '28/06/2026,I3,Dividend correction,,4.50,0.00',
      '27/06/2026,D1,Direct Credit CBA DIVIDEND,,20.00,0.00',
      '26/06/2026,D2,CBA DIVIDEND 10 SHARES @ 2.10,,21.00,0.00',
      '25/06/2026,P1,BPAY 1000,,1000.00,0.00',
      '24/06/2026,P2,Sale proceeds to bank account,100.00,,0.00',
      trade,
    )]);
    expect(among.rows).toEqual(alone.rows);
    expect(among.issues).toEqual([]);
    expect(among.notes).toEqual(alone.notes);
  });

  it('a buy with a negative quantity in the Confirmations file is not counted as a second buy', async () => {
    const result = await readOk([confirmations(
      '120000041,N150000041,5/03/2026,B,BHP,100,40.000,19.95,4019.95,9/03/2026,Confirmed',
      '120000042,N150000042,04/02/2026,B,CBA,-10,100.000,-10.00,-1010.00,06/02/2026,Confirmed',
      '120000040,N150000040,03/02/2026,B,CBA,10,100.000,10.00,1010.00,05/02/2026,Confirmed',
    )]);
    expect(result.rows.map(({ symbol }) => symbol)).toEqual(['BHP.AX']);
    expect(result.issues).toEqual([{ line: 3, symbol: 'CBA.AX', reason: 'A buy in it has a negative quantity. CBA.AX is left out so it is not half counted.' }]);
  });

  it('a Confirmations file that has lost its brokerage column says the cost is without it', async () => {
    const result = await readOk([csv('Confirmations.csv', [
      'Confirmation Number,Order Number,Trade Date,Buy/ Sell,Security,Units,Average Price ($),Settlement Date,Confirmation Status',
      '120000040,N150000040,03/02/2026,B,CBA,10,100.000,05/02/2026,Confirmed',
    ])]);
    expect(result.rows).toEqual([{ symbol: 'CBA.AX', quantity: 10, averageBuyPrice: 100, brokerageFee: 0, purchaseDate: '2026-02-03' }]);
    expect(result.notes).toContain('This file does not list brokerage, so it is not in the cost.');
    expect((await readOk([CONFIRMED])).notes.join(' ')).not.toContain('does not list brokerage');
  });

  it('shares from a dividend plan or a float are named as not counted', async () => {
    const result = await readOk([transactions('Transactions_1234567_01012026_24122026.csv',
      '04/04/2026,X1,IPO 100 ABC @ 1.00,100.00,,0.00',
      '01/04/2026,D1,DRP 2 CBA @ 110.00,,,0.00',
      '03/02/2026,C120000001,B 10 CBA @ 100.000000,1010.00,,-1010.00',
    )]);
    expect(result.rows.map(({ symbol, quantity }) => [symbol, quantity])).toEqual([['CBA.AX', 10]]);
    expect(result.notes).toContain('Not counted, as they are not a buy or a sell: ABC (IPO), CBA (DRP).');
  });

  it('shares moved in on the ledger are named as not counted', async () => {
    const result = await readOk([transactions('Transactions_1234567_01012026_24122026.csv',
      '10/03/2026,C120000009,B 50 WES TRANSFER IN,0.00,,0.00',
      '03/02/2026,C120000001,B 10 CBA @ 100.000000,1010.00,,-1010.00',
    )]);
    expect(result.rows.map(({ symbol, quantity }) => [symbol, quantity])).toEqual([['CBA.AX', 10]]);
    expect(result.notes).toContain('Not counted, as they are not a buy or a sell: WES (Transfer).');
  });

  it('an older ledger, with its Type column and Detail in place of Details, is read the same', async () => {
    const result = await readOk([csv('Transactions.csv', [
      'Date,Reference,Type,Detail,Debit ($),Credit ($),Balance ($)',
      '16/05/2019,R39000001,Receipt,,,4019.95,',
      '14/05/2019,C89000001,Contract,B 100 BHP @ 40.0000,4019.95,,4019.95',
    ])]);
    expect(result.rows).toEqual([{ symbol: 'BHP.AX', quantity: 100, averageBuyPrice: 40, brokerageFee: 19.95, purchaseDate: '2019-05-14' }]);
  });

  it('a note with no code on it is refused, and a number alone on a lower line is not taken for one', async () => {
    const words = sold({ id: '120000012', code: '', units: '10', price: '5.000000', date: '09/09/2026', settles: '11/09/2026', consideration: '50.00', brokerage: '10.00', total: '40.00' })
      .filter(([, , text]) => text !== '');
    expect(why(await read([pdf('sell.pdf', [...words, [RIGHT, 343, '158']])]))).toMatch(/Part of this contract note could not be read/);
  });
});

describe('CommSec files chosen together', () => {
  it('a trade in both the Confirmations and the Transactions file is counted once', async () => {
    const result = await readOk([CONFIRMED, LEDGER]);
    expect(result.rows).toEqual(BOOK);
    expect(result.notes).toContain('3 trades that were in more than one file are counted once.');
  });

  it('says how many trades were read, with one in both files counted once', async () => {
    expect((await readOk([CONFIRMED])).tradeCount).toBe(3);
    expect((await readOk([CONFIRMED, LEDGER])).tradeCount).toBe(3);
  });

  it('gives no number of trades for a list of what is held, and no day bought', async () => {
    const held = await readOk([csv('Holdings.csv', ['Code,Avail Units,Purchase($),Last($)', 'CBA,10,100.000,120.000'])]);
    expect(held.rows).toEqual([{ symbol: 'CBA.AX', quantity: 10, averageBuyPrice: 100, brokerageFee: 0 }]);
    expect(held).not.toHaveProperty('tradeCount');
  });

  it('counts the trades alone when a list of what is held is chosen with them', async () => {
    const elsewhere = csv('Holdings.csv', ['Code,Quantity,Average Price', 'WES,5,60', 'TLS,100,4', 'ANZ,20,30']);
    const both = await readOk([CONFIRMED, elsewhere]);
    expect(both.rows.map(({ symbol }) => symbol)).toEqual(expect.arrayContaining(['CBA.AX', 'BHP.AX']));
    expect(both.rows).toHaveLength(5);
    expect(both.tradeCount).toBe(3);
  });

  it.each([
    ['with no trades in it adds none', [], 3],
    ['with trades of its own gives no number, as one may be in both', [
      'Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,Proceeds,Comm/Fee',
      'Trades,Data,Order,Stocks,USD,MSFT,"2026-02-03, 10:00:00",5,400,-2000,-1',
    ], undefined],
  ])('an Interactive Brokers statement chosen with them, %s', async (_, trades, expected) => {
    const statement = csv('Activity.csv', [
      'Statement,Header,Field Name,Field Value',
      'Statement,Data,Title,Activity Statement',
      'Statement,Data,Period,"January 1, 2026 - December 24, 2026"',
      'Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis',
      'Open Positions,Data,Summary,Stocks,USD,MSFT,5,1,400.2,2001',
      'Open Positions,Data,Summary,Stocks,USD,AAPL,2,1,200,400',
      ...trades,
    ]);
    const both = await readOk([CONFIRMED, statement]);
    expect(both.rows.map(({ symbol }) => symbol)).toEqual(expect.arrayContaining(['CBA.AX', 'BHP.AX', 'MSFT', 'AAPL']));
    expect(both.tradeCount).toBe(expected);
  });

  it('a trade the two files date two days apart is still one trade, by its confirmation number', async () => {
    // The cash account is not confirmed to date a trade by the day it traded and not the day it settled.
    const traded = confirmations('120000030,N150000030,03/02/2026,B,CBA,10,100.000,10.00,1010.00,05/02/2026,Confirmed');
    const settled = transactions('Transactions_1234567_01012026_24122026.csv', '05/02/2026,C120000030,B 10 CBA @ 100.000000,1010.00,,-1010.00');
    expect((await readOk([traded, settled])).rows).toEqual([{ symbol: 'CBA.AX', quantity: 10, averageBuyPrice: 100, brokerageFee: 10, purchaseDate: '2026-02-03' }]);
  });

  it('one confirmation number on two different quantities is not guessed at: the share is left out', async () => {
    const listed = confirmations(
      '120000041,N150000041,5/03/2026,B,BHP,100,40.000,19.95,4019.95,9/03/2026,Confirmed',
      '120000040,N150000040,03/02/2026,B,CBA,10,100.000,10.00,1010.00,05/02/2026,Confirmed',
    );
    const ledger = transactions('Transactions_1234567_01012026_24122026.csv', '03/02/2026,C120000040,B 12 CBA @ 100.000000,1210.00,,-1210.00');
    const result = await readOk([listed, ledger]);
    expect(result.rows.map((row) => row.symbol)).toEqual(['BHP.AX']);
    const reason = 'Trade number 120000040 is on two different trades, so CBA.AX is left out for you to add by hand.';
    expect(result.issues).toEqual([
      { file: 'ConfirmationDetails.csv', line: 3, symbol: 'CBA.AX', reason },
      { file: 'Transactions_1234567_01012026_24122026.csv', line: 2, symbol: 'CBA.AX', reason },
    ]);
  });

  it('a low-priced share keeps what was paid, where the listed average price is rounded', async () => {
    // 50,000 at 1.85 cents is 925.00, and 944.95 with brokerage. The Confirmations file lists the price as 0.019.
    const rounded = confirmations('120000020,N150000020,03/02/2026,B,ZZZ,50000,0.019,19.95,944.95,05/02/2026,Confirmed');
    const exact = transactions('Transactions_1234567_01012026_24122026.csv', '03/02/2026,C120000020,B 50000 ZZZ @ 0.018500,944.95,,-944.95');
    const lot = [{ symbol: 'ZZZ.AX', quantity: 50000, averageBuyPrice: 0.0185, brokerageFee: 19.95, purchaseDate: '2026-02-03' }];
    expect((await readOk([rounded])).rows).toEqual(lot);
    expect((await readOk([exact])).rows).toEqual(lot);
    expect((await readOk([rounded, exact])).rows).toEqual(lot);
  });

  it('a year of Transactions that sells what an earlier year bought asks for the earlier file', async () => {
    const later = transactions('Transactions_1234567_01072026_24122026.csv', '09/11/2026,C120000004,S 4 CBA @ 160.000000,,630.00,630.00');
    const result = await readOk([later]);
    expect(result.rows).toEqual([]);
    expect(result.issues.map(({ reason }) => reason).join(' ')).toMatch(/sells more CBA\.AX than it shows bought/);
  });
});

describe('a CommSec share that split', () => {
  // 5-for-1 on 1 July 2025: 50.00 paid in February 2025 reads 10.00 in today's prices.
  const SPLITS: SplitHistory = { 'EXA.AX': { splits: [{ date: '2025-07-01', factor: 5, label: '5-for-1' }], closes: { '2025-02-03': 10, '2026-03-05': 12 } } };
  const lots = [{ symbol: 'EXA.AX', quantity: 80, averageBuyPrice: 50, brokerageFee: 8, purchaseDate: '2025-02-03' }];

  it.each([
    ['Confirmations', confirmations(
      '120000031,N150000031,05/03/2026,S,EXA,100,12.000,10.00,1190.00,09/03/2026,Confirmed',
      '120000030,N150000030,03/02/2025,B,EXA,100,50.000,10.00,5010.00,05/02/2025,Confirmed')],
    ['Transactions', transactions('Transactions_1234567_01012025_24122026.csv',
      '05/03/2026,C120000031,S 100 EXA @ 12.000000,,1190.00,1190.00',
      '03/02/2025,C120000030,B 100 EXA @ 50.000000,5010.00,,-5010.00')],
  ])('%s: a sale after the split comes off the old shares at the split ratio', async (_name, file) => {
    const result = await readOk([file], SPLITS);
    expect(result.issues).toEqual([]);
    // 100 new shares are 20 of the 100 bought, so 80 are left as they were bought: 400 of today's shares at 10.00.
    expect(result.rows).toEqual(lots);
    expect(lotToday(result.rows[0], SPLITS)).toMatchObject({ quantity: 400, averageBuyPrice: 10 });
  });
});

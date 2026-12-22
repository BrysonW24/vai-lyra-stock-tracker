/** Every PDF here is built in the test. The labels are from public posts and guides - no real person's statement. */
import { describe, expect, it } from 'vitest';
import type { ParseResult } from '../parse';
import { readBrokerFiles } from '../read-file';
import { pdfFile, type Placed } from './pdf-file';

const file = (pages: Placed[][], name = 'statement.pdf') => {
  const data = pdfFile(pages);
  return { name, size: data.byteLength, arrayBuffer: async () => data } as unknown as File;
};
const read = (result: ParseResult) => {
  if (!result.ok) throw new Error(result.error);
  return result as Extract<ParseResult, { ok: true }>;
};
const problem = (result: ParseResult) => (result.ok ? 'it was read' : result.error);

/** Left edges of the columns. Numbers are pushed right, as a statement sets them. */
const EDGES = [40, 110, 160, 330, 380, 450, 520, 590];
const row = (y: number, ...cells: string[]): Placed[] =>
  cells.flatMap((text, i): Placed[] => (text ? [[EDGES[i] + (/^[\d,.]+$/.test(text) ? Math.max(0, 40 - text.length * 5.5) : 0), y, text]] : []));

describe('a table in a PDF', () => {
  const heading = [...row(540, 'Trade Date', 'Symbol', 'Name', 'Side', 'Units', 'Avg.', 'Fees', 'Currency'), ...row(528, '', '', '', '', '', 'Price')];
  const pages = [
    [...row(570, 'Investment activity'), ...heading,
      ...row(510, '2026-02-03', 'VAS', 'Vanguard Australian', 'Buy', '37', '100.39', '3.00', 'AUD'), ...row(499, '', '', 'Shares Index ETF'),
      ...row(480, '2026-02-04', 'AAPL', 'Apple', 'Buy', '10', '200.00', '3.30', 'USD'), ...row(30, 'Page 1 of 2')],
    [...heading, ...row(510, '2026-04-04', 'AAPL', 'Apple', 'Sell', '4', '220.00', '3.30', 'USD')],
  ];

  it('reads rows under their headings across pages, with a heading on two lines and a name on two lines', async () => {
    const result = read(await readBrokerFiles([file(pages)]));
    expect(result.rows).toEqual([
      { symbol: 'VAS.AX', quantity: 37, averageBuyPrice: 100.39, brokerageFee: 3, purchaseDate: '2026-02-03' },
      { symbol: 'AAPL', quantity: 6, averageBuyPrice: 200, brokerageFee: 1.98, purchaseDate: '2026-02-04' },
    ]);
    expect(result.issues).toEqual([]);
    expect(result.notes).toContain('A PDF can be misread, so check every row against it before saving.');
  });

  it('asks for the columns when the headings are not known', async () => {
    const own = [...row(540, 'Bought', 'Holding', '', '', 'Held', 'Paid'), ...row(520, '03/02/2026', 'BHP', '', '', '100', '45.10')];
    const result = await readBrokerFiles([file([own])]);
    expect(result).toMatchObject({ ok: false, unmatched: { names: ['Bought', 'Holding', 'Held', 'Paid'], sample: ['03/02/2026', 'BHP', '100', '45.10'] } });
  });

  it('refuses two different lists of shares in one PDF', async () => {
    const held = [...row(300, 'Symbol', '', '', '', 'Quantity', 'Price'), ...row(280, 'VAS', '', '', '', '37', '110.00')];
    expect(problem(await readBrokerFiles([file([[...pages[0], ...held]])]))).toMatch(/more than one list of shares/);
  });
});

describe('a CommSec contract note', () => {
  const note = (way: string, units: string, date: string, id: string): Placed[] => ([
    `WE HAVE ${way} THE FOLLOWING SECURITIES FOR YOU`, 'COMPANY: EXAMPLE MINING LIMITED', 'BHP', 'SECURITY: ORDINARY FULLY PAID',
    `DATE: ${date} UNITS AT PRICE`, `AS AT DATE: ${date} ${units} 45.100000`, `CONFIRMATION NO: ${id}`, 'ORDER NO: N00000001',
    'AVERAGE PRICE: 45.100000', `TOTAL UNITS: ${units}`, 'CONSIDERATION (AUD): $45,100.00', 'BROKERAGE & COSTS INCL GST: $54.12',
    way === 'BOUGHT' ? 'TOTAL COST: $45,154.12' : 'NET PROCEEDS: $45,045.88', 'TOTAL GST: $4.92', 'SETTLEMENT DATE: 28/02/2026',
  ].map((text, i): Placed => [40, 560 - i * 14, text]));

  it('reads one trade from each, several together', async () => {
    const result = read(await readBrokerFiles([
      file([note('BOUGHT', '1,000', '03/02/2026', '101')], 'buy.pdf'),
      file([note('SOLD', '400', '04/03/2026', '102')], 'sell.pdf'),
    ]));
    expect(result.broker).toBe('commsec');
    expect(result.rows).toEqual([{ symbol: 'BHP.AX', quantity: 600, averageBuyPrice: 45.1, brokerageFee: 32.472, purchaseDate: '2026-02-03' }]);
  });

  it('refuses a note it can only read part of', async () => {
    const part = note('BOUGHT', '1,000', '03/02/2026', '101').filter(([, , text]) => !text.startsWith('TOTAL UNITS'));
    expect(problem(await readBrokerFiles([file([part])]))).toMatch(/Part of this contract note/);
  });
});

describe('a PDF with nothing to read', () => {
  it('says why, and what to choose instead', async () => {
    expect(problem(await readBrokerFiles([file([[]])]))).toMatch(/picture of a page/);
    expect(problem(await readBrokerFiles([file([[[40, 500, 'Thank you for being a customer since 2019']]])]))).toMatch(/No share rows/);
    expect(problem(await readBrokerFiles([file([[[40, 500, 'Interactive Brokers Activity Statement']]])]))).toMatch(/Interactive Brokers PDF/);
    const text = new TextEncoder().encode('not a pdf').buffer;
    expect(problem(await readBrokerFiles([{ name: 'x.pdf', size: 9, arrayBuffer: async () => text } as unknown as File]))).toMatch(/not really a PDF/);
  });
});

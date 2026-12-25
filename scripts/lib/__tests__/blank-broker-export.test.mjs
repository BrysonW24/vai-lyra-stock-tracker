/**
 * The script a person runs on their own computer to make a copy of a real broker export that can be shared. Every file
 * here is made up (blank-broker-files.mjs). Each is blanked, and both copies are put through Lyra's own readers: the
 * blanked one must be read the same way, with the same shares, days and faults, and hold nothing private.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseBrokerFiles, splitCsv } from '@/lib/portfolio-import/parse';
import { readWorkbook } from '@/lib/portfolio-import/workbook';
import { day, xlsxFile } from '@/lib/portfolio-import/__tests__/xlsx-file';
import { BLANK, BlankError, blankCsv, blankFile, blankWorkbook, HELP } from '../../blank-broker-export.mjs';
import { FILES, PRIVATE } from './blank-broker-files.mjs';

const exact = (bytes) => new Uint8Array(bytes).buffer;

/** The file and its blanked copy, as the sheets the readers are given, and the words in the copy. */
async function both({ lines, sheets }) {
  if (lines) {
    const text = lines.join('\r\n');
    const { data } = blankCsv(text);
    return { was: [{ lines: splitCsv(text) }], now: [{ lines: splitCsv(data) }], text: data };
  }
  const file = xlsxFile(sheets);
  const { data } = blankWorkbook(new Uint8Array(file));
  const now = await readWorkbook(exact(data));
  return { was: await readWorkbook(file), now, text: JSON.stringify(now) };
}
const read = (sources, market) => parseBrokerFiles([{ name: 'export', sources }], { market });

/** What the readers made of a file, without the figures. Trade numbers and quantities are quoted in some notes. */
const madeOf = (result) => {
  if (!result.ok) return result;
  return {
    broker: result.broker,
    rows: result.rows.map(({ symbol, purchaseDate, brokerageFee }) => [symbol, purchaseDate, brokerageFee > 0]),
    issues: result.issues,
    notes: result.notes.map((note) => note.replace(/\d{8}|\d+ (?=[A-Z])/g, '#')),
    sales: result.sales.map(({ symbol, soldOn, pieces }) => [symbol, soldOn, pieces.length]),
    noPurchase: result.salesWithNoPurchase.map(({ symbol }) => symbol),
  };
};
const cellsOf = (text) => splitCsv(text);
const number = (text) => Number(text.replace(/[$,]/g, ''));

describe.each(Object.entries(FILES))('%s', (_, file) => {
  it('is read the same way once blanked', async () => {
    const { was, now } = await both(file);
    const before = read(was, file.market);
    expect(before.ok).toBe(true);
    expect(madeOf(read(now, file.market))).toEqual(madeOf(before));
  });

  it('keeps its lines, its columns and which cells are empty', async () => {
    const { was, now } = await both(file);
    const shape = (sources) => sources.map(({ lines }) => lines.map((cells) => cells.map((cell) => cell !== '')));
    expect(shape(now)).toEqual(shape(was));
  });

  it('holds none of the private details', async () => {
    const { text } = await both(file);
    for (const detail of PRIVATE) expect(text.toLowerCase()).not.toContain(detail.toLowerCase());
  });

  it('has a made-up figure for every quantity and price', async () => {
    const { was, now } = await both(file);
    const figures = (result) => [...result.rows.map(({ quantity, averageBuyPrice }) => [quantity, averageBuyPrice]), ...result.sales.map(({ shares, price }) => [shares, price])];
    const [before, after] = [was, now].map((sources) => figures(read(sources, file.market)));
    expect(after).toHaveLength(before.length);
    after.forEach(([, price], i) => expect(price).not.toBe(before[i][1]));
    // Lots left after a sale are worked out, so they are checked as a set and not one by one.
    expect(after.map(([quantity]) => quantity)).not.toEqual(before.map(([quantity]) => quantity));
  });
});

describe('the made-up figures add up', () => {
  it('a sale and a buy: shares at the price, with the brokerage taken off or added on', () => {
    const [, ...rows] = cellsOf(blankCsv(FILES['CommSec, Confirmations'].lines.join('\n')).data);
    for (const [, , , side, , units, price, fee, net] of rows) {
      const worth = number(units) * number(price);
      expect(number(net)).toBeCloseTo(side === 'B' ? worth + number(fee) : worth - number(fee), 1);
    }
  });

  it('a running balance follows from the money in and out', () => {
    const [, ...rows] = cellsOf(blankCsv(FILES['CommSec, account Transactions'].lines.join('\n')).data);
    for (let i = 0; i < rows.length - 1; i += 1) {
      const [, , , debit, credit, balance] = rows[i];
      expect(number(balance)).toBeCloseTo(number(rows[i + 1][5]) + number(credit || '0') - number(debit || '0'), 2);
    }
  });

  it('a reversal has the figures of the trade it undoes', () => {
    const rows = cellsOf(blankCsv(FILES['CommSec, account Transactions'].lines.join('\n')).data);
    expect(rows[2][2]).toBe(`REVERSAL ${rows[4][2]}`);
    expect(rows[2][3]).toBe(rows[4][4]);
  });

  it('a total line is the sum of the lines above it', () => {
    const rows = cellsOf(blankCsv(FILES['Superhero, Transaction Statement'].lines.join('\n')).data).slice(7);
    for (const column of [7, 8, 9]) {
      const [one, two, three, total] = rows.map((cells) => number(cells[column]));
      expect(total).toBeCloseTo(one + two + three, 2);
    }
  });

  it('an order is the sum of the parts it filled in', () => {
    const flex = cellsOf(blankCsv(FILES['Interactive Brokers, Flex Query'].lines.join('\n')).data);
    expect(number(flex[1][7])).toBe(number(flex[2][7]) + number(flex[3][7]));
    expect(number(flex[1][9])).toBeCloseTo(number(flex[2][9]) + number(flex[3][9]), 4);
    const moomoo = cellsOf(blankCsv(FILES['moomoo, order history'].lines.join('\n')).data);
    expect(number(moomoo[3][7].split('@')[0])).toBe(number(moomoo[3][18]) + number(moomoo[4][18]));
  });

  it('a holding is what the trades beside it leave', () => {
    const rows = cellsOf(blankCsv(FILES['Interactive Brokers, activity statement'].lines.join('\n')).data);
    expect(number(rows[9][6])).toBe(number(rows[12][7]) + number(rows[13][7]));
    expect(rows[14][7]).toBe(rows[9][6]);
  });

  it('are different each time, so they cannot be worked back from the real ones', () => {
    const text = FILES['nabtrade, Confirmations'].lines.join('\n');
    expect(blankCsv(text).data).not.toBe(blankCsv(text).data);
  });
});

describe('what it does not know is blanked', () => {
  const HEADER = 'Trade Date,Symbol,Side,Units,Price,Adviser,Tax File No';

  it('a column no reader uses, whatever is in it', () => {
    const { data, columns } = blankCsv(`${HEADER}\n2025-02-03,CBA,Buy,10,100,BUY,123 456 782`);
    expect(cellsOf(data)[1].slice(5)).toEqual([BLANK, BLANK]);
    expect(columns[0].columns.filter(({ what }) => what === 'blanked').map(({ name }) => name)).toEqual(['Adviser', 'Tax File No']);
  });

  it('words that are not a share, a side or a day in the columns for them', () => {
    const { data } = blankCsv(`${HEADER}\nask Quentin,8675309,told Quentin,10,100,,`);
    expect(cellsOf(data)[1].slice(0, 3)).toEqual([BLANK, BLANK, BLANK]);
  });

  it('a surname on a line of its own under the table, though it looks like a code', () => {
    const { data } = blankCsv(`Symbol,Trade Date,Side,Units,Price\nCBA,2025-02-03,Buy,10,100\nSMITH,,,,`);
    expect(data).not.toContain('SMITH');
  });

  it('a total that no sum explains', () => {
    const { data, unexplained } = blankCsv('Trade Date,Symbol,Side,Units,Price,Total\n2025-02-03,CBA,Buy,10,100,1234.56');
    expect(cellsOf(data)[1][5]).toBe(BLANK);
    expect(unexplained).toBe(1);
  });

  it('refuses a private detail that is also somewhere it would be kept', () => {
    expect(() => blankCsv(`Trade Date,Symbol,Side,Units,Price,Quentin Units\n2025-02-03,CBA,Buy,10,100,Quentin`)).toThrow(BlankError);
  });

  it('refuses a file with no table of shares', () => {
    expect(() => blankCsv('Name,Address\nQuentin,14 Nowhere Lane')).toThrow(/nothing was written/);
  });
});

describe('the rest of the file stays as it was', () => {
  it('a byte-order mark, line endings, quotes and commas in thousands', () => {
    const { data } = blankCsv('\uFEFFTrade Date,Symbol,Side,Units,Price,Value\r\n"2025-02-03",CBA,Buy,"1,000",100.00,"$100,000.00"\r\n');
    expect(data).toMatch(/^\uFEFFTrade Date,Symbol,Side,Units,Price,Value\r\n"2025-02-03",CBA,Buy,"\d{3}",\d+\.\d\d,"\$[\d,]+\.\d\d"\r\n$/);
  });

  it('a workbook keeps dates as dates, and drops the parts that name its author', async () => {
    const file = xlsxFile({ 'Quentin 2025': [['Trade Date', 'Symbol', 'Side', 'Units', 'Price'], [day(45691), 'CBA', 'Buy', 10, 100]] });
    const { data } = blankWorkbook(new Uint8Array(file));
    const [sheet] = await readWorkbook(exact(data));
    expect(sheet.name).toBe('Sheet 1');
    expect(sheet.lines[1].slice(0, 3)).toEqual(['2025-02-03', 'CBA', 'Buy']);
    expect(Buffer.from(data).toString('latin1')).not.toContain('docProps');
  });
});

describe('run on a file', () => {
  let folder;
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it('writes a new file under its own name, twice, and leaves the real one alone', () => {
    folder = mkdtempSync(join(tmpdir(), 'blank-broker-'));
    const real = join(folder, 'U8675309 Quentin.csv');
    const text = FILES['nabtrade, Confirmations'].lines.join('\n');
    writeFileSync(real, text);
    const said = [];
    blankFile(real, { say: (line) => said.push(line) });
    const first = readFileSync(join(folder, 'blanked-export.csv'), 'utf8');
    blankFile(real, { say: () => {} });
    expect(readdirSync(folder).sort()).toEqual(['U8675309 Quentin.csv', 'blanked-export-2.csv', 'blanked-export.csv']);
    expect(readFileSync(join(folder, 'blanked-export.csv'), 'utf8')).toBe(first);
    expect(readFileSync(real, 'utf8')).toBe(text);
    expect(said.join('\n')).toMatch(/Blanked\s+Confirmation No\./);
    expect(said.at(-1)).toMatch(/check every column before you give it to anyone/i);
  });

  it('refuses a PDF, and says why', () => {
    folder = mkdtempSync(join(tmpdir(), 'blank-broker-'));
    expect(() => blankFile(join(folder, 'note.pdf'))).toThrow(/PDF has your name and address/);
  });

  it('its help says to check the file before giving it to anyone', () => {
    expect(HELP).toMatch(/CHECK IT YOURSELF BEFORE YOU GIVE IT TO ANYONE/);
  });
});

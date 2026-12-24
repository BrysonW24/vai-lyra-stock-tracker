/** Every workbook here is built in the test from column names in public parsers - no real person's export. */
import { describe, expect, it } from 'vitest';
import { parseBrokerFiles, type ParseResult, type Source } from '../parse';
import { readBrokerFiles } from '../read-file';
import { readWorkbook } from '../workbook';
import { day, xlsxFile } from './xlsx-file';

const read = (result: ParseResult) => {
  if (!result.ok) throw new Error(result.error);
  return result as Extract<ParseResult, { ok: true }>;
};
const parseBrokerWorkbook = (sources: Source[]) => parseBrokerFiles([{ name: 'activity.xlsx', sources }]);
/** A header row. Written as a list so fixture-shapes.test.ts finds it. */
const header = ([line]: string[]) => line.split(',');

const AUS = header(['Trade Date,Settlement Date,Symbol,Name,Side,Trade Identifier,Units,Avg. Price,Value,Fees,GST,Total Value,Currency']);
const WALL_ST = [...AUS, 'AUD/USD rate'];
const SUMMARY = [['Report Type: Investment Activity'], ['Name: A Reader']];

describe('readWorkbook', () => {
  const sheets = { 'A & B': [['Code', 'Note'], [], ['CBA', 'x < y', 1.5, day(46056)]], Empty: [] };
  const lines = [['Code', 'Note'], [], ['CBA', 'x < y', '1.5', '2026-02-03']];

  it.each([{}, { inline: true }, { prefix: 'x' }, { stored: true }])('reads names, text, numbers and dates (%o)', async (options) => {
    expect(await readWorkbook(xlsxFile(sheets, options))).toEqual([{ name: 'A & B', lines }, { name: 'Empty', lines: [] }]);
  });

  it('keeps a cell in its own column when the ones before it are left out', async () => {
    const [sheet] = await readWorkbook(xlsxFile({ One: [['', '', 'third']] }));
    expect(sheet.lines).toEqual([['', '', 'third']]);
  });

  it('says a file that is not a workbook is damaged or locked', async () => {
    await expect(readWorkbook(new TextEncoder().encode('not a zip').buffer)).rejects.toThrow(/damaged or locked/);
    const whole = xlsxFile(sheets);
    await expect(readWorkbook(whole.slice(0, whole.byteLength - 60))).rejects.toThrow(/damaged or locked/);
  });

  it('stops at a small file that unzips to a huge one', async () => {
    await expect(readWorkbook(xlsxFile({ Big: [['0'.repeat(21_000_000)]] }))).rejects.toThrow(/too large/);
  });
});

describe('Stake Investment activity', () => {
  const workbook = {
    Summary: SUMMARY,
    'Aus Equities': [
      AUS,
      ['2026-02-03', '2026-02-05', 'VAS', 'Vanguard', 'Buy', '11', 37, 100.39, 3714.43, 2.73, 0.27, 3717.43, 'AUD'],
      [day(46085), day(46087), 'BHP - BHP Group Limited', '', 'Buy', '12', 10, 45, 450, 2.73, 0.27, 453, 'AUD'],
    ],
    'Wall St Equities': [
      WALL_ST,
      ['2026-02-04', '2026-02-05', 'AAPL', 'Apple', 'Buy', '13', 10, 200, 2000, 3, 0.3, 2003.3, 'USD', 0.65],
      ['2026-04-04', '2026-04-07', 'AAPL', 'Apple', 'Sell', '14', 4, 220, -880, 3, 0.3, 876.7, 'USD', 0.66],
    ],
    Disclaimers: [['Notes'], ['Figures are for information only.']],
  };

  it('says the cost is without brokerage where a sheet has lost its fees, and whether that is one sheet or all', async () => {
    const lose = (rows: Parameters<typeof xlsxFile>[0][string]) => rows.map((row, i) => (i ? row : row.map((name) => (name === 'Fees' ? 'Unknown' : name))));
    const one = { ...workbook, 'Aus Equities': lose(workbook['Aus Equities']) };
    const both = { ...one, 'Wall St Equities': lose(workbook['Wall St Equities']) };
    const about = async (sheets: Parameters<typeof xlsxFile>[0]) =>
      read(parseBrokerWorkbook(await readWorkbook(xlsxFile(sheets)))).notes.filter((note) => note.includes('brokerage'));
    expect(await about(workbook)).toEqual([]);
    expect(await about(one)).toEqual(['One sheet of this file does not list brokerage, so it is not in the cost.']);
    expect(await about(both)).toEqual(['This file does not list brokerage, so it is not in the cost.']);
  });

  it('reads the ASX and US sheets together, with GST in the fee and either way of writing the share', async () => {
    const result = read(parseBrokerWorkbook(await readWorkbook(xlsxFile(workbook))));
    expect(result.broker).toBe('stake');
    expect(result.issues).toEqual([]);
    expect(result.rows).toEqual([
      { symbol: 'VAS.AX', quantity: 37, averageBuyPrice: 100.39, brokerageFee: 3, purchaseDate: '2026-02-03' },
      { symbol: 'AAPL', quantity: 6, averageBuyPrice: 200, brokerageFee: 1.98, purchaseDate: '2026-02-04' },
      { symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 45, brokerageFee: 3, purchaseDate: '2026-03-04' },
    ]);
  });

  it('names the sheet of a line that is left out', async () => {
    const sold = [WALL_ST, ['2026-02-04', '', 'MSFT', '', 'Sell', '15', 1, 400, -400, 3, 0.3, 396.7, 'USD', 0.65]];
    const result = read(parseBrokerWorkbook(await readWorkbook(xlsxFile({ ...workbook, 'Wall St Equities': sold }))));
    expect(result.issues).toMatchObject([{ sheet: 'Wall St Equities', line: 2, symbol: 'MSFT' }]);
  });

  it('reads one sheet when the other has no trades, and says so when neither has', async () => {
    const ausOnly = read(parseBrokerWorkbook(await readWorkbook(xlsxFile({ ...workbook, 'Wall St Equities': [WALL_ST] }))));
    expect(ausOnly.rows.map((row) => row.symbol)).toEqual(['VAS.AX', 'BHP.AX']);
    const neither = parseBrokerWorkbook(await readWorkbook(xlsxFile({ Summary: SUMMARY, 'Aus Equities': [AUS], 'Wall St Equities': [WALL_ST] })));
    expect(neither).toEqual({ ok: false, error: 'This file has the right columns but no trades in it.' });
  });

  it('reads Australian columns that end in (AUD), beside a US sheet and with no Currency column', async () => {
    const sheet = [
      header(['Trade Date,Symbol,Side,Trade Identifier,Units,Avg. Price (AUD),Fees (AUD),GST (AUD)']),
      ['2026-02-03', 'VAS', 'Buy', '11', 37, 100.39, 2.73, 0.27],
    ];
    const result = read(parseBrokerWorkbook(await readWorkbook(xlsxFile({ ...workbook, 'Aus Equities': sheet }))));
    expect(result.rows.map(({ symbol, quantity, brokerageFee }) => [symbol, quantity, brokerageFee])).toEqual([['VAS.AX', 37, 3], ['AAPL', 6, 1.98]]);
    expect(result.unplaced ?? []).toEqual([]);
  });

  const renamed = (rows: unknown[][], from: string, to: string) => [rows[0].map((name) => (name === from ? to : name)), ...rows.slice(1)] as typeof workbook['Aus Equities'];

  it.each(['Avg. Price', 'Units', 'Symbol', 'Trade Identifier and Symbol'])('loads nothing when one sheet of trades has lost its %s column, and names the sheet', async (lost) => {
    const aus = lost.split(' and ').reduce((rows, name, i) => renamed(rows, name, `Unknown ${i}`), workbook['Aus Equities']);
    const result = parseBrokerWorkbook(await readWorkbook(xlsxFile({ ...workbook, 'Aus Equities': aus })));
    expect(result.ok ? '' : result.error).toBe('Lyra cannot read the Aus Equities sheet, so nothing from this file is loaded until you save each sheet as a CSV and choose those instead.');
  });

  it('does not ask for the columns of one sheet when neither sheet of trades can be read', async () => {
    const result = parseBrokerWorkbook(await readWorkbook(xlsxFile({
      ...workbook,
      'Aus Equities': renamed(workbook['Aus Equities'], 'Avg. Price', 'Unknown'),
      'Wall St Equities': renamed(workbook['Wall St Equities'], 'Avg. Price', 'Unknown'),
    })));
    expect(result).toEqual({ ok: false, file: 'activity.xlsx', error: 'Lyra cannot read the Aus Equities or Wall St Equities sheet, so nothing from this file is loaded until you save each sheet as a CSV and choose those instead.' });
  });

  it('names the sheets left unread when a person names the columns of one', async () => {
    const rows = (code: string) => [['Opened', 'Company', 'Held', 'Paid'], ['2026-02-03', code, 10, 100]];
    const sources = await readWorkbook(xlsxFile({ Mine: rows('CBA'), 'My partner': rows('BHP'), Notes: [['Nothing here']] }));
    const match = { file: 'activity.xlsx', sheet: 0, line: 0, named: true, picks: { date: 0, symbol: 1, quantity: 2, price: 3 } };
    const result = read(parseBrokerFiles([{ name: 'activity.xlsx', sources }], { market: 'ASX', matches: [match] }));
    expect(result.rows.map(({ symbol }) => symbol)).toEqual(['CBA.AX']);
    expect(result.notes).toContain('Only the Mine sheet is read, and not My partner.');
  });

  it('counts trades alone when a sheet of what is held sits beside them', async () => {
    const held = [['Symbol', 'Units', 'Price', 'Currency'], ['VAS', 37, 101, 'AUD']];
    const result = read(parseBrokerWorkbook(await readWorkbook(xlsxFile({ Holdings: held, 'Aus Equities': workbook['Aus Equities'] }))));
    expect(result.rows.find((row) => row.symbol === 'VAS.AX')?.quantity).toBe(37);
  });

  it('points from the income report to the activity report', async () => {
    const income = { 'Aus Dividends': [header(['Payment Date,Symbol,Units,Dividend/Share,Total Amount']), ['2026-02-03', 'VAS', 37, 0.9, 33.3]] };
    const result = parseBrokerWorkbook(await readWorkbook(xlsxFile(income)));
    expect(result.ok ? '' : result.error).toMatch(/Investment activity/);
  });
});

describe('readBrokerFiles', () => {
  const file = (name: string, data: string | ArrayBuffer) =>
    ({
      name,
      text: async () => String(data),
      arrayBuffer: async () => data,
    }) as unknown as File;

  it('reads a workbook and a CSV by the file name', async () => {
    const excel = await readBrokerFiles([file('Activity.XLSX', xlsxFile({ One: [['Symbol', 'Quantity', 'Price'], ['NVDA', 2, 55]] }))]);
    const csv = await readBrokerFiles([file('lots.csv', 'Symbol,Quantity,Price\nNVDA,2,55')]);
    expect(read(excel).rows).toEqual(read(csv).rows);
  });

  it('gives a reason for a damaged workbook and for a kind of file it does not read', async () => {
    expect(await readBrokerFiles([file('trades.xlsx', new ArrayBuffer(4))])).toMatchObject({ ok: false, file: 'trades.xlsx' });
    const old = await readBrokerFiles([file('trades.xls', '')]);
    expect(old.ok ? '' : old.error).toMatch(/CSV, Excel/);
  });
});

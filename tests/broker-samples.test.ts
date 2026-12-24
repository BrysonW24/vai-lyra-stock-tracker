/**
 * Made-up broker files, read from disk the way a reader's own file is, and followed all the way through:
 * file -> the rows to check -> the device book -> priced holdings -> the return beside an index fund.
 *
 * Every file under tests/fixtures/broker-samples is invented. No real person's export is in this repo, so each
 * sample says in samples.json where its layout came from and that it is not checked against a real file. This
 * run can tell that Lyra stopped loading a layout it loaded yesterday. It cannot tell that a broker changed its file.
 *
 * It runs with the unit tests on every pull request and again each night (.github/workflows/broker-samples.yml),
 * which pages the operator on a red. Expected figures are worked by hand beside each check, never copied from a run.
 */
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { holdingSplit } from '@/lib/holding-splits';
import { buildLocalPortfolioHoldings, type LocalQuotes } from '@/lib/local-dashboard';
import { compareWithIndex, type IndexSeries } from '@/lib/portfolio-frame';
import { mergeImported, parseBrokerFiles, type ImportRow, type ParseResult, type ReadChoices } from '@/lib/portfolio-import/parse';
import { openBrokerFiles } from '@/lib/portfolio-import/read-file';
import { pdfFile, type Placed } from '@/lib/portfolio-import/__tests__/pdf-file';
import { xlsxFile } from '@/lib/portfolio-import/__tests__/xlsx-file';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';

const DIR = join(__dirname, 'fixtures', 'broker-samples');
const text = (path: string) => readFileSync(join(DIR, path), 'utf8');
const json = <T>(path: string) => JSON.parse(text(path)) as T;

interface Sample {
  broker: 'commsec' | 'stake' | 'ibkr';
  kind: string;
  /** Where the layout came from. */
  source: string;
  /** No sample here has been set beside a real export. */
  verified: false;
}
interface Market {
  /** The day the prices below are for. Made up, as every figure in the file is. */
  today: string;
  prices: Record<string, number>;
  actions: ActionsBySymbol;
  funds: Record<'USD' | 'AUD', IndexSeries>;
}
const SAMPLES = json<Record<string, Sample>>('samples.json');
const MARKET = json<Market>('market.json');

/** The sample as the file a reader would choose. A .pdf.txt is the lines of a PDF (a tab is a gap on the page), and a .xlsx.json the sheets of a workbook. */
function sample(path: string): File {
  expect(SAMPLES[path], `declare ${path} in tests/fixtures/broker-samples/samples.json`).toBeDefined();
  if (path.endsWith('.pdf.txt')) {
    const pages = text(path).split('\f').map((page) => page.split('\n').filter(Boolean).flatMap((line, i) => line.split('\t').map((piece, n): Placed => [40 + n * 330, 560 - i * 14, piece])));
    return new File([pdfFile(pages)], basename(path, '.txt'));
  }
  if (path.endsWith('.xlsx.json')) return new File([xlsxFile(json(path))], basename(path, '.json'));
  return new File([readFileSync(join(DIR, path))], basename(path));
}

type Read = Extract<ParseResult, { ok: true }>;
async function parse(paths: string[], choices: ReadChoices = {}): Promise<ParseResult> {
  const opened = await openBrokerFiles(paths.map(sample));
  return Array.isArray(opened) ? parseBrokerFiles(opened, { splits: MARKET.actions, ...choices }) : { ok: false, ...opened };
}
async function load(paths: string[], choices?: ReadChoices): Promise<Read> {
  const result = await parse(paths, choices);
  if (!result.ok) throw new Error(`${paths.join(' + ')} did not load: ${result.error}`);
  return result;
}
const refused = async (...paths: string[]) => {
  const result = await parse(paths);
  if (result.ok) throw new Error(`${paths.join(' + ')} loaded, and was expected to be refused`);
  return result;
};
const bySymbol = (rows: ImportRow[]) => Object.fromEntries(rows.map((row) => [row.symbol, row]));

/** The rows saved to the device book, priced, and set beside the index fund of each currency. */
function followThrough(rows: ImportRow[]) {
  const book = mergeImported([], rows, [], MARKET.actions).holdings;
  const quotes: LocalQuotes = Object.fromEntries(book.map((held) => {
    const actions = MARKET.actions[held.symbol];
    const price = MARKET.prices[held.symbol];
    const split = actions ? holdingSplit({ purchaseDate: held.purchaseDate, averagePrice: held.averageBuyPrice }, actions, MARKET.today, price) ?? undefined : undefined;
    return [held.symbol, { price, currency: actions?.currency ?? null, split, splitsRead: 'ok' as const }];
  }));
  const holdings = buildLocalPortfolioHoldings(book, [], quotes);
  const returns = Object.fromEntries(compareWithIndex(holdings, {}, MARKET.funds, MARKET.actions).map((row) => [row.currency, row]));
  return { holdings: Object.fromEntries(holdings.map((held) => [held.symbol, held])), returns };
}

describe('every sample', () => {
  it('is declared as made up, with where its layout came from', () => {
    for (const [path, { source, verified }] of Object.entries(SAMPLES)) {
      expect(text(path).length, path).toBeGreaterThan(0);
      expect(source.length, path).toBeGreaterThan(20);
      expect(verified, path).toBe(false);
    }
  });
});

describe('CommSec', () => {
  it('Confirmations CSV: holdings, sold shares, a split and the return', async () => {
    const result = await load(['commsec/confirmations.csv']);
    expect(result.broker).toBe('commsec');
    // BHP: 100 then 50 bought, 120 sold off the oldest first, so 30 of the second buy stay with 30/50 of its $10 fee.
    // LYR: 40 bought before a 5-for-1 split, 50 new shares sold after it is 10 old ones, with 150/200 of its $10 fee left.
    expect(bySymbol(result.rows)).toEqual({
      'BHP.AX': { symbol: 'BHP.AX', quantity: 30, averageBuyPrice: 40, brokerageFee: 6, purchaseDate: '2025-08-05' },
      'CBA.AX': { symbol: 'CBA.AX', quantity: 10, averageBuyPrice: 120, brokerageFee: 10, purchaseDate: '2025-04-14' },
      'LYR.AX': { symbol: 'LYR.AX', quantity: 30, averageBuyPrice: 50, brokerageFee: 7.5, purchaseDate: '2025-01-15' },
    });
    // WES was bought and sold in full: traded, and not a holding.
    expect([...result.traded].sort()).toEqual(['BHP.AX', 'CBA.AX', 'LYR.AX', 'WES.AX']);
    expect(result.issues).toEqual([{ line: 9, symbol: 'A2M', reason: 'This A2M trade is not marked Confirmed, so it is not counted.' }]);

    const { holdings, returns } = followThrough(result.rows);
    // The split lot is counted in today's shares: 30 x 5 at $50 / 5.
    expect(holdings['LYR.AX']).toMatchObject({ quantity: 150, averagePrice: 10, marketValue: 1800 });
    expect(holdings['BHP.AX']).toMatchObject({ quantity: 30, marketValue: 1320 });
    expect(holdings['CBA.AX']).toMatchObject({ quantity: 10, marketValue: 1500 });
    // Cost with fees: 1206 + 1210 + 1507.50 = 3923.50. Worth 4620. Dividends since each buy: BHP 30 x 0.50, CBA 10 x 2.00.
    const cost = 3923.5;
    expect(returns.AUD).toMatchObject({ withDividends: true, dividends: 35, since: '2025-01-15', counted: 3, skipped: 0, index: 'ASX 200 fund (STW)' });
    expect(returns.AUD.yoursPct).toBeCloseTo(((4620 + 35) / cost - 1) * 100, 6);
    // The same money in the fund from each buy's day: closes 60, 62.5 and 64 then, 72 now.
    expect(returns.AUD.indexPct).toBeCloseTo(((1507.5 * 72 / 60 + 1210 * 72 / 62.5 + 1206 * 72 / 64) / cost - 1) * 100, 6);
    expect(returns.AUD.yoursPct).toBeCloseTo(18.644068, 4);
    expect(returns.AUD.indexPct).toBeCloseTo(16.214349, 4);
  });

  it('a buy contract note as a PDF, read on the device', async () => {
    const result = await load(['commsec/contract-note-buy.pdf.txt']);
    expect(result.broker).toBe('commsec');
    expect(result.rows).toEqual([{ symbol: 'CBA.AX', quantity: 1000, averageBuyPrice: 120, brokerageFee: 144, purchaseDate: '2025-04-14' }]);
    expect(result.issues).toEqual([]);
    expect(result.notes).toContain('A PDF can be misread, so check every row against it before saving.');

    const { returns } = followThrough(result.rows);
    // 1,000 x 150 and 1,000 x 2.00 in dividends against 120,144 paid; the fund went from 62.5 to 72.
    expect(returns.AUD).toMatchObject({ withDividends: true, dividends: 2000, since: '2025-04-14', counted: 1 });
    expect(returns.AUD.yoursPct).toBeCloseTo(((150000 + 2000) / 120144 - 1) * 100, 6);
    expect(returns.AUD.indexPct).toBeCloseTo(15.2, 6);
  });

  it('a sale contract note with the code set apart, chosen with the buy note: the sale comes off the buy', async () => {
    const result = await load(['commsec/contract-note-buy.pdf.txt', 'commsec/contract-note-sell-code-apart.pdf.txt']);
    // 1,000 bought, 400 sold: 600 stay with 600/1,000 of the $144 brokerage.
    expect(result.rows).toEqual([{ symbol: 'CBA.AX', quantity: 600, averageBuyPrice: 120, brokerageFee: 86.4, purchaseDate: '2025-04-14' }]);
    expect(result.issues).toEqual([]);
  });

  it('a sale contract note whose security line is one run of text, chosen with the buy note', async () => {
    const result = await load(['commsec/contract-note-buy.pdf.txt', 'commsec/contract-note-sell.pdf.txt']);
    expect(result.rows).toEqual([{ symbol: 'CBA.AX', quantity: 600, averageBuyPrice: 120, brokerageFee: 86.4, purchaseDate: '2025-04-14' }]);
    expect(result.issues).toEqual([]);
  });

  it('the end of year Transaction Summary: a sale after a split, written as a negative', async () => {
    const result = await load(['commsec/eofy-summary.csv']);
    expect(result.broker).toBe('commsec');
    // LYR as in the Confirmations check above: 40 old shares, 50 new ones sold is 10 of them, 150/200 of the $10 fee left.
    expect(bySymbol(result.rows)).toEqual({
      'LYR.AX': { symbol: 'LYR.AX', quantity: 30, averageBuyPrice: 50, brokerageFee: 7.5, purchaseDate: '2025-01-15' },
      'BHP.AX': { symbol: 'BHP.AX', quantity: 50, averageBuyPrice: 40, brokerageFee: 10, purchaseDate: '2025-08-05' },
    });
    expect(result.issues).toEqual([]);
  });

  it('a list of what is held: read without asking for its columns, its total line not taken for a share', async () => {
    const result = await load(['commsec/holdings.csv']);
    expect(result.broker).toBe('commsec');
    // The file has no purchase dates and no brokerage of its own.
    expect(result.rows).toEqual([
      { symbol: 'BHP.AX', quantity: 30, averageBuyPrice: 40, brokerageFee: 0 },
      { symbol: 'CBA.AX', quantity: 10, averageBuyPrice: 120, brokerageFee: 0 },
    ]);
    expect(result.issues).toEqual([]);
  });

  it('the account Transactions file: the trades written in Details, with the brokerage that is inside each amount', async () => {
    const result = await load(['commsec/transactions.csv']);
    expect(result.broker).toBe('commsec');
    // The buy took 120,144.00 for 1,000 at 120, so brokerage 144; 400 sold leaves 600 with 600/1,000 of it.
    // The dividend and the transfer are other lines of the ledger, and are not trades.
    // The ledger's own day is kept. This sample dates the buy at settlement, two days after the note above does.
    expect(result.rows).toEqual([{ symbol: 'CBA.AX', quantity: 600, averageBuyPrice: 120, brokerageFee: 86.4, purchaseDate: '2025-04-16' }]);
    expect([...result.traded]).toEqual(['CBA.AX']);
    expect(result.issues).toEqual([]);

    const { returns } = followThrough(result.rows);
    // 600 x 150 and 600 x 2.00 in dividends against 72,086.40 paid.
    expect(returns.AUD).toMatchObject({ withDividends: true, dividends: 1200, since: '2025-04-16', counted: 1 });
    expect(returns.AUD.yoursPct).toBeCloseTo(((90000 + 1200) / 72086.4 - 1) * 100, 6);
  });

  it('the Transactions file chosen with the buy note: the buy is in both and is counted once', async () => {
    const result = await load(['commsec/contract-note-buy.pdf.txt', 'commsec/transactions.csv']);
    // C91000001 in the ledger and 91000001 on the note are one trade, though the two date it two days apart.
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ symbol: 'CBA.AX', quantity: 600, averageBuyPrice: 120, brokerageFee: 86.4 });
  });

  it('a Transactions file with a split, a dividend plan and a reversed sale: nothing it leaves out passes unsaid', async () => {
    const result = await load(['commsec/transactions-corrections.csv']);
    expect(bySymbol(result.rows)).toEqual({
      // 50 new LYR sold after the split is 10 of the 40 bought, so 30/40 of the $10 fee is left.
      'LYR.AX': { symbol: 'LYR.AX', quantity: 30, averageBuyPrice: 50, brokerageFee: 7.5, purchaseDate: '2025-01-15' },
      'BHP.AX': { symbol: 'BHP.AX', quantity: 100, averageBuyPrice: 45.1, brokerageFee: 19.95, purchaseDate: '2025-02-03' },
    });
    expect(result.issues).toEqual([{ line: 2, symbol: 'WES.AX', reason: 'A trade in it was reversed or corrected. WES.AX is left out so it is not half counted.' }]);
    expect(result.notes).toContain('Not counted, as they are not a buy or a sell: BHP (DRP).');
  });
});

describe('Stake', () => {
  it('Investment activity workbook: both sheets, a sale after a split, a share sold in full and the return', async () => {
    const result = await load(['stake/investment-activity.xlsx.json']);
    expect(result.broker).toBe('stake');
    // NVDA: 10 bought before the 10-for-1 split, 20 new shares sold after it is 2 old ones, with 80/100 of the $3 fee left.
    // VAS: Stake lists the GST on its fee apart, so the fee is 2.73 + 0.27.
    expect(bySymbol(result.rows)).toEqual({
      'VAS.AX': { symbol: 'VAS.AX', quantity: 37, averageBuyPrice: 100.39, brokerageFee: 3, purchaseDate: '2024-02-05' },
      NVDA: { symbol: 'NVDA', quantity: 8, averageBuyPrice: 540, brokerageFee: 2.4, purchaseDate: '2024-01-10' },
      MSFT: { symbol: 'MSFT', quantity: 4, averageBuyPrice: 400, brokerageFee: 3, purchaseDate: '2024-05-06' },
    });
    expect([...result.traded].sort()).toEqual(['AAPL', 'MSFT', 'NVDA', 'VAS.AX']);
    expect(result.issues).toEqual([]);

    const { holdings, returns } = followThrough(result.rows);
    expect(holdings.NVDA).toMatchObject({ quantity: 80, averagePrice: 54, marketValue: 10400 });
    // US dollars: cost 4322.40 + 1603, worth 10400 + 1800, dividends 80 x (0.004 + 0.01) + 4 x 0.75.
    const usd = 4322.4 + 1603;
    expect(returns.USD).toMatchObject({ withDividends: true, since: '2024-01-10', counted: 2, skipped: 0, index: 'S&P 500 fund (SPY)' });
    expect(returns.USD.dividends).toBeCloseTo(4.12, 6);
    expect(returns.USD.yoursPct).toBeCloseTo(((12200 + 4.12) / usd - 1) * 100, 6);
    expect(returns.USD.indexPct).toBeCloseTo(((4322.4 * 150 / 100 + 1603 * 150 / 110) / usd - 1) * 100, 6);
    // Australian dollars apart, never added to the US ones: 37 x 105 against 3717.43 paid, and 37 x 1.20 in dividends.
    expect(returns.AUD).toMatchObject({ counted: 1, skipped: 0 });
    expect(returns.AUD.dividends).toBeCloseTo(44.4, 6);
    expect(returns.AUD.yoursPct).toBeCloseTo(((3885 + 44.4) / 3717.43 - 1) * 100, 6);
    expect(returns.AUD.indexPct).toBeCloseTo((72 / 55 - 1) * 100, 6);
  });

  it('the other spellings a Stake workbook may use: day-first dates, VAS.ASX, BUY and SELL', async () => {
    const result = await load(['stake/investment-activity-variant.xlsx.json']);
    // 37 bought, 7 sold: 30 stay with 30/37 of the $3 fee.
    expect(result.rows).toEqual([{ symbol: 'VAS.AX', quantity: 30, averageBuyPrice: 100.39, brokerageFee: 2.432432, purchaseDate: '2024-02-05' }]);
    expect(result.issues).toEqual([]);
  });
});

describe('Interactive Brokers', () => {
  it('Activity Statement CSV: what is held, dated from its trades across a split, and the return', async () => {
    const result = await load(['ibkr/activity-statement.csv']);
    expect(result.broker).toBe('ibkr');
    // The statement holds 80 NVDA after the split; its trades (10 bought, 20 new shares sold) come to 8 old shares, which is 80.
    // CBA has no trade in the statement, so it keeps the statement's cost and has no date.
    expect(bySymbol(result.rows)).toEqual({
      NVDA: { symbol: 'NVDA', quantity: 8, averageBuyPrice: 540, brokerageFee: 0.8, purchaseDate: '2024-01-10' },
      MSFT: { symbol: 'MSFT', quantity: 4, averageBuyPrice: 400, brokerageFee: 1, purchaseDate: '2024-05-06' },
      'CBA.AX': { symbol: 'CBA.AX', quantity: 7, averageBuyPrice: 120, brokerageFee: 0 },
    });
    expect(result.issues).toEqual([]);
    expect(result.notes).toContain('There is no purchase date for CBA.AX, as the trades and the holding show different quantities.');

    const { holdings, returns } = followThrough(result.rows);
    expect(holdings.NVDA).toMatchObject({ quantity: 80, averagePrice: 54, marketValue: 10400 });
    const usd = 4320.8 + 1601;
    expect(returns.USD).toMatchObject({ withDividends: true, counted: 2, skipped: 0 });
    expect(returns.USD.yoursPct).toBeCloseTo(((12200 + 4.12) / usd - 1) * 100, 6);
    expect(returns.USD.indexPct).toBeCloseTo(((4320.8 * 150 / 100 + 1601 * 150 / 110) / usd - 1) * 100, 6);
    // A holding with no purchase date has no day to start the fund from, so it is left out and no Australian row is drawn.
    expect(returns.AUD).toBeUndefined();
  });

  it('Flex Query executions: quoted cells, compact dates, a sale after a split, an option left out', async () => {
    const result = await load(['ibkr/flex-trades.csv']);
    expect(result.broker).toBe('ibkr');
    expect(bySymbol(result.rows)).toEqual({
      NVDA: { symbol: 'NVDA', quantity: 8, averageBuyPrice: 540, brokerageFee: 0.8, purchaseDate: '2024-01-10' },
      MSFT: { symbol: 'MSFT', quantity: 4, averageBuyPrice: 400, brokerageFee: 1, purchaseDate: '2024-05-06' },
      'CBA.AX': { symbol: 'CBA.AX', quantity: 7, averageBuyPrice: 120, brokerageFee: 6, purchaseDate: '2024-10-03' },
    });
    expect([...result.traded].sort()).toEqual(['AAPL', 'CBA.AX', 'MSFT', 'NVDA']);
    expect(result.issues).toEqual([{ line: 8, symbol: 'NVDA250117C00150000', reason: 'Lyra imports shares only, not options, futures or currency.' }]);
  });
});

/**
 * Layouts that do not load today. Each is refused in words, never half read, and that is what is held here.
 * When the import learns one of these, move its sample up beside its broker with the figures it should give.
 */
describe('not loaded yet', () => {
  it('a Stake sheet whose columns end in (AUD): its trades are not read', async () => {
    // The Australian sheet holds a buy and a sale, yet the answer today is that the file has no trades.
    expect((await refused('stake/investment-activity-aud-columns.xlsx.json')).error).toBe('This file has the right columns but no trades in it.');
  });
});

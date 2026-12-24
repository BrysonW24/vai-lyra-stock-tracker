import type { Page } from '@playwright/test';
import { pdfFile } from '../../src/lib/portfolio-import/__tests__/pdf-file';
import { xlsxFile } from '../../src/lib/portfolio-import/__tests__/xlsx-file';
import { CONTROL_FLOOR_PX, measureMobile, TAP_FLOOR_PX } from '../../lyra-ux/mobile-measure.mjs';
import { asReturningVisitor, expect, expectNoCrash, readLocal, stubTickerLookup, test } from './support';

/**
 * Import from a broker, in a real browser: choose a file, check the rows, save, see the holding.
 * Every file is made up here from column names in public parsers - no real person's export.
 * Each step leaves a picture in import-shots, which CI keeps whether or not the run passes.
 */
type Holding = { symbol: string; quantity: number; averageBuyPrice: number; purchaseDate?: string };
const KEY = 'lyra.portfolio.holdings';
const csv = (name: string, ...lines: string[]) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(lines.join('\n')) });

const COMMSEC = 'Confirmation Number,Order Number,Trade Date,Buy/ Sell,Security,Units,Average Price ($),Brokerage (inc GST.),Net Proceeds ($),Settlement Date,Confirmation Status';
const LEDGER = 'Date,Reference,Details,Debit($),Credit($),Balance($)';
const POSITIONS = 'Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis,Close Price,Value,Unrealized P/L,Code';
const TRADES = 'Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,C. Price,Proceeds,Comm/Fee,Basis,Realized P/L,MTM P/L,Code';
const STAKE = 'Trade Date,Settlement Date,Symbol,Name,Side,Trade Identifier,Units,Avg. Price,Value,Fees,GST,Total Value,Currency'.split(',');

const stake = {
  name: 'stake-2026.xlsx',
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  buffer: Buffer.from(xlsxFile({
    'Aus Equities': [STAKE, ['2026-02-03', '2026-02-05', 'VAS', 'Vanguard', 'Buy', '11', 37, 100.39, 3714.43, 2.73, 0.27, 3717.43, 'AUD']],
    'Wall St Equities': [STAKE, ['2026-02-04', '2026-02-05', 'AAPL', 'Apple', 'Buy', '13', 10, 200, 2000, 3, 0.3, 2003.3, 'USD']],
  })),
};
const ibkr = csv('ibkr-2025.csv',
  'Statement,Header,Field Name,Field Value',
  'Statement,Data,Period,"January 1, 2025 - December 31, 2025"',
  POSITIONS,
  'Open Positions,Data,Summary,Stocks,USD,AAPL,10,1,200.6,2006,0,0,0,',
  'Open Positions,Data,Summary,Stocks,AUD,CBA,7,1,120,840,0,0,0,',
  TRADES,
  'Trades,Data,Order,Stocks,USD,AAPL,"2025-02-03, 10:30:00",10,200,0,0,-6,0,0,0,O',
);

const card = (page: Page) => page.locator('[data-card="import"]');
const shot = (page: Page, name: string) => page.screenshot({ path: `import-shots/${name}.png`, fullPage: true });
const choose = (page: Page, ...files: { name: string; mimeType: string; buffer: Buffer }[]) =>
  card(page).locator('input[type="file"]').setInputFiles(files);

const none = { splits: [], closes: {}, dividends: [], currency: null, readAt: '2026-12-01T00:00:00Z' };
/** What the split look-up answers: made up, so the run does not rest on a live source. */
const actions = {
  ...Object.fromEntries(['BHP.AX', 'CSL.AX', 'CBA.AX', 'VAS.AX', 'AAPL', 'BHP', 'CSL'].map((symbol) => [symbol, none])),
  NVDA: { ...none, splits: [{ date: '2024-06-10', factor: 10, label: '10-for-1' }], closes: { '2024-01-10': 54 } },
};

async function openImport(page: Page, holdings: Holding[] = []) {
  await asReturningVisitor(page);
  await stubTickerLookup(page);
  await page.route('**/api/holdings/actions', (route) => route.fulfill({ json: { actions } }));
  await page.addInitScript(([key, book]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, book);
  }, [KEY, JSON.stringify(holdings)] as const);
  await page.goto('/portfolio');
  await page.getByRole('button', { name: 'Add holding' }).click();
  await page.getByRole('button', { name: 'Import from a broker' }).click();
  await expect(card(page).getByText('Choose a file or drop it here')).toBeVisible();
}

async function fits(page: Page) {
  const found = await page.evaluate(measureMobile, { textFloor: 11, tapFloor: TAP_FLOOR_PX, controlFloor: CONTROL_FLOOR_PX, bodyFloor: 14 });
  expect.soft(found.overflow, `sideways scroll: ${found.wide.join(' | ')}`).toBeLessThanOrEqual(0);
}

test.describe('import from a broker', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('shows where each file is, then saves a CommSec one', async ({ page, problems }) => {
    await openImport(page);
    await shot(page, '01-start');
    await card(page).locator('summary', { hasText: 'CommSec' }).click();
    await expect(card(page).getByText('Press Search, then Download CSV')).toBeVisible();
    await fits(page);
    await shot(page, '02-commsec-steps');

    await choose(page, csv('Confirmations.csv', COMMSEC,
      '101,9101,03/02/2026,Buy,BHP,100,45.00,19.95,4519.95,05/02/2026,Confirmed',
      '102,9102,04/03/2026,Sell,BHP,20,47.00,19.95,920.05,06/03/2026,Confirmed',
      '103,9103,05/03/2026,Buy,CSL,5,250.00,19.95,1269.95,07/03/2026,Pending'));
    await expect(card(page).getByText('Read as a CommSec file.')).toBeVisible();
    await expect(card(page).getByText(/This CSL trade is not marked Confirmed/)).toBeVisible();
    await fits(page);
    await shot(page, '03-commsec-review');

    await card(page).getByRole('button', { name: 'Save 1 name' }).click();
    await expect(card(page).getByText('Saved 1 name.')).toBeVisible();
    await shot(page, '04-saved');
    expect(await readLocal<Holding[]>(page, KEY)).toEqual([
      expect.objectContaining({ symbol: 'BHP.AX', quantity: 80, averageBuyPrice: 45, purchaseDate: '2026-02-03' }),
    ]);
    await card(page).getByRole('button', { name: 'View holdings' }).click();
    await expect(page.getByText('BHP', { exact: false }).filter({ visible: true }).first()).toBeVisible();
    await expectNoCrash(page);
    expect(problems).toEqual([]);
  });

  test('reads a Stake workbook and an Interactive Brokers statement together', async ({ page }) => {
    await openImport(page);
    await choose(page, stake, ibkr);
    await expect(card(page).getByText('Read as files from more than one broker.')).toBeVisible();
    await fits(page);
    await shot(page, '05-two-brokers');
    await card(page).getByRole('button', { name: 'Save 3 names' }).click();
    await expect(card(page).getByText('Saved 3 names.')).toBeVisible();
    const book = (await readLocal<Holding[]>(page, KEY)) ?? [];
    expect(book.map(({ symbol, quantity }) => `${symbol} ${quantity}`).sort()).toEqual(['AAPL 20', 'CBA.AX 7', 'VAS.AX 37']);
  });

  test('leaves a share already held alone until that share is ticked to replace', async ({ page }) => {
    await openImport(page, [{ symbol: 'AAPL', quantity: 25, averageBuyPrice: 150 }]);
    await choose(page, ibkr);
    const replace = card(page).getByRole('checkbox', { name: /Replace your AAPL/ });
    await expect(replace).not.toBeChecked();
    await expect(card(page).getByText('You have 25 now and the file shows 10')).toBeVisible();
    await shot(page, '06-replace');
    await replace.check();
    await card(page).getByRole('button', { name: 'Save 2 names' }).click();
    await expect(card(page).getByText('Saved 2 names.')).toBeVisible();
    const book = (await readLocal<Holding[]>(page, KEY)) ?? [];
    expect(book.map(({ symbol, quantity }) => `${symbol} ${quantity}`).sort()).toEqual(['AAPL 10', 'CBA.AX 7']);
  });

  test('reads the trades in a CommSec account Transactions file', async ({ page }) => {
    await openImport(page);
    await choose(page, csv('Transactions.csv', LEDGER,
      '05/02/2026,R40000001,Direct Transfer,,4519.95,0.00',
      '03/02/2026,C120000001,B 100 BHP @ 45.000000,4519.95,,-4519.95'));
    await expect(card(page).getByText('Read as a CommSec file.')).toBeVisible();
    await fits(page);
    await shot(page, '13-commsec-transactions');
    await card(page).getByRole('button', { name: 'Save 1 name' }).click();
    await expect(card(page).getByText('Saved 1 name.')).toBeVisible();
    expect(await readLocal<Holding[]>(page, KEY)).toEqual([
      expect.objectContaining({ symbol: 'BHP.AX', quantity: 100, averageBuyPrice: 45, brokerageFee: 19.95, purchaseDate: '2026-02-03' }),
    ]);
  });

  test('says which file to use when a CommSec account Transactions file has no trade in it', async ({ page }) => {
    await openImport(page);
    await choose(page, csv('Transactions.csv', LEDGER, '05/02/2026,R40000001,Direct Transfer,,4519.95,0.00'));
    await expect(card(page).getByRole('alert')).toContainText('Confirmations');
    await fits(page);
    await shot(page, '07-wrong-file');
    expect((await readLocal<Holding[]>(page, KEY)) ?? []).toEqual([]);
  });

  test('asks for the columns and the market of a file it does not know, and takes a correction', async ({ page }) => {
    await openImport(page);
    await choose(page, csv('my-shares.csv', ['Deal', 'Holding', 'Number held', 'Paid each', 'Bought on'].join(','), 'Buy,BHP,100,45,03/02/2026', 'Buy,CSL,5,250,04/02/2026'));
    const box = card(page);
    await expect(box.getByText('Match the columns')).toBeVisible();
    await fits(page);
    await shot(page, '08-match-columns');
    await box.getByLabel('Share code').selectOption({ label: 'Holding: BHP' });
    await box.getByLabel('Number of shares').selectOption({ label: 'Number held: 100' });
    await box.getByLabel('Price for one share').selectOption({ label: 'Paid each: 45' });
    await box.getByLabel('Trade date').selectOption({ label: 'Bought on: 03/02/2026' });
    await box.getByRole('button', { name: 'Read the file' }).click();
    await expect(box.getByText('Which market are these codes on?')).toBeVisible();
    await shot(page, '09-market');
    await box.getByRole('button', { name: 'ASX', exact: true }).click();
    await box.getByRole('button', { name: 'Correct BHP.AX' }).click();
    await box.getByLabel('Number of shares').fill('80');
    await fits(page);
    await shot(page, '10-correct');
    await box.getByRole('button', { name: 'Use these' }).click();
    await expect(box.getByText('Corrected by you')).toBeVisible();
    await box.getByRole('button', { name: 'Save 2 names' }).click();
    await expect(box.getByText('Saved 2 names.')).toBeVisible();
    const book = (await readLocal<Holding[]>(page, KEY)) ?? [];
    expect(book.map(({ symbol, quantity }) => `${symbol} ${quantity}`).sort()).toEqual(['BHP.AX 80', 'CSL.AX 5']);
  });

  test('counts a sale after a share split in new shares', async ({ page }) => {
    await openImport(page);
    await choose(page, csv('stake-2024.csv', 'Trade Date,Symbol,Side,Units,Avg. Price,Currency', '2024-01-10,NVDA,Buy,10,540,USD', '2024-08-01,NVDA,Sell,5,120,USD'));
    await expect(card(page).getByText(/95 shares today, after a share split/)).toBeVisible();
    await fits(page);
    await shot(page, '12-split');
    await card(page).getByRole('button', { name: 'Save 1 name' }).click();
    await expect(card(page).getByText('Saved 1 name.')).toBeVisible();
    expect(await readLocal<Holding[]>(page, KEY)).toEqual([expect.objectContaining({ symbol: 'NVDA', quantity: 9.5, averageBuyPrice: 540, purchaseDate: '2024-01-10' })]);
    await card(page).getByRole('button', { name: 'View holdings' }).click();
    // Portfolio restates the same record.
    await expect(page.locator('[data-split-short]').filter({ visible: true }).first()).toBeVisible();
  });

  test('reads a CommSec contract note as a PDF, on the device', async ({ page, problems }) => {
    const note = [
      'WE HAVE BOUGHT THE FOLLOWING SECURITIES FOR YOU', 'COMPANY: EXAMPLE MINING LIMITED', 'BHP', 'SECURITY: ORDINARY FULLY PAID',
      'DATE: 03/02/2026 UNITS AT PRICE', 'AS AT DATE: 03/02/2026 1,000 45.100000', 'CONFIRMATION NO: 101', 'AVERAGE PRICE: 45.100000', 'TOTAL UNITS: 1,000',
      'BROKERAGE & COSTS INCL GST: $54.12', 'TOTAL COST: $45,154.12', 'SETTLEMENT DATE: 05/02/2026',
    ].map((text, i): [number, number, string] => [40, 560 - i * 14, text]);
    await openImport(page);
    await choose(page, { name: 'contract-note.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdfFile([note])) });
    await expect(card(page).getByText('A PDF can be misread, so check every row against it before saving.')).toBeVisible();
    await expect(card(page).getByText('BHP.AX', { exact: true })).toBeVisible();
    await fits(page);
    await shot(page, '11-pdf');
    await card(page).getByRole('button', { name: 'Save 1 name' }).click();
    await expect(card(page).getByText('Saved 1 name.')).toBeVisible();
    expect(await readLocal<Holding[]>(page, KEY)).toEqual([expect.objectContaining({ symbol: 'BHP.AX', quantity: 1000, averageBuyPrice: 45.1 })]);
    expect(problems).toEqual([]);
  });
});

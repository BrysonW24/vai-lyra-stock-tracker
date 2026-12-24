/**
 * Row 559: a test fixture must have a shape the real source produces, or the test proves nothing.
 *
 * The broker files in the import tests are written by hand from public import guides; the repo holds
 * no real export to check them against. So every header a test feeds the parser must be declared
 * below, with whether it has been checked against a real export. A new hand-written header fails
 * this test until someone declares it, and the unverified list stays visible in one place.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Broker } from '../parse';

type Declared = { broker: Broker; verified: false; note: string } | { broker: Broker; verified: true; source: string };

const FIXTURE_HEADERS: Record<string, Declared> = {
  'Date,Reference,Type,Detail,Debit ($),Credit ($),Balance ($)': {
    broker: 'commsec', verified: false, note: 'CommSec account Transactions as downloaded in 2019, from one public sample file (bobbayj/green-bucket)',
  },
  'Date,Reference,Type,Code,Description,Quantity,Unit Price,Brokerage,Net Amount': {
    broker: 'commsec', verified: false, note: 'CommSec trade history, written from the column names in public guides',
  },
  'Date,Reference,Type,Code,Quantity,Unit Price,Brokerage': {
    broker: 'commsec', verified: false, note: 'CommSec with Description and Net Amount dropped; no real export is this narrow',
  },
  'Confirmation Number,Order Number,Trade Date,Buy/ Sell,Security,Units,Average Price ($),Settlement Date,Confirmation Status': {
    broker: 'commsec', verified: false, note: 'the Confirmations file with its brokerage column taken out, to check that the review says so',
  },
  'Confirmation Number,Order Number,Trade Date,Buy/ Sell,Security,Units,Average Price ($),Brokerage (inc GST.),Net Proceeds ($),Settlement Date,Confirmation Status': {
    broker: 'commsec', verified: true, source: 'a CommSec Confirmations file pasted into a public import sheet (stockprofit.au/import/commsec), and screenshots of the page from 2021 and 2025',
  },
  'Date,Reference,Details,Debit($),Credit($),Balance($)': {
    broker: 'commsec', verified: false, note: 'CommSec account Transactions (a cash ledger): three public parsers built on real files agree on it, though no whole real file is public',
  },
  'Code,Company,Date,Type,Quantity,Unit Price ($),Trade Value ($),Brokerage+GST ($),GST ($),Contract Note,Total Value ($)': {
    broker: 'commsec', verified: false, note: 'CommSec end of year Transaction Summary, from one public parser only; which download it is has not been confirmed',
  },
  'Date,Code,Quantity,Price,Notes': {
    broker: 'unknown', verified: false, note: 'a made-up dated list of holdings with the holder\'s own notes',
  },
  'Date,Code,Comment,Deal,Quantity,Price': {
    broker: 'unknown', verified: false, note: 'a made-up trades file with a comment before its Buy and Sell column',
  },
  'Symbol,Trade Date,Side,Quantity,Price': {
    broker: 'unknown', verified: false, note: 'a reader\'s own list of trades with no currency or market column, made up to check the day of a time in UTC',
  },
  'Symbol,Side,Units,Price,Currency': {
    broker: 'stake', verified: false, note: 'Stake-like file with no date column',
  },
  '﻿Trade Date,Symbol,Side,Units,Average Price,Fees,Currency': {
    broker: 'stake', verified: false, note: 'Stake activity export with a byte-order mark',
  },
  'Trade Date,Settlement Date,Symbol,Name,Side,Trade Identifier,Units,Avg. Price,Value,Fees,GST,Total Value,Currency': {
    broker: 'stake', verified: false, note: 'Stake Investment activity workbook, column and sheet names from two public parsers that differ on Name',
  },
  'Trade Date,Symbol,Side,Trade Identifier,Units,Avg. Price (AUD),Fees (AUD),GST (AUD)': {
    broker: 'stake', verified: false, note: 'the Australian sheet with (AUD) after its amounts, which a public parser accepts; not confirmed that Stake writes it',
  },
  'Payment Date,Symbol,Units,Dividend/Share,Total Amount': {
    broker: 'stake', verified: false, note: 'Stake Investment income workbook with columns dropped, refused with the right report named',
  },
  '"Symbol","AssetClass","ListingExchange","CurrencyPrimary","Buy/Sell","TradeDate","Quantity","TradePrice","IBCommission"': {
    broker: 'ibkr', verified: false, note: 'Interactive Brokers Flex Query trades, a chosen subset of Flex fields',
  },
  '"ClientAccountID","CurrencyPrimary","AssetClass","Symbol","ListingExchange","TradeID","TradeDate","Quantity","TradePrice","IBCommission","Buy/Sell","LevelOfDetail"': {
    broker: 'ibkr', verified: false, note: 'Interactive Brokers Flex Query trades with an id and a detail level, field names from its reporting guide',
  },
  '"ClientAccountID","CurrencyPrimary","AssetClass","Symbol","Quantity","MarkPrice","CostBasisPrice","OpenDateTime","LevelOfDetail"': {
    broker: 'ibkr', verified: false, note: 'Interactive Brokers Flex Query open positions; its reporting guide has the fields, the exact spelling here is not confirmed',
  },
  '"Side","Symbol","Name","Order Price","Order Qty","Order Amount","Status","Filled@Avg Price","Order Time","Order Type","Time-in-Force","Allow Pre-Market","Session","Trigger price","Position Opening","Markets","Currency","Order Source","Fill Qty","Fill Price","Fill Amount","Fill Time","Markets","Currency","Counterparty","Remarks","Platform Fees","Settlement Fees","Consolidated Audit Trail Fees","SEC Fees","Trading Activity Fees","Total"': {
    broker: 'unknown', verified: false, note: 'moomoo order history, from two public parsers for US and Singapore accounts; not confirmed for an Australian one',
  },
  'Name,Symbol,Side,Status,Filled,Total Qty,Price,Avg Price,Time-in-Force,Placed Time,Filled Time': {
    broker: 'unknown', verified: false, note: 'Webull orders, from two public parsers for US accounts; the Australian header was not found',
  },
  'Statement,Header,Field Name,Field Value': {
    broker: 'ibkr', verified: false, note: 'Interactive Brokers activity statement, two sections only',
  },
  'Trade Date,Settlement Date,Action,Reference,Code,Name,Units,Average Price,Consideration,Brokerage,Total': {
    broker: 'unknown', verified: false, note: 'SelfWealth Movements: two public parsers agree on the header, one says it was checked against four real files; rows here are made up',
  },
  'Account Number,Account Name,AsxCode,Confirmation Number,Order Type,As at Date,Trade Date,Settlement Date,Avg Price,Exch Rate,Price,Quantity,Brokerage,GST,Stampduty,Application Fee,OtherCharge,Fee,Discount,Consideration,Reverse Confirmation Number': {
    broker: 'unknown', verified: false, note: 'CMC Invest Confirmations, from one public sample file (investalens test-data); its Consideration shows the GST is not in Brokerage',
  },
  'Date,Confirmation No.,Code,Quantity,Action,Avg. price,Fees,Settl. value': {
    broker: 'unknown', verified: false, note: 'nabtrade Confirmations, read from a screenshot of the opened file in a public import guide; quoting and any title line are not known',
  },
  'Date,Code,Deal,Quantity,Price': {
    broker: 'unknown', verified: false, note: 'a made-up file whose Buy and Sell column has a name Lyra does not know',
  },
  'Date,Code,View,Quantity,Price': {
    broker: 'unknown', verified: false, note: 'a made-up list of holdings with a column that says Buy on one row and Hold on another',
  },
  'Opened,Company,Deal,Held,Paid': {
    broker: 'unknown', verified: false, note: 'a made-up spreadsheet of trades whose reader named every column but the buy and sell one',
  },
  'Code,Class,Quantity,Price': {
    broker: 'unknown', verified: false, note: 'a made-up list of holdings with no dates and a column of single letters',
  },
  'CurrencyPrimary,Symbol,OrderType,Quantity,CostBasisPrice': {
    broker: 'ibkr', verified: false, note: 'Interactive Brokers Flex Query field names, a made-up choice of them',
  },
  'Date,Code,Quantity,Price,Currency': {
    broker: 'unknown', verified: false, note: 'generic file for share-class and month-name dates',
  },
  'Date,Code,Quantity,Price': {
    broker: 'unknown', verified: false, note: 'generic file that does not say which market its codes are on',
  },
  'Company,Units,Paid,Brokerage': {
    broker: 'unknown', verified: false, note: 'a made-up spreadsheet of a reader\'s own, with some column names Lyra does not know',
  },
  'Deal,Holding,Number held,Paid each,Bought on': {
    broker: 'unknown', verified: false, note: 'a made-up spreadsheet of a reader\'s own, with no column name Lyra knows',
  },
  'Trade ID,Trade date,Instrument code,Instrument name,Market code,Quantity,Price,Transaction type,Currency,Amount,Transaction fee,Transaction method,Portfolio,Initiated by': {
    broker: 'unknown', verified: false, note: 'Sharesies Transaction Report, from one public made-up fixture (nz-fif) that says it matches a real layout; another public parser lists a different version',
  },
  'Symbol,Exchange,Trade Date,Trade Type,Quantity,Price,Brokerage Fee': {
    broker: 'unknown', verified: false, note: 'Pearler historical trades: the names are from an import guide (ShareSync), their order is a guess',
  },
  'Sample Portfolio - All Trades Report between 2025-01-01 and 2025-12-24,,,,,,,,,,,,': {
    broker: 'unknown', verified: false, note: 'Sharesight All Trades Report: the title line above its columns, as in a public sample file (cgt-calc)',
  },
};

const root = join(__dirname, '..', '..', '..', '..');
const TEST_FILES = [
  ...readdirSync(join(root, 'src/lib/portfolio-import/__tests__'))
    .filter((file) => /\.test\.tsx?$/.test(file) && file !== 'fixture-shapes.test.ts')
    .map((file) => `src/lib/portfolio-import/__tests__/${file}`),
  ...readdirSync(join(root, 'src/components/portfolio/__tests__'))
    .filter((file) => /\.test\.tsx?$/.test(file))
    .map((file) => `src/components/portfolio/__tests__/${file}`),
];

/** The first line of every CSV a test file builds: a quoted string that starts a `[...]` of lines or a `read('...')`. */
function headersIn(source: string): string[] {
  const found = new Set<string>();
  for (const m of source.matchAll(/(?:\[\s*|\bread\(\s*)(['"])((?:\\.|(?!\1)[^\\])*)\1/g)) {
    const first = m[2].split('\\n')[0];
    if ((first.match(/,/g) ?? []).length >= 3) found.add(first.replace(/\\uFEFF/g, '﻿'));
  }
  return [...found];
}

const used = TEST_FILES.flatMap((file) => headersIn(readFileSync(join(root, file), 'utf8')).map((header) => ({ file, header })));

describe('broker import fixtures', () => {
  it('finds the hand-written headers', () => {
    expect(used.length).toBeGreaterThanOrEqual(5);
  });

  it.each(used)('$file declares its header: $header', ({ header }) => {
    expect(FIXTURE_HEADERS[header], `declare this header in fixture-shapes.test.ts: ${header}`).toBeDefined();
  });

  it('every declared header is still used by a test', () => {
    const inUse = new Set(used.map((u) => u.header));
    expect(Object.keys(FIXTURE_HEADERS).filter((h) => !inUse.has(h))).toEqual([]);
  });
});

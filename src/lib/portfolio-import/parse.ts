/**
 * Reads a broker's CSV or Excel export into holdings a person can check before saving.
 *
 * Brokers do not publish a fixed layout, so columns are matched by name and anything that cannot be
 * accounted for is reported, never guessed. A name with one unreadable trade, or more sold than
 * bought, is left out whole: half a position is a wrong position.
 */
import { longDate } from '@/lib/holding-splits';
import type { LocalHolding } from '@/lib/local-portfolio';
import { lotSplit, lotToday, sharesEach, type SplitHistory } from '@/lib/portfolio-import/splits';
import { normaliseSymbol, tradeCurrency } from '@/lib/symbols';
import type { FileSale } from '@/lib/true-return/sold-lots';

/** 'several' is a set of files from more than one of them. */
export type Broker = 'commsec' | 'stake' | 'ibkr' | 'unknown' | 'several';

export interface ImportRow {
  symbol: string;
  quantity: number;
  averageBuyPrice: number;
  brokerageFee: number;
  purchaseDate?: string;
}

export interface ImportIssue {
  /** Line in the file, or null when the problem is the name as a whole. */
  line: number | null;
  /** The file the line is in, when several were chosen. */
  file?: string;
  /** The sheet the line is on, when the file has more than one with shares in it. */
  sheet?: string;
  symbol?: string;
  reason: string;
}

/** What a person can say a column holds, for a file whose column names are not known here. */
export type PickedColumn = 'symbol' | 'quantity' | 'price' | 'date' | 'side' | 'fee';
export type Picks = Partial<Record<PickedColumn, number>>;

/** A table whose columns could not all be named. `line` is where it starts in that sheet, counted from 0. */
export interface Unmatched {
  file: string;
  sheet: number;
  line: number;
  /** False when the first line is already a share, so the columns have no names. */
  named: boolean;
  names: string[];
  /** The first line of shares, to show beside each name. */
  sample: string[];
  /** The columns Lyra did know. */
  known: Picks;
}
export type Match = Pick<Unmatched, 'file' | 'sheet' | 'line' | 'named'> & { picks: Picks };
export type Market = 'ASX' | 'US';

export interface ReadChoices {
  matches?: Match[];
  /** Where the codes trade, for files that do not say. */
  market?: Market;
  /** Share splits by name. Left out, none is allowed for. */
  splits?: SplitHistory;
}

export type ParseResult =
  /** `explains` is the notes that only say how the files were read; the others are about a row to check. `traded` is every share in the files, held or not. `unplaced` is the shares whose exchange no file gives. */
  | {
      ok: true; broker: Broker; rows: ImportRow[]; issues: ImportIssue[]; notes: string[]; explains: string[]; traded: string[]; unplaced?: string[];
      /**
       * How many buys and sells were read, one listed twice counted once. Shares from a reinvestment or an opening balance
       * count as a buy, as they are read as one. The rows of a list of what is held do not count. Left out when that
       * is all there is, and for a statement's trades chosen with other trades, as the two are read apart and may list
       * the same one.
       */
      tradeCount?: number;
      /** What was sold, with the purchases each sale used. A share sold out of has sales and no row. */
      sales: FileSale[];
      /** Shares the files sell more of than they show bought, so none of their sales is in `sales`. */
      unmatchedSales: string[];
      /**
       * Every sale of those shares, with no purchase: the purchases a sale used depend on the ones before the files
       * start, so none of the ones the files do show is put against it. `pieces` is empty.
       */
      salesWithNoPurchase: FileSale[];
      /** Shares whose sales cannot be told for another reason: no day, no exchange, a trade or its splits not read. */
      unkeptSales: string[];
    }
  /** `file` names the one file that stopped the read, when it was one file. */
  | { ok: false; error: string; file?: string; unmatched?: Unmatched };

export const MAX_IMPORT_ROWS = 500;
const MAX_FILE_LINES = 5000;
const MAX_SKIPPED_SHOWN = 12;
/** Trades listed twice in one file, named one by one up to this many. */
const MAX_LISTED_AGAIN_SHOWN = 3;
const MAX_UNNAMED_SHOWN = 3;

const COLUMNS = {
  // An Interactive Brokers statement ends with a Code column of trade marks (O opened, C closed), so
  // Code is the share only when nothing better is there. CommSec Confirmations call the share Security.
  symbol: ['symbol', 'ticker', 'stockcode', 'securitycode', 'asxcode', 'instrumentcode', 'code', 'security'],
  quantity: ['quantity', 'qty', 'units', 'volume'],
  // Bell Direct calls the price Average Transacted Price and dates a trade under Date Completed.
  price: ['unitprice', 'tradeprice', 'tprice', 'averageprice', 'avgprice', 'averagetransactedprice', 'costprice', 'costbasisprice', 'price'],
  date: ['tradedate', 'contractdate', 'datetime', 'opendatetime', 'date', 'transactiondate', 'datecompleted'],
  // Superhero writes Buy and Sell under Transaction Type. Order Type is not here on purpose: in an Interactive
  // Brokers file it is the kind of order (LMT, MKT). dealColumn finds CMC Invest's.
  side: ['buysell', 'side', 'type', 'action', 'activity', 'transactiontype', 'tradetype'],
  // CommSec's end of year summary calls it Brokerage+GST, and numbers each trade under Contract Note.
  fee: ['brokerage', 'brokerageincgst', 'brokeragegst', 'ibcommission', 'commfee', 'commission', 'fees', 'fee', 'brokeragefee', 'transactionfee'],
  feeCurrency: ['brokeragecurrency', 'ibcommissioncurrency'],
  currency: ['currencyprimary', 'currency', 'instrumentcurrency', 'pricecurrency'],
  market: ['listingexchange', 'market', 'marketcode', 'exchange'],
  assetClass: ['assetclass', 'assetcategory'],
  status: ['confirmationstatus'],
  gst: ['gst'],
  id: ['confirmationnumber', 'contractnote', 'tradeidentifier', 'tradeid'],
  level: ['levelofdetail'],
  net: ['netproceeds'],
  // CMC Invest writes 0 here on an ordinary trade.
  reversal: ['reverseconfirmationnumber'],
} as const;

type Column = keyof typeof COLUMNS;
const PICKED: PickedColumn[] = ['symbol', 'quantity', 'price', 'date', 'side', 'fee'];
interface Table {
  broker: Broker;
  file?: string;
  sheet?: string;
  pdf?: true;
  statement?: true;
  /** What the fees are in, where the file gives it once for every row. */
  feesIn?: string;
  /** The last day an Interactive Brokers statement covers. */
  until?: string;
  /** The trades that came with a list of what is held. They can give it purchase dates, never quantities. */
  history?: Table;
  /** The GST on the fee has a column of its own, and the fee column does not say it is included. */
  gstApart?: true;
  /** The file names its codes as ASX codes. */
  asx?: true;
  /** Other sheets with rows in them, in a workbook where a person named the columns of this one. */
  others?: string[];
  /** The file does not list brokerage. */
  noFee?: true;
  columns: Partial<Record<Column, number>>;
  /** `why` is what is wrong with a row that names a share and cannot be counted. */
  rows: { line: number; cells: string[]; why?: string }[];
  /** Lines that undo something and do not say which share. The reader is shown them. */
  unnamed?: { line: number; text: string }[];
}
/** One CSV, or one sheet of a workbook. */
export interface Source {
  name?: string;
  /** Rebuilt from where the words sit on a page, so the reader is told to check it closely. */
  pdf?: true;
  lines: string[][];
}

/** One opened file: a CSV is one source, a workbook one a sheet. */
export interface BrokerFile {
  name: string;
  sources: Source[];
}

const key = (header: string) => header.toLowerCase().replace(/[^a-z]/g, '');

export function splitCsv(text: string): string[][] {
  const lines: string[][] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i += 1) {
    const char = src[i];
    if (quoted) {
      if (char === '"' && src[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      cells.push(cell.trim());
      cell = '';
    } else if (char === '\n') {
      cells.push(cell.trim());
      lines.push(cells);
      cells = [];
      cell = '';
    } else if (char !== '\r') cell += char;
  }
  if (cell || cells.length) lines.push([...cells, cell.trim()]);
  return lines;
}

function columnsOf(header: string[]): Table['columns'] {
  const names = header.map(key);
  const found: Table['columns'] = {};
  for (const column of Object.keys(COLUMNS) as Column[]) {
    const index = COLUMNS[column].map((alias) => names.indexOf(alias)).find((i) => i >= 0);
    if (index !== undefined) found[column] = index;
  }
  if (listsCommsecHoldings(names)) Object.assign(found, { quantity: names.indexOf('availunits'), price: names.indexOf('purchase') });
  return found;
}

/** CommSec's list of what is held: Code, Avail Units and Purchase($). The names are from one public parser, not from a real file. */
const listsCommsecHoldings = (names: string[]) => ['code', 'availunits', 'purchase'].every((name) => names.includes(name));

const usable = (columns: Table['columns']) =>
  columns.symbol !== undefined && columns.quantity !== undefined && columns.price !== undefined;

/** Whether these are column names a list of shares can be read by. */
export const namesShares = (header: string[]) => usable(columnsOf(header));

/** An Interactive Brokers activity statement names its section in the first cell of every line. */
function ibkrSection(lines: string[][], section: string, discriminator: string): Table | null {
  const header = lines.find((cells) => cells[0] === section && cells[1] === 'Header');
  if (!header) return null;
  const columns = columnsOf(header);
  const kind = header.findIndex((cell) => key(cell) === 'datadiscriminator');
  const rows = lines
    .map((cells, index) => ({ line: index + 1, cells }))
    .filter(({ cells }) => cells[0] === section && cells[1] === 'Data' && (kind < 0 || cells[kind] === discriminator));
  // Beside a Price Currency column the commission is in the account's own currency, which another line of the file may name.
  const base = lines.find((cells) => cells[1] === 'Data' && key(cells[2] ?? '') === 'basecurrency')?.[3]?.trim().toUpperCase();
  const feesIn = header.map(key).includes('pricecurrency') ? { feesIn: base || 'not said' } : {};
  return usable(columns) && rows.length ? { broker: 'ibkr', statement: true, ...feesIn, columns, rows } : null;
}

function amount(raw: string | undefined): number {
  // Two numbers in one cell are never one: "3 0.30" is not 30.30. A space can still mark thousands.
  if (/\d\s+\d/.test(raw ?? '') && !/^\D*\d{1,3}(\s\d{3})+(\.\d+)?\D*$/.test(raw ?? '')) return NaN;
  const text = (raw ?? '').replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1');
  return text === '' ? NaN : Number(text);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** ISO date, or null, with any time of day dropped. Slash dates are day first, except from IBKR where they could be either. */
function isoDate(raw: string, broker: Broker): string | null {
  const text = raw.split(/[;,]|T(?=\d)| (?=\d{1,2}:)/)[0].trim();
  let parts: [number, number, number] | null = null;
  let match = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(text);
  if (match) parts = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text))) {
    const [a, b, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (broker !== 'ibkr' || a > 12) parts = [year, b, a];
    else if (b > 12) parts = [year, a, b];
  } else if ((match = /^(\d{1,2})[ -]([A-Za-z]{3})[A-Za-z]*[ -](\d{4})$/.exec(text))) {
    parts = [Number(match[3]), MONTHS.indexOf(match[2].toLowerCase()) + 1, Number(match[1])];
  }
  if (!parts) return null;
  const [year, month, day] = parts;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null;
}

/** A time a file gives in UTC. Any other time is taken to be on the day it says. */
const UTC_TIME = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?\s*(?:\(?UTC\)?|Z|\+00:?00)$/i;

/**
 * The day of a trade where it was made: 11pm UTC in March is already the next day in Sydney. Exactly midnight UTC is
 * how some files write a day with no time, so it stays the day it says. In Sydney that is the same day anyway.
 */
function tradeDay(raw: string, broker: Broker, asx: boolean): string | null {
  const utc = UTC_TIME.exec(raw.trim());
  if (!utc) return isoDate(raw, broker);
  if (/^00:00(:00)?$/.test(utc[2])) return isoDate(utc[1], broker);
  const at = new Date(`${utc[1]}T${utc[2]}Z`);
  if (Number.isNaN(at.getTime()) || !isoDate(utc[1], broker)) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: asx ? 'Australia/Sydney' : 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** Why a row cannot be saved, or null. The import route applies the same rule to what it is sent. */
export function rowProblem(row: Partial<ImportRow>): string | null {
  if (!row.symbol || !/^[A-Z0-9][A-Z0-9.-]{0,11}$/.test(row.symbol)) return 'That is not a share code.';
  if (!(typeof row.quantity === 'number' && row.quantity > 0 && Number.isFinite(row.quantity))) return 'The quantity must be more than zero.';
  if (!(typeof row.averageBuyPrice === 'number' && row.averageBuyPrice > 0 && Number.isFinite(row.averageBuyPrice)))
    return 'The buy price must be more than zero.';
  if (!(typeof row.brokerageFee === 'number' && row.brokerageFee >= 0 && Number.isFinite(row.brokerageFee))) return 'The brokerage cannot be negative.';
  if (row.purchaseDate !== undefined && isoDate(String(row.purchaseDate), 'unknown') !== row.purchaseDate) return 'The date is not readable.';
  return null;
}

const round = (value: number) => Math.round(value * 1e6) / 1e6;
/** Under half the smallest quantity a lot is kept to: what division leaves behind, not a share. */
const TINY = 5e-7;

/** One lot per name, date and price - the shape the book stores. */
export const lotKey = (symbol: string, date: string | null | undefined, price: number) =>
  `${symbol.toUpperCase()}|${date ?? ''}|${Number(price).toFixed(4)}`;

/** Trades with a side or, in an Interactive Brokers statement, a date. Anything else is a list of what is held. */
const isTrades = ({ columns, statement }: Table) => columns.side !== undefined || (!!statement && columns.date !== undefined);

interface Trade extends ImportRow {
  sell: boolean;
  line: number;
  id: string;
  table: Table;
}

/** The end of a statement's period: "January 1, 2025 - December 31, 2025", or one day. */
function periodEnd(lines: string[][]): string | undefined {
  const period = lines.find((cells) => cells[0] === 'Statement' && cells[2] === 'Period')?.[3] ?? '';
  const match = /([A-Za-z]{3})[a-z]* (\d{1,2}), (\d{4})$/.exec(period);
  return (match && isoDate(`${match[2]} ${match[1]} ${match[3]}`, 'ibkr')) || undefined;
}

/**
 * A Flex Query can list one trade as an order and again as its executions, and one holding as a summary
 * and again as its lots. Only one of them is counted: the more detailed.
 */
function oneLevel(table: Table): Table {
  const { level } = table.columns;
  if (level === undefined) return table;
  const at = (kind: RegExp) => table.rows.filter(({ cells }) => kind.test(cells[level] ?? ''));
  const rows = [/^exec/i, /^order/i, /^lot/i, /^summary/i].map(at).find((some) => some.length);
  return rows ? { ...table, rows } : table;
}

/**
 * CommSec's account Transactions file is a cash ledger with no trade columns. A trade is one sentence in
 * Details, "B 100 BHP @ 40.000000", on the day it traded, and its amount has the brokerage in it. Transfers,
 * interest and dividends are other lines, and are not trades.
 */
const LEDGER = ['date', 'reference', 'details', 'debit', 'credit'];
/**
 * B 10 CBA @ 100, or the same with Buy, Bought, Sell or Sold. Loose on purpose: a line that starts as a trade and
 * cannot be read is named and its share left out, never passed over.
 */
const LEDGER_TRADE = /^(B|S|BUY|BOUGHT|SELL|SOLD)\s+(\d[\d,.]*)\s+([A-Z0-9]+)\b\s*(?:@\s*)?(.*)$/i;
const LEDGER_TRANSFER = /transfer|tsfer/i;
/**
 * Shares at a price on any other line: a reversal, a dividend plan, a float, or the code before the shares. A code
 * can start with a digit (88E) or be all digits (360). 10 SHARES and 1000 AUD are amounts, not codes.
 */
const LEDGER_SHARES = /^(.*?)\b(?:\d[\d,.]*\s+(?!(?:SHARES?|UNITS?|AUD|USD)\b)([A-Z0-9]{3,6})|(?!(?:SHARES?|UNITS?|AUD|USD)\b)([A-Z0-9]{3,6})\s+\d[\d,.]*)\s*@/i;
const LEDGER_UNDONE = /revers|cancel|correct|adjust|amend|refund|void/i;
/** Words that start or end with a side: Sale, REV B, Buy back. In an order no file is known to use, so never guessed at. */
const LEDGER_SIDE = /^(b|s|buy|bought|sell|sold|sale)\b|\b(b|s|buy|bought|sell|sold|sale)$/i;
/** Money that is not a trade. Undoing it changes no share. */
const LEDGER_CASH = /interest|dividend|distribution|bpay|cheque|deposit|withdrawal/i;
/** More than any brokerage. The amount is then not these shares at this price, as with an option over 100 of them. */
const tooMuchFee = (fee: number, worth: number) => fee > Math.max(150, worth * 0.02);

/** An older file calls the column Detail. */
const ledgerNames = (cells: string[]) => cells.map((cell) => key(cell).replace(/^detail$/, 'details'));
/** The line a ledger's column names are on, or -1. */
const ledgerAt = (lines: string[][]) => lines.slice(0, 30).findIndex((cells) => LEDGER.every((name) => ledgerNames(cells).includes(name)));

/** The trades in a ledger, set out as a table of trades. Null when it is not a ledger, or has no trade in it. */
function ledgerTrades(lines: string[][]): Table | null {
  const at = ledgerAt(lines);
  if (at < 0) return null;
  const names = ledgerNames(lines[at]);
  const [date, reference, details, debit, credit] = LEDGER.map((name) => names.indexOf(name));
  const body = lines.slice(at + 1);
  const digits = (text = '') => text.replace(/\D/g, '');
  const traded = body.flatMap((cells) => {
    const trade = LEDGER_TRADE.exec((cells[details] ?? '').trim());
    return trade ? [{ code: trade[3].toUpperCase(), id: digits(cells[reference]) }] : [];
  });
  /** The share a line is about, by the number of a trade in this file. */
  const byNumber = (cells: string[], detail: string) =>
    traded.find(({ id }) => id !== '' && (id === digits(cells[reference]) || (id.length >= 5 && detail.split(/\D+/).includes(id))))?.code;
  /** The same by its code. Written as the file writes codes, so that "all" in a sentence is not the share ALL. */
  const byCode = (detail: string) => traded.find(({ code }) => detail.split(/[^A-Za-z0-9]+/).includes(code))?.code;
  const unnamed: NonNullable<Table['unnamed']> = [];
  const rows = body.flatMap((cells, i) => {
    const detail = (cells[details] ?? '').trim();
    const place = { line: at + i + 2 };
    const written = (side: string, ...rest: string[]) => [cells[date] ?? '', cells[reference] ?? '', side, ...rest];
    const trade = LEDGER_TRADE.exec(detail);
    if (!trade) {
      const [, before = '', after, first] = LEDGER_SHARES.exec(detail) ?? [];
      const words = before.trim();
      const undone = LEDGER_UNDONE.test(detail);
      const sided = LEDGER_SIDE.test(after || first ? words : detail);
      const code = after ?? first ?? (undone || sided ? byNumber(cells, detail) ?? (LEDGER_CASH.test(detail) ? undefined : byCode(detail)) : undefined);
      if (!code) {
        if (undone && !LEDGER_CASH.test(detail)) unnamed.push({ ...place, text: detail.slice(0, 60) });
        return [];
      }
      // Undone, or a buy or a sell that cannot be read: counting the rest of that share would be wrong.
      const why = undone ? 'A trade in it was reversed or corrected.' : sided ? 'This trade is not readable.' : undefined;
      return [{ ...place, cells: written(why ? 'B' : words || 'Other', code, '', '', ''), why }];
    }
    const [, letter, units, code, price] = trade;
    // Shares moved in or out start the same way. They are not a buy or a sell, and the reader is told so.
    const way = LEDGER_TRANSFER.test(detail) ? 'Transfer' : letter[0].toUpperCase();
    const worth = amount(units) * amount(price);
    const moved = amount(cells[way === 'B' ? debit : credit]);
    // Money back for a buy, or paid for a sale, is a trade being undone.
    const back = amount(cells[way === 'B' ? credit : debit]);
    // There is no brokerage column: it is what a buy cost over the shares at their price, or a sale paid under it.
    const fee = Number.isNaN(moved) || Number.isNaN(worth) ? 0 : Math.max(0, Math.round((way === 'B' ? moved - worth : worth - moved) * 100) / 100);
    const why = way === 'Transfer' ? undefined
      : LEDGER_UNDONE.test(detail) || (back > 0 && !(moved > 0)) ? 'A trade in it was reversed or corrected.'
        : tooMuchFee(fee, worth) ? 'The amount paid does not match the shares and the price.' : undefined;
    return [{ ...place, cells: written(way, code, units, price, fee ? String(fee) : ''), why }];
  });
  return rows.length ? { broker: 'commsec', columns: { date: 0, id: 1, side: 2, symbol: 3, quantity: 4, price: 5, fee: 6 }, rows, unnamed } : null;
}

const SAYS_DEAL = /^(buy|sell|bought|sold)\b/i;
const SAYS_BUY = /^(b$|(buy|bought)\b)/i;
const SAYS_SELL = /^(s$|(sell|sold)\b)/i;
/** Sell and no more, or Sell - Market. "Sell above 50" and "Sold early" are somebody's notes. */
const ONLY_SELL = /^(sell|sold)\s*([-(:/].*)?$/i;

/**
 * A Buy and Sell column under a name Lyra does not know. Without it the file reads as a list of what is held, and
 * a sale is counted as a holding. Every row need not be a buy or a sell: a dividend, a blank or a total among them
 * is named as not counted. In a dated file a column with a buy and a sell in it is one, and so is a column with a
 * cell that says Sell alone. Where notes could be taken for one too, the column with the most buys and sells is it.
 */
function dealColumn(rows: Table['rows'], columns: Table['columns'], names: string[]): number | undefined {
  const dealt = rows.filter(({ cells }) => (cells[columns.symbol!] ?? '').trim());
  const said = (column: number) => dealt.map(({ cells }) => (cells[column] ?? '').trim());
  const dated = columns.date !== undefined;
  // B and S on their own could mean anything in a list of what is held, so they need a date beside them.
  const isDeal = (cell: string) => SAYS_DEAL.test(cell) || (dated && /^[bs]$/i.test(cell));
  // CMC Invest's is Order Type. In an Interactive Brokers file that is the kind of order, LMT or MKT.
  const orderType = names.indexOf('ordertype');
  if (orderType >= 0 && (names.includes('asxcode') || said(orderType).some(isDeal))) return orderType;

  const named = new Set(Object.values(columns));
  const width = Math.max(0, ...dealt.map(({ cells }) => cells.length));
  const open = Array.from({ length: width }, (_, column) => column).filter((column) => !named.has(column));
  const every = open.find((column) => said(column).every(isDeal));
  if (every !== undefined || !dated) return every;
  const deals = (column: number) => said(column).filter(isDeal).length;
  return open
    .filter((column) => {
      const cells = said(column);
      return cells.some((cell) => ONLY_SELL.test(cell)) || (cells.some((cell) => SAYS_BUY.test(cell)) && cells.some((cell) => SAYS_SELL.test(cell)));
    })
    .sort((one, other) => deals(other) - deals(one))[0];
}

/** Stake's Australian sheet. Its prices are Australian dollars, so a column that ends in (AUD) says nothing new. */
const isAustralianSheet = (name?: string) => /^aus equities$/i.test((name ?? '').trim());

/** A sheet with column names and at least one row under them. */
const hasRows = ({ lines }: Source) => lines.filter((cells) => cells.filter(Boolean).length >= 3).length > 1;

/** A sheet of Stake trades, by its name or its own column, so that losing any one column does not hide it. */
const listsStakeTrades = (source: Source) =>
  hasRows(source) && (/^(aus|wall st) equities$/i.test((source.name ?? '').trim())
    || source.lines.slice(0, 30).some((cells) => cells.map(key).includes('tradeidentifier')));

/** The day an order filled, written so that it reads one way. Webull's US files put the month first, and say so by their zone. */
function filledDay(raw: string): string {
  const named = /^([A-Za-z]{3})[a-z]* (\d{1,2}), (\d{4})/.exec(raw);
  if (named) return `${named[2]} ${named[1]} ${named[3]}`;
  const slashed = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\b(.*)$/.exec(raw);
  if (!slashed) return raw;
  const [, a, b, year, rest] = slashed;
  if (/\bE[SD]?T\b/.test(rest) || Number(b) > 12) return `${b}/${a}/${year}`;
  // Either way round is a real day, and nothing says which. It is reported as unreadable, not guessed.
  return Number(a) > 12 ? raw : '';
}

/**
 * moomoo and Webull list every order, the cancelled ones too, so the shares are what was filled and never what was
 * asked for. moomoo writes that as "183@2.36454" on the order's first line. The lines under it with no side are the
 * parts it filled in, already inside that figure.
 */
function orderTrades({ name, pdf, lines }: Source): Table | null {
  const has = (cells: string[], ...wanted: string[]) => wanted.every((column) => cells.map(key).includes(column));
  const at = lines.slice(0, 30).findIndex((cells) => has(cells, 'symbol', 'side', 'filledavgprice') || has(cells, 'symbol', 'side', 'filled', 'totalqty', 'avgprice'));
  if (at < 0) return null;
  const names = lines[at].map(key);
  const moomoo = names.includes('filledavgprice');
  const rows = lines.slice(at + 1).flatMap((cells, i) => {
    const cell = (column: string) => (cells[names.indexOf(column)] ?? '').trim();
    if (!cell('side')) return [];
    const [quantity, price] = moomoo ? cell('filledavgprice').split('@') : [cell('filled'), cell('avgprice').replace(/^@/, '')];
    // An order that filled nothing is not a trade. One marked Filled that gives no quantity is kept, to be reported.
    if (!(amount(quantity) > 0) && !/^filled$/i.test(cell('status'))) return [];
    // moomoo's last Total is the fees on the order, not what it came to.
    const fee = moomoo ? (cells[names.lastIndexOf('total')] ?? '') : '';
    return [{ line: at + i + 2, cells: [filledDay(cell('filltime') || cell('filledtime') || cell('ordertime')), cell('side'), cell('symbol'), quantity, price ?? '', fee, cell('currency'), cell('markets')] }];
  });
  return {
    broker: 'unknown',
    sheet: name,
    pdf,
    ...(names.includes('total') ? {} : { noFee: true as const }),
    columns: { date: 0, side: 1, symbol: 2, quantity: 3, price: 4, fee: 5, currency: 6, market: 7 },
    rows,
  };
}

/** The share table in one CSV or one sheet. A table with its columns but no rows yet is still a table. */
function tableIn({ name, pdf, lines: written }: Source): Table | null {
  const australian = isAustralianSheet(name);
  const lines = australian ? written.map((cells, i) => (i < 30 ? cells.map((cell) => cell.replace(/\s*\(AUD\)$/i, '')) : cells)) : written;
  if (lines.some((cells) => cells[1] === 'Header')) {
    const held = ibkrSection(lines, 'Open Positions', 'Summary');
    const trades = ibkrSection(lines, 'Trades', 'Order');
    // Its Transaction History file has the same shape, with dividends and transfers among the trades.
    const table = held ? { ...held, history: trades ?? undefined } : trades ?? ibkrSection(lines, 'Transaction History', '');
    return table && { ...table, until: periodEnd(lines) };
  }
  const ledger = ledgerTrades(lines);
  if (ledger) return { ...ledger, sheet: name };
  const orders = orderTrades({ name, pdf, lines });
  if (orders) return orders;
  const at = lines.slice(0, 30).findIndex((cells) => usable(columnsOf(cells)));
  if (at < 0) return null;
  const names = lines[at].map(key);
  const has = (column: string) => names.includes(column);
  // A Flex Query file can hold several sections, each with its own header. Only the first is this table.
  const next = lines.findIndex((cells, i) => i > at && !!names[0] && key(cells[0] ?? '') === names[0]);
  const columns = columnsOf(lines[at]);
  const rows = lines.slice(at + 1, next < 0 ? undefined : next).map((cells, i) => ({ line: at + i + 2, cells }))
    // A total under a list is not a share. It gives no quantity.
    .filter(({ cells }) => cells.some(Boolean) && !(/^total$/i.test(cells[columns.symbol!] ?? '') && !cells[columns.quantity!]));
  if (columns.side === undefined) {
    const deal = dealColumn(rows, columns, names);
    if (deal !== undefined) columns.side = deal;
  }
  // A fee column that says it has the GST in it (CommSec's Brokerage+GST) is the whole fee. Beside a plain
  // Brokerage or Fees column, a GST column is the rest of it (Stake, CMC Invest, Superhero).
  const gstApart = columns.gst !== undefined && !(columns.fee !== undefined && names[columns.fee].includes('gst'));
  return oneLevel({
    broker: has('ibcommission') || has('currencyprimary') ? 'ibkr'
      : (has('code') && has('reference') && has('type')) || (has('confirmationnumber') && has('security')) || (has('code') && has('contractnote')) || listsCommsecHoldings(names) ? 'commsec'
      : has('side') && (has('symbol') || has('ticker')) ? 'stake'
      : 'unknown',
    sheet: name,
    pdf,
    ...(gstApart ? { gstApart: true as const } : {}),
    ...(names[columns.symbol!] === 'asxcode' || (australian && columns.currency === undefined) ? { asx: true as const } : {}),
    columns,
    rows,
  });
}

export const parseBrokerCsv = (text: string): ParseResult => parseBrokerFiles([{ name: '', sources: [{ lines: splitCsv(text) }] }]);

const NO_ROWS = 'No share rows found. The file needs a column for the code, the quantity and the price.';
const isValue = (cell: string) => !Number.isNaN(amount(cell)) || isoDate(cell, 'unknown') !== null;

/** The first thing in a file that looks like a table, for a person to name the columns of. */
function unmatchedIn(file: string, sources: Source[]): Unmatched | undefined {
  for (const [sheet, { lines }] of sources.entries()) {
    const filled = lines.slice(0, 30).map((cells) => cells.filter(Boolean).length);
    const widest = Math.max(0, ...filled);
    if (widest < 3) continue;
    // Titles above a table fill a cell or two; its own first line fills most of them.
    const line = filled.findIndex((count) => count >= Math.max(3, widest * 0.6));
    const named = !lines[line].some(isValue);
    const sample = named ? lines.slice(line + 1).find((cells) => cells.filter(Boolean).length >= 3) : lines[line];
    if (!sample) continue;
    const known: Picks = {};
    if (named) {
      const columns = columnsOf(lines[line]);
      for (const column of PICKED) if (columns[column] !== undefined) known[column] = columns[column];
    }
    return {
      file,
      sheet,
      line,
      named,
      names: Array.from({ length: Math.max(lines[line].length, sample.length) }, (_, i) => (named && lines[line][i]) || `Column ${i + 1}`),
      sample,
      known,
    };
  }
  return undefined;
}

/** The table a person named the columns of. What the file says about currency, market and kind still counts. */
function matched(sources: Source[], { sheet, line, named, picks }: Match): Table {
  const { name, pdf, lines } = sources[sheet];
  const { currency, market, assetClass }: Table['columns'] = named ? columnsOf(lines[line]) : {};
  const from = named ? line + 1 : line;
  const columns: Table['columns'] = { currency, market, assetClass, ...picks };
  const rows = lines.slice(from).map((cells, i) => ({ line: from + i + 1, cells })).filter(({ cells }) => cells.some(Boolean));
  // Leaving out Buy or sell says the file lists what is held. A sale in a dated file says it does not.
  if (columns.side === undefined && columns.date !== undefined) {
    const deal = dealColumn(rows, columns, named ? lines[line].map(key) : []);
    if (deal !== undefined) columns.side = deal;
  }
  const others = sources.flatMap((source, i) => (i !== sheet && source.name && hasRows(source) ? [source.name] : []));
  return { broker: 'unknown', sheet: name, pdf, others, columns, rows };
}

/** The share tables in one file, or why it has none. */
function tablesOf(sources: Source[], match?: Match): Table[] | string {
  if (sources.some(({ lines }) => lines.length > MAX_FILE_LINES)) return 'That file is too long. Export a shorter date range.';
  if (match) return [matched(sources, match)];

  const found = sources.map(tableIn).filter((table) => table !== null);
  // A CommSec ledger whose dates cover transfers but no trade. The Confirmations file is not cut off at a year.
  if (!found.length && sources.some(({ lines }) => ledgerAt(lines) >= 0)) {
    return 'This CommSec Transactions file lists no share trades, so use the CSV from Trade, Manage Orders, Confirmations instead.';
  }
  if (!found.length && sources.some(({ name }) => /dividend/i.test(name ?? ''))) {
    return 'This looks like an income report, so choose the Investment activity report instead.';
  }
  // One sheet of trades read and another not would be half a history. Naming columns is for one sheet, so two unread
  // ones are refused as well.
  const unread = sources.filter((source) => source.name && tableIn(source) === null && listsStakeTrades(source)).map(({ name }) => name);
  if (unread.length > (found.length ? 0 : 1)) {
    return `Lyra cannot read the ${unread.join(' or ')} sheet, so nothing from this file is loaded until you save each sheet as a CSV and choose those instead.`;
  }
  if (!found.length) return NO_ROWS;
  // Sharesight's workbook lists every trade on a Combined sheet and again on a sheet for each market.
  const combined = found.find(({ sheet }) => /^combined$/i.test(sheet?.trim() ?? ''));
  if (combined?.rows.length) return [combined];
  // A list of trades and a list of what is held would count the same shares twice, so trades are used alone.
  const history = found.filter(({ columns }) => columns.side !== undefined);
  return (history.length ? history : found).filter(({ rows }) => rows.length);
}

/** Why files cannot be added together, or null. Files from different brokers always can. */
function clash(tables: Table[]): string | null {
  for (const broker of new Set(tables.map((table) => table.broker))) {
    const own = tables.filter((table) => table.broker === broker);
    const files = (some: Table[]) => new Set(some.map(({ file }) => file)).size;
    const held = own.filter((table) => !isTrades(table));
    if (files(held) > 1) return 'More than one of these files lists what you hold, so choose only the newest of them.';
    if (held.length && files(own) > 1) return 'These files mix trades with a list of what you hold, so choose one kind or the other.';
  }
  return null;
}

/**
 * Interactive Brokers statements that list what is held. The newest list is the holding; the trades in
 * every statement up to it can only date it. Null when no one statement is plainly the newest.
 */
function newestStatement(tables: Table[]): { held: Table; history: Table[] } | null {
  const statements = tables.filter(({ statement }) => statement);
  const lists = statements.filter((table) => !isTrades(table)).sort((a, b) => (b.until ?? '').localeCompare(a.until ?? ''));
  const [held] = lists;
  if (!held || !statements.every((table) => table === held || (!!table.until && !!held.until && table.until < held.until))) return null;
  return { held, history: statements.flatMap((table) => (isTrades(table) ? table : (table.history ?? []))) };
}

const byName = (rows: ImportRow[]) => {
  const names = new Map<string, ImportRow[]>();
  for (const row of rows) names.set(row.symbol, [...(names.get(row.symbol) ?? []), row]);
  return names;
};
const shares = (rows: ImportRow[]) => round(rows.reduce((sum, { quantity }) => sum + quantity, 0));

/** Whether bought lots come to what a statement holds on its last day, in that day's shares. */
function addsUp(lots: ImportRow[], held: ImportRow[], day: string | undefined, splits: SplitHistory | undefined): boolean {
  const each = lots.map((lot) => sharesEach(lot, day, splits));
  if (each.includes(null)) return false;
  const total = lots.reduce((sum, { quantity }, i) => sum + quantity * each[i]!, 0);
  // Lots are kept to six places, and a split multiplies what was rounded off.
  return Math.abs(total - shares(held)) < 1e-4;
}

/**
 * Reads the chosen files as one history: Stake gives a file a year, and each workbook a sheet a market.
 * One file that cannot be read stops the lot, because the trades in it would be missing from the count.
 */
export function parseBrokerFiles(files: BrokerFile[], { matches = [], market, splits }: ReadChoices = {}): ParseResult {
  const read: Table[] = [];
  for (const { name: file, sources } of files) {
    const found = tablesOf(sources, matches.find((match) => match.file === file));
    if (typeof found === 'string') {
      const unmatched = found === NO_ROWS ? unmatchedIn(file, sources) : undefined;
      return { ok: false, error: found, file, ...(unmatched ? { unmatched } : {}) };
    }
    read.push(...found.map((table) => ({ ...table, file, history: table.history && { ...table.history, file } })));
  }
  const several = files.length > 1;
  const newest = newestStatement(read);
  if (!newest) return count(read, several, market, splits);

  // Trades replace an undated holding only where they add up to it exactly; a transfer would not.
  const holding = count([newest.held], several, market, splits);
  const traded = newest.history.length ? count(newest.history, several, market, splits) : null;
  const names = holding.ok ? byName(holding.rows) : new Map<string, ImportRow[]>();
  const dated = new Map([...(traded?.ok ? byName(traded.rows) : [])].filter(([symbol, lots]) => names.has(symbol) && addsUp(lots, names.get(symbol)!, newest.held.until, splits)));
  const result = count(read.filter((table) => !table.statement || table === newest.held), several, market, splits, dated);
  if (!result.ok) return result;
  if (traded?.ok) {
    if (result.tradeCount === undefined) result.tradeCount = traded.tradeCount;
    else delete result.tradeCount;
    // The statement's sales are in its trades, not in its list. They count only where the trades come to what is held.
    const holds = byName(traded.rows);
    const agrees = (symbol: string) => (names.has(symbol) ? dated.has(symbol) : !holds.has(symbol));
    const apart = traded.sales.flatMap(({ symbol }) => (agrees(symbol) ? [] : [symbol]));
    result.sales.push(...traded.sales.filter(({ symbol }) => agrees(symbol)));
    result.unmatchedSales = [...new Set([...result.unmatchedSales, ...traded.unmatchedSales])];
    result.unkeptSales = [...new Set([...result.unkeptSales, ...traded.unkeptSales, ...apart])];
    // A sale with no purchase rests on nothing the statement's list could disagree with.
    result.salesWithNoPurchase = [...result.salesWithNoPurchase, ...traded.salesWithNoPurchase].filter(({ symbol }) => !result.unkeptSales.includes(symbol));
  }
  const undated = [...names.keys()].filter((symbol) => !dated.has(symbol));
  if (dated.size) {
    const how = 'Purchase dates and prices are from your trades, with sales taken off your oldest buys first.';
    result.notes.push(how);
    result.explains.push(how);
  }
  if (undated.length) result.notes.push(`There is no purchase date for ${undated.join(', ')}, as the trades and the holding show different quantities.`);
  return result;
}

/** Lots of one share bought on one day at one price are one lot, as the book stores them. */
export function mergeLots(lots: ImportRow[]): ImportRow[] {
  const merged = new Map<string, ImportRow>();
  for (const lot of lots) {
    const id = lotKey(lot.symbol, lot.purchaseDate, lot.averageBuyPrice);
    const same = merged.get(id);
    merged.set(id, same
      ? { ...same, quantity: round(same.quantity + lot.quantity), brokerageFee: round(same.brokerageFee + lot.brokerageFee) }
      : lot);
  }
  return [...merged.values()];
}

/** Works out what is left from the trades and lists in these tables. `dated` has the lots that stand in for a statement's undated holding. */
function count(tables: Table[], several: boolean, market?: Market, splits?: SplitHistory, dated?: Map<string, ImportRow[]>): ParseResult {
  if (!tables.length) return { ok: false, error: `${several ? 'These files have' : 'This file has'} the right columns but no trades in ${several ? 'them' : 'it'}.` };
  const problem = clash(tables);
  if (problem) return { ok: false, error: problem };
  // A buy and sell list with no date column: said once above the rows, not as a fault on every line.
  const dateless = tables.find(({ columns }) => columns.side !== undefined && columns.date === undefined);
  if (several && dateless) return { ok: false, error: 'It has no dates, so choose it on its own.', file: dateless.file };
  const undated = !!dateless;

  const brokers = new Set(tables.map((table) => table.broker));
  const broker = brokers.size > 1 ? 'several' : tables[0].broker;
  const place = ({ file, sheet }: Table) => ({
    ...(several && file ? { file } : {}),
    ...(sheet && tables.filter((table) => table.file === file).length > 1 ? { sheet } : {}),
  });
  const issues: ImportIssue[] = [];
  const notes: string[] = [];
  const explains: string[] = [];
  /** A note with nothing in it to check. */
  const explain = (note: string) => {
    notes.push(note);
    explains.push(note);
  };
  const broken = new Set<string>();
  const trades: Trade[] = [];
  const isHistory = tables.some(isTrades);
  // Dividends, reinvested dividends and the like, by share, so a holding that comes out short can be explained.
  const skipped = new Map<string, number>();
  const placeless = new Set<string>();
  const otherFee = new Set<string>();

  for (const table of tables) {
    const { columns, broker: source } = table;
    const report = (issue: ImportIssue) => issues.push({ ...issue, ...place(table) });
    for (const { line, cells, why } of table.rows) {
      const cell = (column: Column) => (columns[column] === undefined ? '' : (cells[columns[column]!] ?? ''));
      // Stake can write the name after the code (VAS - Vanguard Australian Shares).
      // Interactive Brokers writes a share class with a space (BRK B); the quote source uses a hyphen.
      const code = normaliseSymbol(cell('symbol').replace(/^([A-Z0-9.]+) - .+$/, '$1').replace(/^([A-Z]+) ([A-Z])$/, '$1-$2'));
      if (!code) continue;

      const status = cell('status').toLowerCase();
      if (status && status !== 'confirmed') {
        report({ line, symbol: code, reason: `This ${code} trade is not marked Confirmed, so it is not counted.` });
        continue;
      }

      const side = cell('side').toLowerCase();
      const quantity = amount(cell('quantity'));
      let sell = quantity < 0;
      if (columns.side !== undefined) {
        if (/^(s|sell|sold)\b/.test(side)) sell = true;
        else if (/^(b|buy|bought)\b/.test(side)) sell = false;
        // Sharesight lists shares from a reinvested dividend, and those held before its records start, with what they cost.
        else if (/^(reinvestment|opening balance)$/.test(side) && quantity > 0 && amount(cell('price')) > 0) sell = false;
        else {
          const what = `${code} (${cell('side').slice(0, 30) || 'blank'})`;
          skipped.set(what, (skipped.get(what) ?? 0) + 1);
          continue;
        }
      }

      const assetClass = cell('assetClass').toLowerCase();
      if (assetClass && !['stk', 'stocks', 'shares', 'equity', 'etf'].includes(assetClass)) {
        report({ line, symbol: code, reason: 'Lyra imports shares only, not options, futures or currency.' });
        continue;
      }

      const currency = cell('currency').toUpperCase();
      const listed = cell('market').toUpperCase();
      const unsaid = source !== 'commsec' && !table.asx && !currency && !listed && !code.includes('.');
      const asx = source === 'commsec' || !!table.asx || currency === 'AUD' || /^(ASX|AUS|XASX)$/.test(listed) || (unsaid && market === 'ASX');
      if (currency && currency !== 'AUD' && currency !== 'USD') {
        report({ line, symbol: code, reason: `Lyra covers US and ASX listings, not ${currency} ones.` });
        continue;
      }
      const symbol = asx && !code.endsWith('.AX') ? `${code}.AX` : code;
      if (unsaid) placeless.add(symbol);

      const date = columns.date === undefined ? null : tradeDay(cell('date'), source, symbol.endsWith('.AX'));
      // Stake, CMC Invest and Superhero list the GST on the fee in a column of its own.
      const charged = round(Math.abs(amount(cell('fee')) || 0) + (table.gstApart ? Math.abs(amount(cell('gst')) || 0) : 0));
      // A fee in another currency than the share cannot be added to its cost.
      const feeIn = cell('feeCurrency').toUpperCase() || (table.feesIn ?? '');
      const fee = currency && feeIn && feeIn !== currency ? 0 : charged;
      if (fee !== charged) otherFee.add(symbol);
      // CommSec lists an average price rounded to three places. What the trade came to, less its brokerage, says it exactly.
      const quoted = amount(cell('price'));
      const net = source === 'commsec' ? amount(cell('net')) : Number.NaN;
      const paid = round((sell ? net + fee : net - fee) / Math.abs(quantity));
      const row: ImportRow = {
        symbol,
        quantity: Math.abs(quantity),
        averageBuyPrice: Math.abs(paid - quoted) <= 0.0005 + 1e-9 ? paid : quoted,
        brokerageFee: fee,
        ...(date ? { purchaseDate: date } : {}),
      };
      const unreadFee = [cell('fee'), table.gstApart ? cell('gst') : ''].some((text) => /\d/.test(text) && Number.isNaN(amount(text)));
      const problem = why ?? (!sell && quantity < 0 ? 'A buy in it has a negative quantity.' : undefined) ?? (isTrades(table) && columns.date !== undefined && !date ? 'The date is not readable.'
        : unreadFee ? 'The brokerage is not readable.' : rowProblem(row));
      if (/[1-9]/.test(cell('reversal'))) {
        report({ line, symbol, reason: `This ${symbol} trade is marked as reversed, so ${symbol} is left out for you to add by hand.` });
        broken.add(symbol);
        continue;
      }
      if (problem) {
        report({ line, symbol, reason: `${problem} ${symbol} is left out so it is not half counted.` });
        broken.add(symbol);
        continue;
      }
      // CommSec's ledger writes a trade's confirmation number with a C before it.
      trades.push({ ...row, sell, line, id: source === 'commsec' ? cell('id').replace(/^C(?=\d)/, '') : cell('id'), table });
    }
  }

  // One trade number on two different trades: the file, or two of the files, contradict each other, and which row is
  // right is not guessed. Inside one table every figure must agree. CommSec's files round a price differently from each
  // other and may date a trade by another day, so between two of them it is the share, the side and the quantity.
  const sameTrade = (a: Trade, b: Trade) => {
    if (a.symbol !== b.symbol || a.sell !== b.sell || a.quantity !== b.quantity) return false;
    const priced = a.purchaseDate === b.purchaseDate && a.averageBuyPrice === b.averageBuyPrice;
    return a.table === b.table ? priced && a.brokerageFee === b.brokerageFee : priced || a.table.broker === 'commsec';
  };
  const numbers = new Map<string, Trade[]>();
  for (const trade of trades) {
    if (trade.id === '') continue;
    const number = `${trade.table.broker}|${trade.id}`;
    const under = numbers.get(number);
    if (under) under.push(trade);
    else numbers.set(number, [trade]);
  }
  // Every row under the number is named, the ones that agree with each other too.
  const conflicting = [...numbers.values()].filter((under) => under.some((row, i) => under.slice(i + 1).some((other) => !sameTrade(row, other)))).flat();
  for (const { line, table, symbol, id } of conflicting) {
    broken.add(symbol);
    issues.push({ line, ...place(table), symbol, reason: `Trade number ${id} is on two different trades, so ${symbol} is left out for you to add by hand.` });
  }

  // Files that overlap list the same trade in each. Two equal rows with no number in one file are two trades; under
  // one trade number they are one trade listed twice, and the review says so.
  const counted = new Set<string>();
  const inFile = new Map<string, number>();
  const listedAgain = new Map<string, { trade: Trade; times: number }>();
  let repeats = 0;
  const once = trades.filter((row) => {
    const { table, id, symbol, sell, purchaseDate, quantity, averageBuyPrice } = row;
    // CommSec numbers a trade the same in each of its files, so the number says which trade it is. Its files do not
    // write the price to the same number of places, and are not known to date a trade by the same day.
    const numbered = table.broker === 'commsec' && id !== '';
    const trade = JSON.stringify([table.broker, id, symbol, sell, numbered ? null : purchaseDate, quantity, numbered ? null : averageBuyPrice]);
    const here = `${table.file}|${trade}`;
    const nth = (inFile.get(here) ?? 0) + 1;
    inFile.set(here, nth);
    if (id !== '' && nth > 1) {
      listedAgain.set(here, { trade: row, times: nth });
      return false;
    }
    if (counted.has(`${nth}|${trade}`)) {
      repeats += 1;
      return false;
    }
    counted.add(`${nth}|${trade}`);
    return true;
  });

  // Sales come off the oldest buys; on one day the buy is counted first. The sales of one day go smallest first, not
  // in the order of the rows, so each uses the same purchases however a file lists them. What is left is the same.
  const inTurn = (a: Trade, b: Trade) => (a.sell && b.sell ? a.quantity - b.quantity || a.averageBuyPrice - b.averageBuyPrice : 0);
  once.sort((a, b) => (a.purchaseDate ?? '').localeCompare(b.purchaseDate ?? '') || Number(a.sell) - Number(b.sell) || inTurn(a, b) || a.line - b.line);
  const lots = new Map<string, ImportRow[]>();
  const soldNames = new Set<string>();
  const sales: FileSale[] = [];
  const unmatchedSales = new Set<string>();
  const unkeptSales = new Set<string>();
  // A trade of theirs could not be read or was reversed, so which of their sales stand is not known.
  const faulty = new Set(broken);
  for (const { sell, line, id, table, ...trade } of once) {
    const held = lots.get(trade.symbol) ?? [];
    lots.set(trade.symbol, held);
    if (!sell) {
      const standIn = table.statement && !isTrades(table) ? dated?.get(trade.symbol) : undefined;
      held.push(...(standIn ?? [trade]).map((lot) => ({ ...lot })));
      continue;
    }
    soldNames.add(trade.symbol);
    const pieces: FileSale['pieces'] = [];
    if (!trade.purchaseDate || faulty.has(trade.symbol) || (placeless.has(trade.symbol) && !market)) unkeptSales.add(trade.symbol);
    else {
      sales.push({
        symbol: trade.symbol,
        currency: tradeCurrency(trade.symbol),
        soldOn: trade.purchaseDate,
        shares: trade.quantity,
        price: trade.averageBuyPrice,
        fee: trade.brokerageFee,
        tradeNumber: id && table.broker !== 'unknown' ? `${table.broker}:${id}` : null,
        pieces,
      });
    }
    let left = trade.quantity;
    while (left > TINY && held.length) {
      const oldest = held[0];
      // The sale is in the shares of its own day; the lot stays in the shares it was bought in.
      const each = sharesEach(oldest, trade.purchaseDate, splits);
      if (each === null) break;
      const had = oldest.quantity * each;
      const taken = Math.min(had, left);
      const feeLeft = round(oldest.brokerageFee * (1 - taken / had));
      pieces.push({ shares: taken, boughtOn: oldest.purchaseDate ?? null, cost: (taken / each) * oldest.averageBuyPrice + oldest.brokerageFee - feeLeft });
      oldest.brokerageFee = feeLeft;
      oldest.quantity -= taken / each;
      left -= taken;
      if (oldest.quantity * each <= TINY) held.shift();
    }
    if (left > TINY && held.length && !broken.has(trade.symbol)) {
      broken.add(trade.symbol);
      issues.push({
        line,
        ...place(table),
        symbol: trade.symbol,
        reason: `${trade.symbol} split between your buy and this sale, and the file does not show which shares it counts, so add it by hand.`,
      });
    }
    if (left > TINY && !broken.has(trade.symbol)) {
      broken.add(trade.symbol);
      if (!unkeptSales.has(trade.symbol)) unmatchedSales.add(trade.symbol);
      issues.push({
        line,
        ...place(table),
        symbol: trade.symbol,
        reason: undated
          ? `This file has no dates, so the order of your ${trade.symbol} trades cannot be worked out. Export a file with a date column.`
          : several
            ? `These files sell more ${trade.symbol} than they show bought, so add the earlier ones.`
            : `The file sells more ${trade.symbol} than it shows bought. Export a longer date range, or choose the earlier files with it.`,
      });
    }
  }

  const rows = mergeLots([...lots].flatMap(([symbol, held]) => (broken.has(symbol) ? [] : held.map((lot) => ({ ...lot, quantity: round(lot.quantity) })))));
  if (rows.length > MAX_IMPORT_ROWS) return { ok: false, error: `That is more than ${MAX_IMPORT_ROWS} lots. Export fewer names at a time.` };

  if (isHistory) explain(`Only the trades in ${several ? 'these files' : 'this file'} are counted. Check each quantity against your broker before saving.`);
  const days = once.flatMap(({ purchaseDate }) => purchaseDate ?? []);
  if (isHistory && days.length) explain(`The trades run from ${longDate(days[0])} to ${longDate(days[days.length - 1])}.`);
  if (repeats) explain(`${repeats} trade${repeats === 1 ? ' that was' : 's that were'} in more than one file ${repeats === 1 ? 'is' : 'are'} counted once.`);
  for (const { sheet, others } of tables) if (others?.length) notes.push(`Only the ${sheet} sheet is read, and not ${others.join(' or ')}.`);
  // A share left out for another reason is not said to be counted.
  const listed = [...listedAgain.values()].filter(({ trade }) => !broken.has(trade.symbol));
  for (const { trade, times } of listed.slice(0, MAX_LISTED_AGAIN_SHOWN)) {
    const what = `${trade.quantity} ${trade.symbol} ${trade.sell ? 'sold' : 'bought'}${trade.purchaseDate ? ` on ${longDate(trade.purchaseDate)}` : ''}`;
    notes.push(`Trade ${trade.id} is listed ${times === 2 ? 'twice' : `${times} times`} in ${place(trade.table).file ?? 'this file'}, so it is counted once: ${what}.`);
  }
  if (listed.length > MAX_LISTED_AGAIN_SHOWN) {
    const more = listed.length - MAX_LISTED_AGAIN_SHOWN;
    notes.push(`${more} more trade${more === 1 ? ' is' : 's are'} listed more than once in one file and counted once.`);
  }
  if (listed.length) notes.push('If your broker put one number on two equal trades, add the second by hand.');
  if (tables.some(({ pdf }) => pdf)) notes.push('A PDF can be misread, so check every row against it before saving.');
  const feeless = tables.filter((table) => isTrades(table) && (table.noFee || table.columns.fee === undefined));
  if (feeless.length) {
    const which = several ? 'One of these files' : feeless.length < tables.length ? 'One sheet of this file' : 'This file';
    notes.push(`${which} does not list brokerage, so it is not in the cost.`);
  }
  const unnamed = tables.flatMap((table) => (table.unnamed ?? []).map((row) => ({ ...row, file: place(table).file ?? 'the file' })));
  for (const { line, text, file } of unnamed.slice(0, MAX_UNNAMED_SHOWN)) {
    notes.push(`Line ${line} of ${file} does not say which share was reversed or corrected, so check your shares against CommSec: ${text}.`);
  }
  if (unnamed.length > MAX_UNNAMED_SHOWN) {
    const more = unnamed.length - MAX_UNNAMED_SHOWN;
    notes.push(`${more} more line${more === 1 ? '' : 's'} like it ${more === 1 ? 'does' : 'do'} not name a share.`);
  }
  if (undated) notes.push('This file has no date column; rows are imported without a trade date.');
  if (soldNames.size) explain(undated ? 'Sales are taken off your buys in the order the file lists them.' : 'Sales are taken off your oldest buys first.');
  const otherCurrency = [...otherFee].filter((symbol) => rows.some((row) => row.symbol === symbol));
  if (otherCurrency.length) notes.push(`The brokerage on ${otherCurrency.join(', ')} is in another currency than the share, or the file does not say which, so it is not in the cost.`);
  if (skipped.size) {
    const named = [...skipped].slice(0, MAX_SKIPPED_SHOWN).map(([what, times]) => (times > 1 ? `${what} x ${times}` : what));
    const more = skipped.size > MAX_SKIPPED_SHOWN ? ` and ${skipped.size - MAX_SKIPPED_SHOWN} more` : '';
    notes.push(`Not counted, as they are not a buy or a sell: ${named.join(', ')}${more}.`);
  }
  const undatedNames = [...byName(rows)].filter(([, held]) => held.some((lot) => !lot.purchaseDate)).map(([symbol]) => symbol);
  // Without a sale the count does not rest on a split, and every screen checks for one itself.
  const unread = [...soldNames].filter((symbol) => splits?.[symbol] === null && !broken.has(symbol));
  if (unread.length) notes.push(`Share splits could not be checked for ${unread.join(', ')}, so check the quantity against your broker.`);
  const splitUndated = undatedNames.filter((symbol) => lotSplit(rows.find((lot) => lot.symbol === symbol && !lot.purchaseDate)!, splits));
  if (splitUndated.length) notes.push(`${splitUndated.join(', ')} ${splitUndated.length === 1 ? 'has' : 'have'} split in the past, so use Correct to add the date you bought, or Lyra may show no value.`);
  // A share sold out of has no row, and its sales need the exchange as much.
  const unplaced = [...placeless].filter((symbol) => rows.some((row) => row.symbol === symbol) || (soldNames.has(symbol) && !broken.has(symbol)));
  if (unplaced.length && !market) notes.push('The file does not say which exchange each code is on. Check the codes before saving.');
  // For a share left out, or one whose splits could not be read, the purchases matched may not be the ones sold.
  const sure = ({ symbol }: FileSale) => !broken.has(symbol) && splits?.[symbol] !== null;
  for (const sale of sales) if (!sure(sale) && !unmatchedSales.has(sale.symbol)) unkeptSales.add(sale.symbol);
  // A share of which another sale could not be kept is left whole: one of its sales saved and one not would read as all of them.
  const salesWithNoPurchase = sales.filter(({ symbol }) => unmatchedSales.has(symbol) && !unkeptSales.has(symbol)).map((sale) => ({ ...sale, pieces: [] }));
  return { ok: true, broker, rows, issues, notes, explains, traded: [...lots.keys()], sales: sales.filter(sure), unmatchedSales: [...unmatchedSales], salesWithNoPurchase, unkeptSales: [...unkeptSales], ...(isHistory ? { tradeCount: once.filter(({ table }) => isTrades(table)).length } : {}), ...(unplaced.length ? { unplaced } : {}) };
}

export type IfHeld = 'skip' | 'replace';

/** The device book keeps one holding per name, so lots are combined. A date survives only if they share it. */
function oneEach(rows: ImportRow[], splits?: SplitHistory): ImportRow[] {
  return [...byName(rows).values()].map((bought) => {
    if (bought.length === 1) return bought[0];
    // Lots from either side of a split are only added together in the same shares.
    const lots = bought.map((lot) => lotToday(lot, splits));
    const quantity = round(lots.reduce((sum, lot) => sum + lot.quantity, 0));
    const { purchaseDate } = lots[0];
    return {
      symbol: lots[0].symbol,
      quantity,
      averageBuyPrice: round(lots.reduce((sum, lot) => sum + lot.quantity * lot.averageBuyPrice, 0) / quantity),
      brokerageFee: round(lots.reduce((sum, lot) => sum + lot.brokerageFee, 0)),
      ...(purchaseDate && lots.every((lot) => lot.purchaseDate === purchaseDate) ? { purchaseDate } : {}),
    };
  });
}

/**
 * The device book plus confirmed rows. A name already held is left alone (so importing twice, or
 * after typing some in, never doubles it) unless the person chose to replace it. Their notes stay.
 */
export function mergeImported(
  existing: LocalHolding[],
  rows: ImportRow[],
  replace: string[],
  splits?: SplitHistory,
): { holdings: LocalHolding[]; added: number; held: string[] } {
  const owned = new Set(existing.map((h) => normaliseSymbol(h.symbol)));
  const held = [...new Set(rows.map((r) => r.symbol).filter((s) => owned.has(s)))];
  const replaced = new Set(held.filter((symbol) => replace.includes(symbol)));
  const notes = new Map(existing.map((h) => [normaliseSymbol(h.symbol), h.notes]));
  const adding = oneEach(rows.filter((r) => !owned.has(r.symbol) || replaced.has(r.symbol)), splits).map((row) => {
    const note = notes.get(row.symbol);
    return note ? { ...row, notes: note } : row;
  });
  const kept = existing.filter((h) => !replaced.has(normaliseSymbol(h.symbol)));
  return { holdings: [...kept, ...adding], added: adding.length, held };
}

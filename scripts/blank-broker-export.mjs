#!/usr/bin/env node
/**
 * Makes a copy of a broker's export that can be shown to someone else.
 *
 * Lyra's broker readers are tested on made-up files only, because a real export holds private details. This is
 * run by the person whose export it is, on their own computer. It needs Node and nothing else: it is one file,
 * it opens no connection, and it never writes to the file it was given.
 *
 * What it does with a cell is decided by what the cell is known to be. A share code, a day, a currency, and a
 * word like Buy are kept. A figure is swapped for a made-up one. Everything else is blanked, so a column this
 * script does not know is blanked too.
 *
 * The figures are not the real ones multiplied by something, which could be undone. Each share's trades are made
 * up afresh so that they use up the same purchases the real ones did, and each total is worked out again from the
 * made-up figures by the sum that gave the real one. A total no sum explains is blanked.
 */
import { randomInt } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, inflateRawSync } from 'node:zlib';

/** Not a share code, a number or a word any reader looks for. */
export const BLANK = '(blanked)';

const MAX_FILE = 20_000_000;
const MAX_UNZIPPED = 60_000_000;

/** A reason written for the person running it. */
export class BlankError extends Error {}

// ---------------------------------------------------------------- what a cell can be

const key = (name = '') => name.replace(/\s*\(aud\)\s*$/i, '').toLowerCase().replace(/[^a-z]/g, '');

const SYMBOL = ['symbol', 'ticker', 'stockcode', 'securitycode', 'asxcode', 'instrumentcode', 'code', 'security'];
const QUANTITY = ['quantity', 'qty', 'units', 'volume', 'availunits'];
const PRICE = ['unitprice', 'tradeprice', 'tprice', 'averageprice', 'avgprice', 'averagetransactedprice', 'costprice', 'costbasisprice', 'price', 'purchase'];
const DATE = ['tradedate', 'contractdate', 'datetime', 'opendatetime', 'date', 'transactiondate', 'datecompleted'];
const SIDE = ['buysell', 'side', 'type', 'action', 'activity', 'transactiontype', 'tradetype'];
const FEE = ['brokerage', 'brokerageincgst', 'brokeragegst', 'ibcommission', 'commfee', 'commission', 'fees', 'fee', 'brokeragefee', 'transactionfee'];

const DATES = new Set([...DATE, 'settlementdate', 'settledate', 'asatdate', 'datecreated', 'ordertime', 'filltime', 'filledtime', 'placedtime', 'paymentdate']);
const WORDS_IN = new Set([
  ...SIDE, 'ordertype', 'status', 'confirmationstatus', 'timeinforce', 'session', 'levelofdetail', 'datadiscriminator', 'assetclass', 'assetcategory',
  'currency', 'currencyprimary', 'instrumentcurrency', 'pricecurrency', 'brokeragecurrency', 'ibcommissioncurrency',
  'market', 'markets', 'marketcode', 'exchange', 'listingexchange', 'transactionmethod',
]);
const IDS = new Set(['confirmationnumber', 'confirmationno', 'contractnote', 'contract', 'tradeidentifier', 'tradeid', 'ibexecid', 'ordernumber', 'order', 'reference', 'reverseconfirmationnumber']);
/** Figures worked out from the shares, the price and the costs. */
const WORKED_OUT = new Set([
  'tradevalue', 'value', 'consideration', 'grossamount', 'amount', 'netamount', 'netproceeds', 'totalvalue', 'total', 'settlvalue', 'proceeds', 'costbasis', 'basis',
  'mktvalue', 'profitloss', 'chgvalue', 'unrealizedpl', 'realizedpl', 'mtmpl', 'orderamount', 'fillamount',
]);
/** Figures that stand on their own: another price, a rate, a small charge. */
const OTHER_PRICE = new Set(['last', 'closeprice', 'cprice', 'markprice']);
const RATE = new Set(['exchrate', 'exchangerate', 'audusdrate', 'fxrate']);
const CHARGE = new Set(['tax', 'stampduty', 'applicationfee', 'othercharge', 'discount', ...FEE]);

const WORDS = new Set((
  'b s buy sell bought sold reinvestment dividend dividends split consolidation transfer in out deposit withdrawal interest distribution '
  + 'opening balance market limit stop to lmt mkt moc loc gtc day gtd rth eth confirmed cancelled canceled pending rejected expired filled partially partial '
  + 'execution executions summary lot lots closed order orders trade trades stk stock stocks opt options equity equities etf etfs fut cash fund shares forex and index '
  + 'aud usd nzd gbp eur cad hkd sgd jpy asx aus xasx nasdaq nyse arca amex bats cboe iex nzx us au nz smart total subtotal'
).split(' '));
/** Words a column's name may be made of. A name with any other word in it is blanked, and shown to the person instead. */
const HEADER_WORDS = new Set((
  'date time trade purchase settlement payment transaction completed created as at order placed filled fill report settle qty quantity units unit volume avail average avg '
  + 'price cost base basis per share symbol ticker code stock security securities asx instrument company name description detail details comment comments notes remarks '
  + 'type side buy sell action activity status market markets exchange listing currency aud usd nzd rate exch account number id identifier reference contract note '
  + 'confirmation no reverse brokerage inc gst fee fees commission comm tax stampduty stamp duty application other charge charges discount total value amount net gross '
  + 'proceeds consideration settl mkt profit loss change chg last close t c p l realized unrealized mtm debit credit balance mult multiplier asset category class level of '
  + 'in force allow pre session trigger position opening source counterparty platform audit trail consolidated sec trading portfolio initiated by method transacted '
  + 'dividend dividends field s'
).split(' '));
/** Names written as one word, as Interactive Brokers does. */
const HEADER_KEYS = new Set([
  ...SYMBOL, ...QUANTITY, ...PRICE, ...DATES, ...WORDS_IN, ...IDS, ...WORKED_OUT, ...OTHER_PRICE, ...RATE, ...CHARGE,
  'clientaccountid', 'conid', 'orderreference', 'levelofdetail', 'filledavgprice', 'markprice', 'asxcode',
]);

/** Words a title, a sheet or a line outside the table may hold. No word here is a common surname. */
const TITLES = new Set((
  'transaction transactions statement report type investment activity account number name holdings as at from to period australian aus us wall st equities '
  + 'shares combined asx nasdaq nyse arca contract note history client id for date created all trades summary confirmations total totals'
).split(' '));
/** Words in the Details of CommSec's cash ledger. */
const LEDGER_WORDS = new Set((
  'direct credit transfer tsfer dividend distribution interest deposit withdrawal bpay cheque reversal reverse reversed cancel cancelled correction corrected '
  + 'adjustment adjusted amended refund void drp of for buy sell bought sold sale b s'
).split(' '));
const LEDGER_UNDONE = /revers|cancel|correct|adjust|amend|refund|void/i;

const tokens = (text) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** A letter or a number outside A to Z and 0 to 9. No list of words here has one, so it is always part of something unknown. */
const OTHER_LETTER = /(?![A-Za-z0-9])[\p{L}\p{M}\p{N}]/u;
const allIn = (text, words) => !OTHER_LETTER.test(text) && tokens(text).length > 0 && tokens(text).every((word) => words.has(word));
const nothing = (text) => /^[\s-]*$/.test(text);

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]{0,6}';
const DAY = `(?:\\d{4}-\\d{2}-\\d{2}|(?:19|20)\\d{6}|\\d{1,2}/\\d{1,2}/\\d{4}|\\d{1,2}[ -]${MONTH}[ -]\\d{4}|${MONTH} \\d{1,2}, \\d{4})`;
const DAY_ONLY = new RegExp(`^${DAY}$`, 'i');
const DAY_TIME = new RegExp(`^(${DAY})([T ;,]+)(\\d{1,2}:\\d{2}(?::\\d{2})?(?:\\.\\d+)?|\\d{6})(\\s*(?:[ap]m)?\\s*(?:\\(?(?:UTC|GMT|[ECMP][SD]?T|AE[SD]T)\\)?|Z|[+-]\\d{2}:?\\d{2})?)$`, 'i');
const DAYS_ONLY = new RegExp(`^${DAY}(?:\\s*(?:-|to)\\s*${DAY})?$`, 'i');

/** The day as written, with any minutes and seconds made up. The hour stays: it can decide which day a trade was on. */
function keptDate(text) {
  if (DAY_ONLY.test(text)) return text;
  const m = DAY_TIME.exec(text);
  if (!m) return null;
  const [, day, gap, time, zone] = m;
  if (/^[0:.]+$/.test(time)) return text;
  if (/^\d{6}$/.test(time)) return `${day}${gap}${time.slice(0, 2)}3015${zone}`;
  const [clock, fraction] = time.split('.');
  const [hour, , seconds] = clock.split(':');
  return `${day}${gap}${hour}:30${seconds === undefined ? '' : ':15'}${fraction === undefined ? '' : `.${'0'.repeat(fraction.length)}`}${zone}`;
}

/** A day that sorts, as the readers put trades in order. */
function sortable(text) {
  const pad = (n) => String(n).padStart(2, '0');
  const month = (name) => pad('janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(name.slice(0, 3).toLowerCase()) / 3 + 1);
  let m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(text);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(.*)$/.exec(text))) {
    const monthFirst = /\bE[SD]?T\b/.test(m[4]) || Number(m[2]) > 12;
    return `${m[3]}-${pad(monthFirst ? m[1] : m[2])}-${pad(monthFirst ? m[2] : m[1])}`;
  }
  if ((m = /^(\d{1,2})[ -]([a-z]{3})[a-z]*[ -](\d{4})/i.exec(text))) return `${m[3]}-${month(m[2])}-${pad(m[1])}`;
  if ((m = /^([a-z]{3})[a-z]* (\d{1,2}), (\d{4})/i.exec(text))) return `${m[3]}-${month(m[1])}-${pad(m[2])}`;
  return '';
}

/** A share code, or an option's. An account number is longer than any code, so it does not pass. */
const isCode = (text) => /^(?=.*[A-Z])[A-Z0-9]{1,6}(?:[. :-][A-Z]{1,5})?$/.test(text) || /^\d{3,4}$/.test(text) || /^[A-Z]{1,6}\s+\d{6}[CP]\d{8}$/.test(text);
function keptCode(text) {
  if (isCode(text) || /^total$/i.test(text)) return text;
  // Stake can write the name after the code.
  const m = /^([A-Z0-9.]+) - ./.exec(text);
  return m && isCode(m[1]) ? `${m[1]} - ${BLANK}` : null;
}

/** A figure and how it was written, or null. Letters beside it must be a currency's. */
function figure(text) {
  const m = /^([^\d.]*)(\d[\d,]*(?:\.\d*)?|\.\d+)([^\d]*)$/.exec(text.trim());
  if (!m) return null;
  const [, before, digits, after] = m;
  if (!/^[\s$(+@-]*(?:A\$|US\$|AUD|USD|NZD)?[\s$(+-]*$/.test(before) || !/^[\s)%-]*(?:AUD|USD|NZD)?\s*$/.test(after)) return null;
  const size = Number(digits.replace(/,/g, ''));
  const minus = /[-(]/.test(before);
  return { value: minus ? -size : size, size, before, after, decimals: (digits.split('.')[1] ?? '').length, commas: digits.includes(',') };
}

// ---------------------------------------------------------------- made-up figures

const tidy = (value, places = 8) => Number(value.toFixed(places));
const near = (a, b, slack) => Math.abs(a - b) <= slack;

/** Every made-up choice in one run. `pick(from, below)` gives a whole number, so a test can choose them. */
class Invented {
  constructor(pick) {
    this.pick = pick;
    this.prices = new Map();
    this.bases = new Map();
    this.rates = new Map();
    this.ids = new Map();
    this.used = new Set();
    this.nextId = pick(100, 900);
  }

  /** A figure between two others with this many places, never the real one. */
  between(low, high, places, real) {
    const unit = 10 ** places;
    for (let tries = 0; tries < 50; tries += 1) {
      const value = this.pick(Math.ceil(low * unit), Math.floor(high * unit) + 1) / unit;
      if (value !== real) return value;
    }
    throw new BlankError('Could not make up a figure. Run it again.');
  }

  /** One made-up price for a share on a day at a price, so a trade listed twice still agrees with itself. */
  price(symbol, day, real, places) {
    const id = `${symbol}|${day}|${real}`;
    if (this.prices.has(id)) return this.prices.get(id);
    if (!this.bases.has(symbol)) this.bases.set(symbol, this.pick(20, 180));
    const base = this.bases.get(symbol);
    let value;
    do value = this.between(base * 0.8, base * 1.25, Math.min(places, 6), real);
    while (this.used.has(`${symbol}|${value}`) && this.pick(0, 200) > 0);
    this.used.add(`${symbol}|${value}`);
    this.prices.set(id, value);
    return value;
  }

  /** One made-up rate for a real one, so two sheets that list one trade agree. */
  rate(real, places) {
    if (!this.rates.has(real)) this.rates.set(real, real === 1 ? 1 : this.between(0.55, 1.65, places, real));
    return this.rates.get(real);
  }

  /** One small charge on a trade, the same wherever that trade is listed. */
  charge(kept, slot, real, places) {
    if (!real) return 0;
    const id = `${slot}|${real}`;
    if (!kept.has(id)) kept.set(id, this.between(2, 29, places, real));
    return kept.get(id);
  }

  /** A trade number of the same shape. The same real number always gives the same made-up one. */
  id(text) {
    if (nothing(text) || /^0+$/.test(text)) return text;
    const runs = text.match(/\d+/g) ?? [];
    const longest = runs.reduce((a, b) => (b.length > a.length ? b : a), '');
    const known = longest.length >= 5 ? longest : text;
    if (!this.ids.has(known)) {
      const next = String((this.nextId += 1));
      this.ids.set(known, longest.length > next.length ? `1${next.padStart(longest.length - 1, '0')}` : next);
    }
    const made = this.ids.get(known);
    let put = false;
    const shaped = text.replace(/[0-9]+|[\p{L}\p{M}\p{N}]+?(?=[0-9]|[^\p{L}\p{M}\p{N}]|$)/gu, (run) => {
      if (/^\d/.test(run)) {
        if (run !== longest || put) return '0'.repeat(run.length);
        put = true;
        return made;
      }
      // One letter is a mark such as the N of an order. Beside a space it may be an initial.
      return /^[A-Za-z]$/.test(run) && !/\s/.test(text) ? run : 'X'.repeat(run.length);
    });
    return put ? shaped : `X${made}`;
  }
}

/** Puts a figure back the way the real one was written. */
function written(shape, value, { places, fixed }) {
  const size = Math.abs(value);
  let digits = fixed ? size.toFixed(places) : String(tidy(size, places));
  if (shape.commas || shape.columnCommas) digits = digits.replace(/^\d+/, (whole) => whole.replace(/\B(?=(\d{3})+$)/g, ','));
  let before = shape.before;
  let after = shape.after;
  if (value < 0 && !/[-(]/.test(before)) before = `-${before}`;
  if (value >= 0 && shape.value < 0) {
    before = before.replace(/[-(]/, '');
    after = after.replace(')', '');
  }
  return `${before}${digits}${after}`;
}

/**
 * Makes up the quantities of one share's trades. The sales come off the oldest buys, as the readers count them, and
 * each made-up sale uses up the same buys whole, the same one in part, or sells more than there is, as the real one did.
 */
function inventQuantities(trades, invented) {
  const places = Math.min(8, Math.max(0, ...trades.map(({ q }) => (String(tidy(q)).split('.')[1] ?? '').length)));
  const unit = 10 ** places;
  const turn = [...trades].sort((a, b) => a.day.localeCompare(b.day) || Number(a.sell) - Number(b.sell) || (a.sell && b.sell ? a.q - b.q || a.p - b.p : 0) || a.nth - b.nth);
  for (let scale = 1; scale <= 1e6; scale *= 10) {
    const lots = [];
    const made = new Map();
    let fits = true;
    for (const trade of turn) {
      const real = Math.round(trade.q * unit);
      let size = 0;
      if (!trade.sell) {
        do size = invented.pick(100 * unit, 900 * unit) * scale; while (size === real);
        lots.push({ q: trade.q, size });
      } else {
        let left = trade.q;
        while (left > 5e-7 && lots.length) {
          const [lot] = lots;
          if (left >= lot.q - 5e-7) {
            left -= lot.q;
            size += lot.size;
            lots.shift();
          } else {
            const most = Math.floor(lot.size * 0.35);
            const part = most >= 2 ? invented.pick(Math.max(1, Math.floor(lot.size * 0.05)), most) : 0;
            if (!part) fits = false;
            lot.q -= left;
            lot.size -= part;
            size += part;
            left = 0;
          }
        }
        if (left > 5e-7) size += invented.pick(10 * unit, 90 * unit) * scale;
        if (size === real) fits = false;
      }
      made.set(trade, size / unit);
    }
    if (fits && made.size === trades.length) {
      for (const [trade, q] of made) trade.newQ = tidy(q);
      return;
    }
  }
  throw new BlankError('One share has too many part sales to make up. Export a shorter date range and try again.');
}

// ---------------------------------------------------------------- tables

const find = (names, wanted) => wanted.map((name) => names.indexOf(name)).find((at) => at >= 0);
const saysSell = (text) => /^(s|sell|sold)\b/i.test(text);
const saysBuy = (text) => /^(b|buy|bought)\b/i.test(text);

/** The columns the readers use, by name. Null when the line does not name a table of shares. */
function tableColumns(header) {
  const names = header.map(key);
  const orders = names.includes('filledavgprice') ? 'moomoo' : ['symbol', 'side', 'filled', 'totalqty', 'avgprice'].every((name) => names.includes(name)) ? 'webull' : null;
  const held = ['code', 'availunits', 'purchase'].every((name) => names.includes(name));
  const columns = {
    symbol: find(names, SYMBOL),
    quantity: orders === 'moomoo' ? names.indexOf('filledavgprice') : orders ? names.indexOf('filled') : held ? names.indexOf('availunits') : find(names, QUANTITY),
    price: orders === 'moomoo' ? names.indexOf('filledavgprice') : orders ? names.indexOf('avgprice') : held ? names.indexOf('purchase') : find(names, PRICE),
    date: orders ? find(names, ['filltime', 'filledtime', 'ordertime']) : find(names, DATE),
    side: find(names, SIDE),
    fee: orders === 'moomoo' ? names.lastIndexOf('total') : find(names, FEE),
  };
  if (columns.symbol === undefined || columns.quantity === undefined || columns.price === undefined) return null;
  return { names, columns, orders };
}

/** A Buy and Sell column under a name of the file's own: every cell is one, or it has both. */
function sideByCells(table) {
  const { names, columns, rows } = table;
  const cells = (at) => rows.filter(({ cells: line }) => (line[columns.symbol] ?? '').trim()).map(({ cells: line }) => (line[at] ?? '').trim());
  const deal = (text) => (saysBuy(text) || saysSell(text)) && allIn(text, WORDS);
  const order = names.indexOf('ordertype');
  if (order >= 0 && (names.includes('asxcode') || cells(order).some(deal))) return order;
  const open = names.map((_, at) => at).filter((at) => !Object.values(columns).includes(at));
  return open.find((at) => cells(at).length && cells(at).every(deal)) ?? open.find((at) => cells(at).some((text) => deal(text) && saysSell(text)) && cells(at).some((text) => deal(text) && saysBuy(text)));
}

function roleOf(table, at) {
  const { names, columns, orders } = table;
  const name = names[at];
  if (at === columns.symbol) return 'code';
  if (orders === 'moomoo' && at === columns.quantity) return 'filledAt';
  if (at === columns.quantity) return 'quantity';
  if (at === columns.price) return 'price';
  if (at === columns.side) return 'word';
  if (at === columns.fee) return 'fee';
  if (DATES.has(name)) return 'date';
  if (orders === 'moomoo' && name === 'fillqty') return 'part';
  if (orders === 'moomoo' && name === 'fillamount') return 'partWorth';
  if (orders && ['orderqty', 'totalqty'].includes(name)) return 'asked';
  if (orders && ['orderprice', 'price', 'fillprice', 'triggerprice'].includes(name)) return 'nearPrice';
  if (orders === 'moomoo' && /fees$/.test(name)) return 'charge';
  if (WORDS_IN.has(name)) return 'word';
  if (IDS.has(name)) return 'id';
  if (name === 'gst') return 'gst';
  if (['mult', 'multiplier'].includes(name)) return 'mult';
  if (name === 'change') return 'change';
  if (PRICE.includes(name)) return 'nearPrice';
  if (OTHER_PRICE.has(name)) return 'last';
  if (RATE.has(name)) return 'rate';
  if (WORKED_OUT.has(name)) return 'worked';
  if (CHARGE.has(name)) return 'charge';
  return 'blank';
}

const KEPT = { code: 'kept', date: 'kept', word: 'kept', mult: 'kept', blank: 'blanked', id: 'blanked' };

/** The sums that can give a figure in a row, simplest first. Each is worked with the real figures, then the made-up ones. */
const SUMS = (() => {
  const costs = [() => 0, (v) => v.fee, (v) => v.fee + v.gst, (v) => v.fee + v.gst + v.charges, (v) => v.gst];
  const sums = [];
  for (const base of [(v) => v.q * v.p * v.mult, (v) => v.q * v.last * v.mult, (v) => v.asked * v.near]) {
    for (const cost of costs) for (const way of [1, -1]) sums.push((v) => base(v) + way * cost(v));
  }
  sums.push((v) => v.q * (v.last - v.p) * v.mult, (v) => (v.last / v.p - 1) * 100, (v) => v.q * v.change);
  return [...sums, ...sums.slice(0, 10).flatMap((sum) => [(v) => sum(v) * v.rate, (v) => sum(v) / v.rate])];
})();

class Blanker {
  constructor(invented) {
    this.invented = invented;
    /** Text that was taken out. None of it may be in what is written. */
    this.secrets = new Set();
    this.codes = new Set();
    /** The codes that are in the new file, for the person to look through: a surname can look like one. */
    this.keptCodes = new Set();
    /** Column names that were blanked, for the person's own screen. */
    this.newNames = new Set();
    this.columns = [];
    this.unexplained = 0;
    this.trades = [];
  }

  hide(text) {
    if (nothing(text)) return text;
    const plain = text.trim();
    if ((/[a-z]{4}/i.test(plain) || /\d{6}/.test(plain)) && !figure(plain)?.decimals) this.secrets.add(plain);
    return BLANK;
  }

  /** A line outside any table. It is kept whole when every word is a known one, and blanked cell by cell when not. */
  outside(cells) {
    const known = (text) => nothing(text) || allIn(text, TITLES) || DAYS_ONLY.test(text);
    const parts = cells.map((text) => {
      const m = /^([^:]+):(.*)$/s.exec(text);
      return m && allIn(m[1], TITLES) ? { label: `${m[1]}:`, rest: m[2] } : { label: '', rest: text };
    });
    const clean = parts.every(({ rest }) => known(rest.trim()));
    return parts.map(({ label, rest }) => {
      const bare = rest.trim();
      if (nothing(bare) || (clean && known(bare)) || (allIn(bare, TITLES) && !/\d/.test(bare))) return label + rest;
      this.secrets.delete(bare);
      return `${label}${label ? ' ' : ''}${this.hide(rest)}`;
    });
  }

  /** Reads one table's trades, so that quantities can be made up across every table in the file. */
  addTable(table) {
    const { columns, rows } = table;
    if (columns.side === undefined && !table.statement) columns.side = sideByCells(table);
    table.width = Math.max(table.names.length, ...rows.map(({ cells }) => cells.length));
    table.roles = Array.from({ length: table.width }, (_, at) => (table.statement && at < 2 ? 'lead' : roleOf(table, at)));
    const level = table.names.indexOf('levelofdetail') >= 0 ? table.names.indexOf('levelofdetail') : table.names.indexOf('datadiscriminator');
    // The readers count the most detailed level only, or a statement's Order lines.
    const finest = level < 0 ? null : (table.statement ? [/^order/i, /^summary/i] : [/^exec/i, /^order/i, /^lot/i, /^summary/i]).find((kind) => rows.some(({ cells }) => kind.test(cells[level] ?? '')));
    const seen = new Map();
    for (const row of rows) {
      const cell = (column) => (columns[column] === undefined ? '' : (row.cells[columns[column]] ?? '').trim());
      const [amountText, priceText] = table.orders === 'moomoo' ? cell('quantity').split('@') : [cell('quantity'), cell('price')];
      row.q = figure(amountText ?? '');
      row.p = figure(priceText ?? '');
      row.code = isCode(cell('symbol')) || / - /.test(cell('symbol')) ? cell('symbol').split(' - ')[0] : '';
      row.day = sortable(cell('date') || (table.orders ? (row.cells[table.names.indexOf('ordertime')] ?? '').trim() : ''));
      if (row.code && this.isShareLine(table, row, cell)) this.codes.add(row.code);
      // A statement says which lines are its totals.
      row.sum = !!table.statement && row.cells[1] !== 'Data';
      row.coarse = finest ? !finest.test(row.cells[level] ?? '') : false;
      const side = cell('side');
      const opens = /^(reinvestment|opening balance)$/i.test(side) && row.q?.value > 0 && row.p?.value > 0;
      const status = table.names.indexOf('confirmationstatus');
      const stands = status < 0 || /^(confirmed)?$/i.test((row.cells[status] ?? '').trim());
      const traded = columns.side === undefined ? table.statement === 'trades' : saysBuy(side) || saysSell(side) || opens;
      if (!row.code || !row.q?.size || !row.p || !traded || !stands || row.coarse || row.sum) continue;
      const sell = columns.side === undefined ? row.q.value < 0 : saysSell(side);
      const ids = table.names.flatMap((name, at) => (IDS.has(name) && name !== 'reverseconfirmationnumber' ? [(row.cells[at] ?? '').trim()] : [])).filter(Boolean).join('|');
      this.addTrade(row, { code: row.code, day: row.day, sell, q: row.q.size, p: row.p.size, places: row.p.decimals || (table.numbers ? 2 : 0), fee: figure(cell('fee')), ids, seen });
    }
  }

  /**
   * Whether a line is about a share, so that what is in its code column is a code and not somebody's surname: it has
   * a quantity and a price, or one of them beside a day or a word like Buy.
   */
  isShareLine(table, row, cell) {
    if (row.sum) return false;
    if (row.q && row.p) return true;
    const some = row.q || row.p || table.roles.some((role, at) => ['asked', 'nearPrice'].includes(role) && figure(row.cells[at] ?? ''));
    return !!some && (keptDate(cell('date')) !== null || allIn(cell('side'), WORDS));
  }

  /** The same trade on two sheets, or listed twice under one number, is one trade and gets one set of figures. */
  addTrade(row, { seen, ids, ...trade }) {
    const same = JSON.stringify([trade.code, trade.day, trade.sell, trade.q, trade.p, ids]);
    const nth = ids ? 0 : (seen.get(same) ?? 0) + 1;
    seen.set(same, nth);
    const id = `${nth}|${same}`;
    let known = this.trades.find((one) => one.id === id);
    if (!known) this.trades.push(known = { ...trade, id, nth: this.trades.length, fees: new Map() });
    row.trade = known;
  }

  makeUpTrades() {
    for (const code of new Set(this.trades.map((trade) => trade.code))) inventQuantities(this.trades.filter((trade) => trade.code === code), this.invented);
  }

  finishTable(table) {
    const { names, columns, rows, roles } = table;
    const shape = roles.map((_, at) => {
      const all = rows.flatMap(({ cells }) => figure(cells[at] ?? '') ?? []);
      const places = new Set(all.map(({ decimals }) => decimals));
      return { fixed: places.size === 1 && !places.has(0), places: Math.max(0, ...places), commas: all.some(({ commas }) => commas) };
    });
    const done = [];
    let order = null;
    for (const row of rows) {
      const side = (row.cells[columns.side] ?? '').trim();
      // moomoo: a line with no side is part of the order above it.
      const isPart = table.orders === 'moomoo' && !side;
      if (!isPart) order = row;
      const total = row.sum || (!row.code && !isPart);
      row.made = [];
      row.out = this.row(table, row, { shape, total, done, order, isPart });
      if (!total) done.push(row);
    }
    if (table.orders === 'moomoo') {
      this.shareParts(table, shape);
      for (const { out } of rows) this.unexplained += out.filter((text, at) => text === BLANK && ['part', 'partWorth'].includes(roles[at])).length;
    }
    const listed = names.flatMap((name, at) => (roles[at] !== 'lead' && (name || rows.some(({ cells }) => !nothing(cells[at] ?? ''))) ? [{ name: table.header[at] || `Column ${at + 1}`, what: KEPT[roles[at]] ?? 'made up' }] : []));
    this.columns.push({ place: table.place, columns: listed });
  }

  row(table, row, { shape, total, done, isPart }) {
    const { roles, columns, names } = table;
    const { invented } = this;
    const at = (column) => (columns[column] === undefined ? null : figure(row.cells[columns[column]] ?? ''));
    const byRole = (role) => roles.flatMap((one, i) => (one === role ? [{ i, real: figure(row.cells[i] ?? '') }] : [])).filter(({ real }) => real);
    const cents = (real) => Math.min(Math.max(real.decimals, 0), 4);
    const real = { q: row.q?.size ?? NaN, p: row.p?.size ?? NaN, fee: at('fee')?.size ?? 0, gst: byRole('gst')[0]?.real.size ?? 0, charges: 0, mult: byRole('mult')[0]?.real.size || 1, last: NaN, near: NaN, asked: NaN, change: NaN, rate: NaN };
    // Nothing starts as the real figure: a made-up one that is missing blanks the cell instead.
    const made = { q: NaN, p: NaN, fee: 0, gst: 0, charges: 0, mult: real.mult, last: NaN, near: NaN, asked: NaN, change: NaN, rate: NaN };
    const put = new Map();
    const places = (figureShape) => Math.max(2, figureShape.decimals);

    const twin = !row.q || isPart ? null : row.coarse ? this.sumOfTrades(row) : table.statement === 'positions' ? this.heldAfter(row) : null;
    if (row.q && !isPart) {
      made.q = !row.q.size ? 0 : row.trade?.newQ ?? twin?.q ?? (row.coarse ? NaN : invented.between(100, 900, Math.min(row.q.decimals && row.q.size % 1 ? row.q.decimals : 0, 6), row.q.size));
    }
    if (row.p) {
      // The figure in a reversal is the figure of the trade it undoes, so the same price gives the same price.
      made.p = !row.p.size ? 0 : twin?.p !== undefined && near(row.p.size, twin.realP, 0.006) ? twin.p : invented.price(row.code, row.day, row.p.size, row.p.decimals || (table.numbers ? 2 : 0));
    }
    // One trade listed twice has one fee, as it has one quantity.
    const fees = row.trade?.fees ?? new Map();
    const small = (value, digits, slot) => invented.charge(fees, slot, value, digits);
    if (at('fee')) made.fee = twin?.fee !== undefined && near(real.fee, twin.realFee, 0.006) ? twin.fee : small(real.fee, cents(at('fee')), 'fee');
    const gst = byRole('gst')[0];
    if (gst) {
      const part = [11, 10].find((n) => real.fee && near(real.gst, real.fee / n, 0.0051));
      made.gst = !real.gst ? 0 : part ? tidy(made.fee / part, 2) : small(real.gst, 2, 'gst');
    }
    for (const { i, real: charge } of byRole('charge')) {
      const value = small(charge.size, cents(charge), names[i]);
      put.set(i, value);
      real.charges += charge.size;
      made.charges += value;
    }
    // moomoo's Total is what its own columns of fees come to.
    if (table.orders && real.charges && near(real.charges, real.fee, 0.006)) made.fee = tidy(made.charges, 2);
    for (const role of ['rate', 'last', 'change']) {
      for (const { i, real: one } of byRole(role)) {
        real[role] = one.value;
        const about = Number.isFinite(made.p) && made.p ? made.p : 50;
        made[role] = !one.size ? 0
          : role === 'rate' ? invented.rate(one.size, Math.max(2, Math.min(one.decimals, 6)))
            : role === 'last' ? invented.between(about * 0.7, about * 1.4, Math.max(2, Math.min(one.decimals, 4)), one.size)
              : Math.sign(one.value) * invented.between(0.1, 3, Math.max(2, Math.min(one.decimals, 4)), one.size);
        put.set(i, made[role]);
      }
    }
    for (const { i, real: one } of byRole('asked')) {
      real.asked = one.size;
      const filled = Number.isFinite(made.q) && made.q > 0;
      made.asked = !one.size ? 0 : filled && near(one.size, real.q, 1e-6) ? made.q : tidy((filled ? made.q : 0) + invented.between(100, 900, 0, one.size));
      put.set(i, made.asked);
    }
    for (const { i, real: one } of byRole('nearPrice')) {
      const same = Number.isFinite(real.p) && near(one.size, real.p, 0.51 * 10 ** -Math.min(one.decimals, row.p.decimals));
      const about = Number.isFinite(made.p) && made.p ? made.p : 50;
      const value = !one.size ? 0 : same ? made.p : invented.between(about * 0.9, about * 1.1, Math.max(2, Math.min(one.decimals, 5)), one.size);
      put.set(i, value);
      if (['orderprice', 'price'].includes(names[i])) [real.near, made.near] = [one.size, value];
    }

    return row.cells.map((text, i) => {
      const bare = text.trim();
      if (nothing(bare)) return text;
      const role = roles[i] ?? 'blank';
      if (role === 'lead') return text;
      if (/^total$/i.test(bare) && role !== 'blank') return text;
      if (role === 'blank') return this.hide(text);
      if (role === 'id') {
        const id = invented.id(bare);
        if (id !== bare && /\d{6}/.test(bare)) this.secrets.add(bare);
        return id;
      }
      // A line with no figures keeps its code when another line of the file shows that it is one.
      if (role === 'code') {
        const [code] = bare.split(' - ');
        const kept = this.codes.has(code) ? keptCode(bare) : null;
        if (kept === null) return this.hide(text);
        this.keptCodes.add(code);
        return kept;
      }
      if (role === 'date') return keptDate(bare) ?? this.hide(text);
      if (role === 'word') return allIn(bare, WORDS) ? text : this.hide(text);
      if (role === 'filledAt') {
        if (!row.q || !row.p) return this.hide(text);
        return `${written(row.q, made.q, { places: 8 })}@${written(row.p, made.p, { places: Math.max(2, row.p.decimals), fixed: true })}`;
      }
      const one = figure(bare);
      if (!one) return this.hide(text);
      one.columnCommas = shape[i].commas;
      const put1 = (value, digits, fixed) => {
        const rounded = tidy(value, digits);
        row.made[i] = Math.sign(one.value || 1) * rounded;
        return written(one, row.made[i], { places: digits, fixed });
      };
      if (role === 'mult') return /^10*$/.test(bare) ? text : this.hide(text);
      // Blank unless shareParts makes one up, which it can only do once every part of the order is known.
      if (role === 'part' || role === 'partWorth') return figure(bare)?.size === 0 ? text : BLANK;
      if (total) return this.total(table, row, i, one, done, shape[i]) ?? this.unknown(text);
      if (role === 'worked') {
        if (!one.size) {
          row.made[i] = 0;
          return text;
        }
        const slack = 0.0101 + Math.abs(real.q || 0) * (row.p ? 0.5 * 10 ** -Math.max(row.p.decimals, 2) : 0);
        const sum = SUMS.find((way) => near(Math.abs(way(real)), one.size, Math.min(slack, 0.0101 + one.size * 0.001)));
        const value = sum ? sum(made) : NaN;
        if (!Number.isFinite(value)) return this.unknown(text);
        const digits = shape[i].fixed ? one.decimals : Math.max(2, Math.min(shape[i].places, 4));
        const signed = tidy(Math.sign(one.value) * Math.sign(sum(real)) * value, digits);
        row.made[i] = signed;
        return written(one, signed, { places: digits, fixed: shape[i].fixed });
      }
      const value = role === 'quantity' ? made.q : role === 'price' ? made.p : role === 'fee' ? made.fee : role === 'gst' ? made.gst : put.get(i);
      if (!Number.isFinite(value)) return this.unknown(text);
      if (!one.size) {
        row.made[i] = 0;
        return text;
      }
      const digits = role === 'quantity' ? Math.max(one.decimals, 8 * Number(!one.decimals)) : role === 'price' && !table.numbers ? one.decimals : places(one);
      return put1(Math.abs(value), digits, one.decimals > 0 && !table.numbers);
    });
  }

  unknown(text) {
    this.unexplained += 1;
    this.hide(text);
    return BLANK;
  }

  /** A total is the sum of the lines above it, or of those that say the same share and currency. */
  total(table, row, i, one, done, shape) {
    const says = row.cells.flatMap((text, at) => (['word', 'code'].includes(table.roles[at]) && !nothing(text) && !/total/i.test(text) ? [{ at, text }] : []));
    const lines = done.filter(({ cells }) => says.every(({ at, text }) => cells[at] === text) && figure(cells[i] ?? ''));
    const real = lines.reduce((sum, { cells }) => sum + figure(cells[i]).value, 0);
    if (!lines.length || !near(real, one.value, 0.006) || lines.some(({ made }) => made[i] === undefined)) return null;
    const value = tidy(lines.reduce((sum, { made }) => sum + made[i], 0), 6);
    return written(one, value, { places: shape.fixed ? one.decimals : 6, fixed: shape.fixed });
  }

  /** A Flex Query can list an order and then its executions. The order is made of the same made-up shares. */
  sumOfTrades(row) {
    const near1 = this.trades.filter(({ code, day }) => code === row.code && (!row.day || day === row.day));
    const parts = near1.filter(({ sell }) => sell === (row.q.value < 0));
    const real = parts.reduce((sum, { q }) => sum + q, 0);
    if (!parts.length || !near(real, row.q.size, 1e-6)) return null;
    const add = (of) => parts.reduce((sum, trade) => sum + of(trade), 0);
    const { invented } = this;
    const q = tidy(add(({ newQ }) => newQ));
    return {
      q,
      realP: add((trade) => trade.q * trade.p) / real,
      p: tidy(add((trade) => trade.newQ * invented.price(trade.code, trade.day, trade.p, trade.places)) / q, 6),
      realFee: add(({ fee }) => fee?.size ?? 0),
      fee: tidy(add(({ fee, fees }) => (fee ? invented.charge(fees, 'fee', fee.size, Math.min(fee.decimals, 4)) : 0)), 4),
    };
  }

  /** What a statement says is held, when its trades come to exactly that. */
  heldAfter(row) {
    const mine = this.trades.filter(({ code }) => code === row.code);
    const net = (of) => mine.reduce((sum, trade) => sum + (trade.sell ? -1 : 1) * trade[of], 0);
    return mine.length && near(net('q'), row.q.size, 1e-6) ? { q: tidy(net('newQ')) } : null;
  }

  /** moomoo lists the parts an order filled in: they come to the made-up order. */
  shareParts(table, shape) {
    const partAt = table.names.indexOf('fillqty');
    const priceAt = table.names.indexOf('fillprice');
    const worthAt = table.names.indexOf('fillamount');
    if (partAt < 0) return;
    const orders = [];
    for (const row of table.rows) {
      if ((row.cells[table.columns.side] ?? '').trim()) orders.push([row]);
      else orders.at(-1)?.push(row);
    }
    for (const lines of orders) {
      const parts = lines.filter(({ cells }) => figure(cells[partAt] ?? '')?.size);
      const real = parts.reduce((sum, { cells }) => sum + figure(cells[partAt]).size, 0);
      let left = lines[0].trade?.newQ ?? NaN;
      const agrees = lines[0].trade && near(real, lines[0].trade.q, 1e-6);
      parts.forEach((row, i) => {
        const last = i === parts.length - 1;
        const size = !agrees ? this.invented.between(10, 90, 0) : last ? left : Math.max(1, Math.floor((left / (parts.length - i)) * 0.8));
        left = tidy(left - size);
        row.out[partAt] = written(figure(row.cells[partAt]), size, { places: 8 });
        const price = figure(row.out[priceAt] ?? '');
        const worth = figure(row.cells[worthAt] ?? '');
        if (worth?.size && price) row.out[worthAt] = written({ ...worth, columnCommas: shape[worthAt].commas }, tidy(size * price.size, 2), { places: 2, fixed: true });
      });
    }
  }

  // -------------------------------------------------------------- CommSec's cash ledger

  readLedger(source, at) {
    const names = source.lines[at].map((cell) => key(cell).replace(/^detail$/, 'details'));
    const [date, reference, details, debit, credit, balance] = ['date', 'reference', 'details', 'debit', 'credit', 'balance'].map((name) => names.indexOf(name));
    const seen = new Map();
    const numbers = new Set(source.lines.slice(at + 1).map((cells) => (cells[reference] ?? '').replace(/\D/g, '')));
    const rows = source.lines.slice(at + 1).map((cells, i) => {
      const detail = (cells[details] ?? '').trim();
      const m = /(\d[\d,]*(?:\.\d+)?)(\s+)([A-Z0-9]{3,6})(\s*@\s*)(\d[\d,]*(?:\.\d+)?)/.exec(detail);
      const row = { cells, line: at + 1 + i, detail, m, day: sortable((cells[date] ?? '').trim()) };
      if (m && isCode(m[3])) {
        Object.assign(row, { code: m[3], q: figure(m[1]), p: figure(m[5]) });
        this.codes.add(m[3]);
        const side = /^(b|s|buy|bought|sell|sold)\s+$/i.exec(detail.slice(0, m.index))?.[1];
        if (side && !LEDGER_UNDONE.test(detail)) {
          this.addTrade(row, { code: m[3], day: row.day, sell: saysSell(side), q: row.q.size, p: row.p.size, ids: (cells[reference] ?? '').trim(), seen });
        }
      }
      return row;
    });
    return { source, at, names, numbers, rows, columns: { date, reference, details, debit, credit, balance } };
  }

  finishLedger({ source, at, names, numbers, rows, columns: c, place }) {
    const { invented } = this;
    const out = source.lines.slice(0, at).map((cells) => this.outside(cells));
    out.push(source.lines[at].map((cell) => this.header(cell)));
    const newestFirst = (rows.find(({ day }) => day)?.day ?? '') > (rows.findLast(({ day }) => day)?.day ?? '');
    const lines = rows.map((row) => {
      const { cells, m } = row;
      // An undone trade has the figures of the trade it undoes.
      const undone = m && !row.trade ? this.trades.find((trade) => trade.code === row.code && trade.q === row.q.size && trade.p === row.p.size) : null;
      const trade = row.trade ?? undone;
      let worth = null;
      const line = cells.map((text, i) => {
        const bare = text.trim();
        if (nothing(bare)) return text;
        if (i === c.date) return keptDate(bare) ?? this.hide(text);
        if (i === c.reference) {
          const id = invented.id(bare);
          if (id !== bare && /\d{6}/.test(bare)) this.secrets.add(bare);
          return id;
        }
        if (i === c.balance) return text;
        if (i === c.debit || i === c.credit) return figure(bare) ? text : this.hide(text);
        if (i !== c.details) return this.hide(text);
        // On a line that is not a trade a single letter may be an initial, and a code may be a name.
        const share = m || LEDGER_UNDONE.test(bare) || /dividend|distribution|drp/i.test(bare);
        const say = (part) => part.replace(/[\p{L}\p{M}\p{N}]+/gu, (word) => {
          if (LEDGER_WORDS.has(word.toLowerCase()) && (m || word.length > 1)) return word;
          if (share && this.codes.has(word)) {
            this.keptCodes.add(word);
            return word;
          }
          if (/^[A-Z]?\d{5,}$/.test(word) && numbers.has(word.replace(/\D/g, ''))) return invented.id(word);
          return '\u0000';
        }).replace(/\u0000(?:[^A-Za-z0-9]*\u0000)*/g, BLANK);
        if (!m || !row.code) {
          const said = say(bare);
          if (said.includes(BLANK)) this.hide(text);
          return said;
        }
        this.keptCodes.add(row.code);
        const q = trade?.newQ ?? invented.between(2, 40, 0, row.q.size);
        const p = invented.price(row.code, trade?.day ?? row.day, row.p.size, row.p.decimals);
        worth = { real: row.q.size * row.p.size, made: q * p };
        const end = m.index + m[0].length;
        return `${say(bare.slice(0, m.index))}${written(row.q, q, { places: 8 })}${m[2]}${row.code}${m[4]}${written(row.p, p, { places: row.p.decimals, fixed: true })}${say(bare.slice(end))}`;
      });
      row.moved = 0;
      for (const [column, way] of [[c.debit, -1], [c.credit, 1]]) {
        const one = figure(cells[column] ?? '');
        if (!one?.size) continue;
        let value;
        if (!worth) value = invented.between(50, 5000, 2, one.size);
        else {
          const fee = Math.abs(one.size - worth.real);
          const sign = one.size < worth.real ? -1 : 1;
          // An amount that cannot be these shares at this price must still not be, or an odd line would be lost.
          const odd = fee > Math.max(150, worth.real * 0.02);
          const kept = trade?.fees ?? new Map();
          if (!kept.has('ledger')) kept.set('ledger', fee < 0.005 ? 0 : invented.between(5, 29, 2, tidy(fee, 2)));
          value = odd ? worth.made * (sign > 0 ? 1.6 : 0.4) + sign * 200 : worth.made + sign * kept.get('ledger');
          value = Math.max(0.01, value);
        }
        value = tidy(value, 2);
        row.moved += way * value;
        line[column] = written(one, value, { places: 2, fixed: true });
      }
      return line;
    });
    // The balance runs on from a made-up opening figure, whichever way up the file is.
    let balance = invented.between(1000, 9000, 2);
    for (const i of rows.map((_, n) => n).sort((a, b) => (newestFirst ? b - a : a - b))) {
      balance = tidy(balance + rows[i].moved, 2);
      const text = rows[i].cells[c.balance] ?? '';
      const one = figure(text);
      if (one) lines[i][c.balance] = written(one, balance, { places: 2, fixed: true });
      else if (!nothing(text)) lines[i][c.balance] = this.hide(text);
    }
    const what = { date: 'kept', reference: 'blanked', details: 'made up', debit: 'made up', credit: 'made up', balance: 'made up' };
    this.columns.push({ place, columns: names.map((name, i) => ({ name: source.lines[at][i], what: what[name] ?? 'blanked' })) });
    return [...out, ...lines];
  }

  // -------------------------------------------------------------- one sheet or one CSV

  /** A column's name is kept when every word of it is one a column is named with, since the readers go by them. */
  header(text) {
    if (nothing(text) || !/[\p{L}\p{N}]/u.test(text)) return text;
    if (allIn(text, HEADER_WORDS) || (HEADER_KEYS.has(key(text)) && /^[A-Za-z /]+$/.test(text) && !/\s/.test(text.trim()))) return text;
    this.newNames.add(text.trim());
    return BLANK;
  }

  /** Finds the tables in one source. What it returns finishes the source once every trade in the file is known. */
  read(source, place) {
    const { lines } = source;
    if (lines.some((cells) => cells[1] === 'Header')) return this.readStatement(source, place);
    const ledger = lines.slice(0, 30).findIndex((cells) => ['date', 'reference', 'details', 'debit', 'credit'].every((name) => cells.map((cell) => key(cell).replace(/^detail$/, 'details')).includes(name)));
    if (ledger >= 0) {
      const read = this.readLedger(source, ledger);
      return () => this.finishLedger({ ...read, place });
    }
    const start = lines.slice(0, 30).findIndex((cells) => tableColumns(cells));
    if (start < 0) return null;
    // A Flex Query file can hold several tables, each under its own names.
    const again = (cells, i) => i === start || (i > start && !!key(lines[start][0]) && key(cells[0]) === key(lines[start][0]) && cells.filter((cell) => cell && !figure(cell)).length > 2);
    const starts = lines.flatMap((cells, i) => (again(cells, i) ? [i] : []));
    const tables = starts.map((at, n) => {
      const header = lines[at];
      const end = starts[n + 1] ?? lines.length;
      const rows = lines.slice(at + 1, end).map((cells, i) => ({ cells, line: at + 1 + i })).filter(({ cells }) => cells.some((cell) => cell.trim()));
      const named = tableColumns(header);
      const table = named ? { ...named, header, rows, place, numbers: source.numbers } : null;
      if (table) this.addTable(table);
      return { at, end, table };
    });
    return () => {
      const out = lines.map((cells, i) => (i < start ? this.outside(cells) : cells.map(() => '')));
      for (const { at, end, table } of tables) {
        out[at] = lines[at].map((cell) => this.header(cell));
        if (!table) {
          for (let i = at + 1; i < end; i += 1) out[i] = lines[i].map((cell) => this.hide(cell));
          continue;
        }
        this.finishTable(table);
        // A line of words under the table is not a share, even when a surname in capitals looks like a code.
        const footer = (cells) => cells.filter((cell) => cell.trim()).length < 3 && !cells.some((cell) => figure(cell));
        for (const { line, cells, out: made } of table.rows) out[line] = footer(cells) ? this.outside(cells) : made;
      }
      return out;
    };
  }

  /** An Interactive Brokers statement names its section at the start of every line. */
  readStatement(source, place) {
    const { lines } = source;
    const KINDS = { Trades: 'trades', 'Transaction History': 'history', 'Open Positions': 'positions' };
    const sections = new Set(lines.flatMap((cells) => (cells[1] === 'Header' ? [cells[0]] : [])));
    const tables = [];
    const inTable = new Map();
    lines.forEach((cells, i) => {
      if (!(cells[0] in KINDS)) return;
      if (cells[1] === 'Header') {
        const named = tableColumns(cells);
        if (named) tables.push({ ...named, header: cells, rows: [], place: cells[0], statement: KINDS[cells[0]], section: cells[0] });
        return;
      }
      const table = tables.findLast(({ section }) => section === cells[0]);
      if (!table) return;
      const row = { cells, line: i };
      table.rows.push(row);
      inTable.set(i, row);
    });
    for (const table of tables) this.addTable(table);
    if (!tables.length) return null;
    const FIELDS = /^(BrokerName|BrokerAddress|Title|Period|WhenGenerated|Name|Account|Account Type|Customer Type|Account Capabilities|Base Currency)$/;
    return () => {
      for (const table of tables) this.finishTable(table);
      this.columns.push({ place: `${place || 'Every other section'}, other lines`, columns: [{ name: 'every value but the period, the title and the base currency', what: 'blanked' }] });
      return lines.map((cells, i) => {
        const kind = /^(Header|Data|SubTotal|Total|Notes)$/.test(cells[1] ?? '');
        const lead = [sections.has(cells[0]) ? cells[0] : this.hide(cells[0] ?? ''), kind ? cells[1] : this.hide(cells[1] ?? '')];
        const row = inTable.get(i);
        if (row) return [...lead, ...row.out.slice(2)].slice(0, cells.length);
        if (cells[1] === 'Header') return [...lead, ...cells.slice(2).map((cell) => this.header(cell))].slice(0, cells.length);
        const field = FIELDS.test(cells[2] ?? '') ? cells[2] : null;
        return [...lead, ...cells.slice(2).map((text, n) => {
          if (n === 0 && field) return text;
          if (n === 1 && field === 'Base Currency' && allIn(text, WORDS)) return text;
          if (n === 1 && field === 'Period' && DAYS_ONLY.test(text)) return text;
          if (n === 1 && field === 'Title' && /^(Activity Statement|Transaction History)$/.test(text)) return text;
          return this.hide(text);
        })].slice(0, cells.length);
      });
    };
  }
}

/**
 * Blanks the lines of one file: a CSV is one source, a workbook one a sheet. Gives lines of exactly the same shape.
 * `numbers` marks a source whose figures are stored as numbers, so how many places they show is not known.
 */
export function blankSources(sources, pick = randomInt) {
  const blanker = new Blanker(new Invented(pick));
  const finish = sources.map((source) => blanker.read(source, source.name ?? ''));
  if (!finish.some(Boolean)) {
    const lines = sources.flatMap((source) => source.lines.slice(0, 30));
    const widest = lines.reduce((a, b) => (b.filter(Boolean).length > a.filter(Boolean).length ? b : a), []);
    const hint = widest.length ? ` The widest line starts: ${widest.slice(0, 12).join(' | ')}. If those are column names and nothing else, they are what Lyra needs to learn this file.` : '';
    throw new BlankError(`No table of shares was found, so nothing was written.${hint}`);
  }
  blanker.makeUpTrades();
  const out = finish.map((done, i) => (done ? done() : sources[i].lines.map((cells) => blanker.outside(cells))));

  // The last check, on the finished lines: nothing that was taken out of one place is still there in another.
  for (const secret of blanker.secrets) {
    if (blanker.codes.has(secret) || allIn(secret, WORDS) || allIn(secret, TITLES) || allIn(secret, HEADER_WORDS) || DAYS_ONLY.test(secret) || LEDGER_WORDS.has(secret.toLowerCase())) continue;
    out.forEach((lines, i) => lines.forEach((cells, n) => cells.forEach((cell) => {
      if (cell.includes(secret)) throw new BlankError(`Something blanked in one place is still on line ${n + 1}${sources[i].name ? ` of sheet ${i + 1}` : ''}, so nothing was written. Take that line out of a copy of your file and try the copy.`);
    })));
  }
  return { lines: out, columns: blanker.columns, unexplained: blanker.unexplained, newNames: [...blanker.newNames], keptCodes: [...blanker.keptCodes].sort() };
}

// ---------------------------------------------------------------- CSV

/** The cells of a CSV with where each one sits, so everything around them stays as it was. */
function csvCells(text) {
  const lines = [[]];
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  while (i <= text.length) {
    const from = i;
    let quoted = false;
    while (i < text.length && (quoted || !',\r\n'.includes(text[i]))) {
      if (text[i] === '"') quoted = !quoted;
      i += 1;
    }
    const raw = text.slice(from, i);
    const quotes = /^\s*"/.test(raw);
    lines.at(-1).push({ from, to: i, quotes, value: (quotes ? raw.trim().replace(/^"|"$/g, '').replace(/""/g, '"') : raw).trim() });
    if (i >= text.length) break;
    if (text[i] === ',') i += 1;
    else {
      i += text[i] === '\r' && text[i + 1] === '\n' ? 2 : 1;
      if (i >= text.length) break;
      lines.push([]);
    }
  }
  return lines;
}

export function blankCsv(text, pick) {
  const cells = csvCells(text);
  const done = blankSources([{ lines: cells.map((line) => line.map(({ value }) => value)) }], pick);
  let out = '';
  let at = 0;
  cells.forEach((line, n) => line.forEach((cell, i) => {
    const value = done.lines[0][n][i] ?? BLANK;
    if (value === cell.value) return;
    out += text.slice(at, cell.from) + (cell.quotes || /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
    at = cell.to;
  }));
  return { ...done, data: out + text.slice(at) };
}

// ---------------------------------------------------------------- Excel

const damaged = () => new BlankError('The Excel file is damaged or locked with a password.');

function unzip(bytes) {
  let end = bytes.length - 22;
  while (end >= 0 && bytes.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0) throw damaged();
  const parts = new Map();
  let room = MAX_UNZIPPED;
  let at = bytes.readUInt32LE(end + 16);
  for (let left = bytes.readUInt16LE(end + 10); left > 0; left -= 1) {
    if (bytes.readUInt32LE(at) !== 0x02014b50) throw damaged();
    const [method, size, offset] = [bytes.readUInt16LE(at + 10), bytes.readUInt32LE(at + 20), bytes.readUInt32LE(at + 42)];
    const nameLength = bytes.readUInt16LE(at + 28);
    const name = bytes.toString('utf8', at + 46, at + 46 + nameLength);
    at += 46 + nameLength + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
    if (!/\.(xml|rels)$/.test(name)) continue;
    const start = offset + 30 + bytes.readUInt16LE(offset + 26) + bytes.readUInt16LE(offset + 28);
    const packed = bytes.subarray(start, start + size);
    if (method !== 0 && method !== 8) throw damaged();
    const plain = method ? inflateRawSync(packed, { maxOutputLength: Math.max(1, room) }) : packed;
    room -= plain.length;
    parts.set(name, plain.toString('utf8').replace(/<(\/?)[A-Za-z][\w.-]*:/g, '<$1'));
  }
  return parts;
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (data) => (data.reduce((c, byte) => CRC[(c ^ byte) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

function zip(parts) {
  const files = [];
  const list = [];
  let offset = 0;
  for (const [name, text] of Object.entries(parts)) {
    const raw = Buffer.from(text);
    const data = deflateRawSync(raw);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(8, 4);
    common.writeUInt16LE(0x21, 8);
    common.writeUInt32LE(crc32(raw), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(raw.length, 18);
    common.writeUInt16LE(name.length, 22);
    files.push(Buffer.from('PK\x03\x04', 'latin1'), common, Buffer.from(name), data);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    list.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, tail, Buffer.from(name));
    offset += 30 + name.length + data.length;
  }
  const directory = Buffer.concat(list);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 0, 'latin1');
  end.writeUInt16LE(Object.keys(parts).length, 8);
  end.writeUInt16LE(Object.keys(parts).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, directory, end]);
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (text) => text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (name ? NAMED[name] ?? all : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec))));
const escaped = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const tags = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}(?=[\\s/>])((?:[^>"']|"[^"]*"|'[^']*')*?)(?:/>|>([\\s\\S]*?)</${tag}>)`, 'g'))].map((m) => ({ attributes: m[1], inner: m[2] ?? '' }));
const attribute = (attributes, name) => {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attributes);
  return m ? plain(m[1] ?? m[2]) : undefined;
};
const words = (xml) => tags(xml.replace(/<rPh[\s\S]*?<\/rPh>/g, ''), 't').map(({ inner }) => plain(inner)).join('');
const columnOf = (ref) => [...ref.replace(/[^A-Z]/g, '')].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1;
const letters = (column) => (column >= 26 ? letters(Math.floor(column / 26) - 1) : '') + String.fromCharCode(65 + (column % 26));

/**
 * Writes a new workbook from the cells alone. The author's name, comments, hidden parts, links and formulas of the real
 * one are never copied. A cell stays text, a number or a date, and a date keeps the way it is shown.
 */
export function blankWorkbook(bytes, pick) {
  let parts;
  try {
    parts = unzip(Buffer.from(bytes));
  } catch {
    throw damaged();
  }
  const part = (name) => parts.get(name.replace(/^\//, '')) ?? '';
  const book = part('xl/workbook.xml');
  if (!book) throw damaged();
  const links = new Map(tags(part('xl/_rels/workbook.xml.rels'), 'Relationship').map(({ attributes }) => {
    const target = attribute(attributes, 'Target') ?? '';
    return [attribute(attributes, 'Id'), target.startsWith('/') ? target : `xl/${target}`];
  }));
  const from1904 = /^(1|true)$/.test(attribute(tags(book, 'workbookPr')[0]?.attributes ?? '', 'date1904') ?? '');
  const styles = part('xl/styles.xml');
  const codes = new Map(tags(styles, 'numFmt').map(({ attributes }) => [Number(attribute(attributes, 'numFmtId')), (attribute(attributes, 'formatCode') ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')]));
  const dateFormats = tags(tags(styles, 'cellXfs')[0]?.inner ?? '', 'xf').map(({ attributes }) => {
    const id = Number(attribute(attributes, 'numFmtId') ?? 0);
    if ((id >= 14 && id <= 17) || id === 22) return { id };
    const code = codes.get(id) ?? '';
    return /[yd]/i.test(code) ? { code: code.replace(/[^ymdhs/:.\- ]/gi, '') } : null;
  });
  const shared = tags(part('xl/sharedStrings.xml'), 'si').map(({ inner }) => words(inner));
  const dayOf = (serial) => {
    const date = new Date(Date.UTC(from1904 ? 1904 : 1899, from1904 ? 0 : 11, from1904 ? 1 : 30) + Math.floor(serial) * 86_400_000);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
  };

  const sheets = tags(book, 'sheet').map(({ attributes }, n) => {
    const lines = [];
    const kinds = [];
    for (const row of tags(part(links.get(attribute(attributes, 'r:id') ?? attribute(attributes, 'id')) ?? ''), 'row')) {
      const number = Number(attribute(row.attributes, 'r') ?? lines.length + 1);
      if (!(number > 0 && number <= 20_000)) throw new BlankError('The Excel file is too long. Export a shorter date range and try again.');
      while (lines.length < number) {
        lines.push([]);
        kinds.push([]);
      }
      const cells = lines[number - 1];
      for (const cell of tags(row.inner, 'c')) {
        const ref = attribute(cell.attributes, 'r');
        const column = ref ? columnOf(ref) : cells.length;
        if (column < 0 || column >= 200) continue;
        while (cells.length <= column) cells.push('');
        const type = attribute(cell.attributes, 't') ?? 'n';
        const value = plain(tags(cell.inner, 'v')[0]?.inner ?? '');
        const format = dateFormats[Number(attribute(cell.attributes, 's') ?? -1)];
        if (type === 'n' && value !== '' && format) {
          cells[column] = dayOf(Number(value));
          kinds[number - 1][column] = { date: format, serial: Math.floor(Number(value)) + (Number(value) % 1 ? 0.5 : 0) };
        } else {
          cells[column] = (type === 'inlineStr' ? words(cell.inner) : type === 's' ? shared[Number(value)] ?? '' : type === 'n' && value !== '' ? String(tidy(Number(value))) : value).trim();
          kinds[number - 1][column] = { number: type === 'n', inline: type === 'inlineStr' };
        }
      }
    }
    const name = attribute(attributes, 'name') ?? '';
    return { name, shown: allIn(name, TITLES) ? name : `Sheet ${n + 1}`, lines, kinds, numbers: kinds.some((row) => row.some((kind) => kind?.number)) };
  });

  const done = blankSources(sheets.map(({ shown, ...sheet }) => ({ ...sheet, name: shown })), pick);
  const strings = [];
  const formats = [];
  const styleOf = (format) => {
    const id = JSON.stringify(format);
    if (!formats.includes(id)) formats.push(id);
    return formats.indexOf(id) + 1;
  };
  const cellXml = (value, kind, ref) => {
    if (value === '') return '';
    if (kind?.date && DAY_ONLY.test(value)) return `<c r="${ref}" s="${styleOf(kind.date)}"><v>${kind.serial}</v></c>`;
    if (kind?.number && value.trim() !== '' && Number.isFinite(Number(value))) return `<c r="${ref}"><v>${Number(value)}</v></c>`;
    if (kind?.inline) return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escaped(value)}</t></is></c>`;
    return `<c r="${ref}" t="s"><v>${strings.push(value) - 1}</v></c>`;
  };
  const NS = 'http://schemas.openxmlformats.org';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const out = {};
  sheets.forEach(({ kinds }, n) => {
    const rows = done.lines[n].map((cells, r) => (cells.some(Boolean) ? `<row r="${r + 1}">${cells.map((value, i) => cellXml(value, kinds[r][i], `${letters(i)}${r + 1}`)).join('')}</row>` : ''));
    out[`xl/worksheets/sheet${n + 1}.xml`] = `${head}<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetData>${rows.join('')}</sheetData></worksheet>`;
  });
  const made = formats.map((format) => JSON.parse(format));
  const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const REL = `${NS}/officeDocument/2006/relationships`;
  const each = (write) => sheets.map((sheet, n) => write(sheet, n + 1)).join('');
  const data = zip({
    '[Content_Types].xml': `${head}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/>${each((_, n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${TYPE}.worksheet+xml"/>`)}<Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${TYPE}.sharedStrings+xml"/></Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${head}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${REL}"><workbookPr${from1904 ? ' date1904="1"' : ''}/><sheets>${each(({ shown }, n) => `<sheet name="${escaped(shown)}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${head}<Relationships xmlns="${NS}/package/2006/relationships">${each((_, n) => `<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId${sheets.length + 2}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    'xl/styles.xml': `${head}<styleSheet xmlns="${NS}/spreadsheetml/2006/main">${made.some(({ code }) => code) ? `<numFmts count="${made.filter(({ code }) => code).length}">${made.map(({ code }, i) => (code ? `<numFmt numFmtId="${200 + i}" formatCode="${escaped(code)}"/>` : '')).join('')}</numFmts>` : ''}<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${made.length + 1}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${made.map(({ id, code }, i) => `<xf numFmtId="${code ? 200 + i : id}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join('')}</cellXfs></styleSheet>`,
    'xl/sharedStrings.xml': `${head}<sst xmlns="${NS}/spreadsheetml/2006/main">${strings.map((text) => `<si><t xml:space="preserve">${escaped(text)}</t></si>`).join('')}</sst>`,
    ...out,
  });
  return { ...done, data };
}

// ---------------------------------------------------------------- the command

export const HELP = `Makes a copy of a broker's export with the private parts taken out.

  node blank-broker-export.mjs "my export.csv"

It reads a .csv or .xlsx file and writes a new one beside it, called blanked-export.
It runs on this computer only. It sends nothing anywhere and never changes your file.

  Blanked:  account numbers, names, emails, addresses, notes, and any column it does not know.
            Trade and order numbers become made-up ones.
  Made up:  every quantity, price, fee and total. They still add up.
  Kept:     column names it knows, share codes, dates, currencies, and words like Buy and Sell.

The share codes and dates are your real ones. If you would not want someone to know which
shares you traded and when, do not give the file to them.

It lists every share code it kept. Look for a name among them.

OPEN THE NEW FILE AND CHECK IT YOURSELF BEFORE YOU GIVE IT TO ANYONE.
Look at every column, and at the lines above and below the table.
`;

const LOOK = 'Open the new file and check every column before you give it to anyone.';

function report({ columns, unexplained, newNames, keptCodes }) {
  const lines = [];
  for (const { place, columns: all } of columns) {
    lines.push('', place ? `${place}:` : 'Columns:');
    for (const [what, label] of [['blanked', 'Blanked'], ['made up', 'Made up'], ['kept', 'Kept   ']]) {
      const names = all.filter((column) => column.what === what).map(({ name }) => name);
      if (names.length) lines.push(`  ${label}  ${names.join(', ')}`);
    }
  }
  if (newNames.length) {
    lines.push('', `These column names are blanked in the new file, as Lyra does not know them: ${newNames.join(', ')}.`);
    lines.push('If a name is not private, tell us what it is. It helps Lyra read files like yours.');
  }
  if (unexplained) lines.push('', `${unexplained} figure${unexplained === 1 ? ' was' : 's were'} blanked because no sum of the others gave ${unexplained === 1 ? 'it' : 'them'}.`);
  lines.push('', `Share codes kept (${keptCodes.length}):`, ...keptCodes.map((code) => `  ${code}`), 'Look for a name among them. A surname in capitals can look like a share code.');
  lines.push('If one is not a share, take its line out of a copy of your own file and run this on the copy.');
  return lines.join('\n');
}

/** Writes the copy beside the original under a name of its own, since a broker can put the account in the file's name. */
export function blankFile(path, { pick, say = console.log } = {}) {
  const type = /\.(csv|xlsx)$/i.exec(path)?.[1].toLowerCase();
  if (!type) throw new BlankError('Only .csv and .xlsx files can be blanked. A PDF has your name and address on its pages, so do not share one.');
  if (!existsSync(path) || !statSync(path).isFile()) throw new BlankError(`There is no file at ${path}.`);
  if (statSync(path).size > MAX_FILE) throw new BlankError('That file is too large. Export a shorter date range and try again.');
  const bytes = readFileSync(path);
  const done = type === 'csv' ? blankCsv(bytes.toString('utf8'), pick) : blankWorkbook(bytes, pick);
  for (let n = 1; n < 1000; n += 1) {
    const out = join(dirname(path), `blanked-export${n === 1 ? '' : `-${n}`}.${type}`);
    try {
      // wx refuses to write over a file that is there.
      writeFileSync(out, done.data, { flag: 'wx' });
    } catch (error) {
      if (error.code === 'EEXIST') continue;
      throw error;
    }
    say(`Wrote ${basename(out)} beside your file. Your own file was not changed.`);
    say(report(done));
    say('');
    say('The share codes and dates are your real ones.');
    say(LOOK);
    say(`If you find a name or anything else private in it, do not share it. Delete this file yourself, as running this again does not: ${resolve(out)}`);
    return out;
  }
  throw new BlankError('There are too many blanked-export files in that folder. Move some and try again.');
}

function isMain() {
  try {
    return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  const args = process.argv.slice(2);
  if (args.length !== 1 || /^(-h|--help)$/.test(args[0])) {
    console.log(HELP);
    process.exit(args.length === 1 ? 0 : 1);
  }
  try {
    blankFile(args[0]);
  } catch (error) {
    // An unexpected fault may quote the file, so only its kind is shown.
    console.error(error instanceof BlankError ? error.message : `Something went wrong and nothing was written (${error?.name ?? 'Error'}${error?.code ? ` ${error.code}` : ''}).`);
    process.exit(1);
  }
}

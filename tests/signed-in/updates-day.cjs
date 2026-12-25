/**
 * One fixed day and made-up prices for the copy of the app the pictures of Updates as one read are taken from
 * (playwright.signed-in.config.ts, updates-one-read.shots.ts), loaded before it starts (NODE_OPTIONS=--require).
 *
 * The clock starts at the loop test's day (fixed-day.cjs: Thu 24 Dec 2026, 10am in Sydney, two hours after
 * Wednesday's US close), so the made-up read in updates-rows.mjs is the last session's and the page draws "the day".
 * Yahoo's daily prices are answered here for ANY symbol, a smooth made-up line that ends at the sample scan's price
 * where it has one (rows.json), so the 30-day lines and the "what could go wrong" fact are the same every run. Any
 * other outside address answers 503, as a source that is down does. This machine is reached as it is.
 */
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { STARTS_AT } = require('./fixed-day.cjs');

const LAST_DAY = '2026-12-23';
const SHUT = new Set(['2025-12-25', '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26']);
const DAY_MS = 86_400_000;

/** The trading days of the year to LAST_DAY, oldest first. */
function tradingDays() {
  const days = [];
  for (let at = Date.parse(LAST_DAY) - 364 * DAY_MS; at <= Date.parse(LAST_DAY); at += DAY_MS) {
    const day = new Date(at).toISOString().slice(0, 10);
    const weekday = new Date(at).getUTCDay();
    if (weekday !== 0 && weekday !== 6 && !SHUT.has(day)) days.push(day);
  }
  return days;
}

/** The sample scan's own price for a symbol, so the line a reader sees ends where the row's price is. */
function samplePrices() {
  const rows = JSON.parse(readFileSync(join(__dirname, 'rows.json'), 'utf8'));
  const prices = new Map();
  for (const [symbol, , price] of rows.scan?.names ?? []) prices.set(symbol, price);
  for (const row of rows.tables?.stock_tickers ?? []) if (row.newest?.[0]?.close) prices.set(row.symbol, row.newest[0].close);
  return prices;
}
const PRICES = samplePrices();

/** A smooth made-up year of closes for a symbol: the same every run, and a different shape for each symbol. */
function closesFor(symbol, count) {
  const seed = [...symbol].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
  const drift = ((seed % 5) - 2) * 0.0005;
  const shape = Array.from({ length: count }, (_, i) => 1 + 0.1 * Math.sin(i / 9 + seed) + 0.04 * Math.sin(i / 2.3 + seed * 1.7) + drift * i);
  const scale = (PRICES.get(symbol) ?? 100) / shape[count - 1];
  return shape.map((value) => Math.round(value * scale * 100) / 100);
}

const secondsAt = (day, time) => Date.parse(`${day}T${time}Z`) / 1000;

/** Yahoo's chart answer for one symbol. */
function chartFor(symbol) {
  const days = tradingDays();
  const closes = closesFor(symbol, days.length);
  return {
    chart: {
      error: null,
      result: [
        {
          meta: {
            symbol,
            currency: symbol.endsWith('.AX') ? 'AUD' : 'USD',
            exchangeTimezoneName: 'America/New_York',
            regularMarketPrice: closes[closes.length - 1],
            regularMarketTime: secondsAt(LAST_DAY, '21:00:00'),
            currentTradingPeriod: { regular: { start: secondsAt(LAST_DAY, '14:30:00'), end: secondsAt(LAST_DAY, '21:00:00') } },
          },
          timestamp: days.map((day) => secondsAt(day, '14:30:00')),
          indicators: { quote: [{ close: closes, high: closes.map((close) => close * 1.004), low: closes.map((close) => close * 0.996), volume: closes.map(() => 1_000_000) }] },
        },
      ],
    },
  };
}

function outsideAnswer(url, now) {
  const chart = /^query[12]\.finance\.yahoo\.com$/.test(url.hostname) && /^\/v8\/finance\/chart\/([^/]+)$/.exec(url.pathname);
  const body = chart ? chartFor(decodeURIComponent(chart[1])) : null;
  const headers = { 'content-type': 'application/json', date: new Date(now).toUTCString() };
  return new Response(JSON.stringify(body ?? { error: 'Nothing outside this machine is read in this test.' }), { status: body ? 200 : 503, headers });
}

/** Put the day in place, in this process. The same stand-in for Date as fixed-day.cjs, for the reason given there. */
function start(at) {
  const RealDate = Date;
  const ahead = RealDate.parse(at) - RealDate.now();
  const now = () => RealDate.now() + ahead;
  globalThis.Date = new Proxy(RealDate, {
    get: (real, name) => (name === 'now' ? now : Reflect.get(real, name)),
    construct: (real, given, made) => Reflect.construct(real, given.length === 0 ? [now()] : given, made),
    apply: () => new RealDate(now()).toString(),
  });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    return url.hostname === '127.0.0.1' || url.hostname === 'localhost' ? realFetch(input, init) : outsideAnswer(url, Date.now());
  };
}

module.exports = { STARTS_AT, chartFor };
if (process.env.LYRA_UPDATES_DAY) start(STARTS_AT);

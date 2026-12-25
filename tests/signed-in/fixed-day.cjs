/**
 * One fixed day for the app's own server, loaded before it starts (NODE_OPTIONS=--require), for the loop test only.
 *
 * The clock starts at STARTS_AT and runs on from there, and every price is made up here. So the test reads the
 * same day and the same figures whenever it runs, and never waits on Yahoo. Any other outside address answers
 * 503, as a source that is down does. The stand-in for Supabase, on this machine, is reached as it is.
 *
 * LYRA_FIXED_DAY=1 starts at STARTS_AT. An instant there starts the clock then instead, with the same prices: the
 * evening a result is read (nightly-result.loop.ts).
 */
/** Thu 24 Dec 2026, 10:00am in Sydney: the US market closed on Wed 23 Dec two hours ago. */
const STARTS_AT = '2026-12-23T23:00:00Z';
const LAST_DAY = '2026-12-23';
/** The days the US market was shut in the year these prices cover. */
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

/** The made-up company: a long climb, a fall over the last weeks, and two better days on more shares traded. */
const IDEA = 'NWRB';
const IDEA_PRICE = 84.1;
const FALL_DAYS = 14;
const BETTER_DAYS = 2;
function ideaBars(count) {
  const shape = [];
  for (let i = 0; i < count; i += 1) {
    const left = count - 1 - i;
    const wave = Math.sin(i / 3) * 0.6;
    if (left >= FALL_DAYS + BETTER_DAYS) shape.push(80 + (i / count) * 20 + wave);
    else if (left >= BETTER_DAYS) shape.push(shape[i - 1] * (left % 4 === 0 ? 1.002 : 0.9945));
    else shape.push(shape[i - 1] * 1.004);
  }
  const scale = IDEA_PRICE / shape[count - 1];
  return shape.map((value, i) => ({ close: Math.round(value * scale * 100) / 100, volume: 1_000_000 + (i >= count - BETTER_DAYS ? (i - (count - BETTER_DAYS) + 1) * 400_000 : 0) }));
}

const steady = (from, to) => (count) => Array.from({ length: count }, (_, i) => ({ close: Math.round((from + ((to - from) * i) / (count - 1)) * 10_000) / 10_000, volume: 1_000_000 }));
/** Level, then a steady fall over the last trading days: a share that has gone backwards for a month and no longer. */
const levelThenFall = (from, to, days) => (count) =>
  Array.from({ length: count }, (_, i) => ({ close: Math.round((i < count - days ? from : from + ((to - from) * (i - (count - days) + 1)) / days) * 10_000) / 10_000, volume: 1_000_000 }));
const PRICES = {
  // The goal card's colours (goal-monthly.loop.ts): one that fell for the past month only, and one that fell all year.
  AMBQ: { currency: 'USD', bars: levelThenFall(50, 45, 25) },
  REDQ: { currency: 'USD', bars: steady(60, 42) },
  [IDEA]: { currency: 'USD', bars: ideaBars },
  // The one chosen from Plan's list (plan.loop.ts).
  KO: { currency: 'USD', bars: steady(62, 70) },
  // The five followed to their results. What they do after LAST_DAY is in nightly-prices.json.
  ...Object.fromEntries(['TGTQ', 'STPQ', 'NTHQ', 'GAPQ', 'DUEQ'].map((symbol) => [symbol, { currency: 'USD', bars: steady(44, 50) }])),
  QQQ: { currency: 'USD', bars: steady(520, 620) },
  'USDAUD=X': { currency: 'AUD', bars: steady(1.5, 1.5385) },
  'AUDUSD=X': { currency: 'USD', bars: steady(0.6667, 0.65) },
};

const secondsAt = (day, time) => Date.parse(`${day}T${time}Z`) / 1000;

/** Yahoo's chart answer for one symbol, or null when it is not one of the made-up prices. */
function chartFor(symbol) {
  const known = PRICES[symbol];
  if (!known) return null;
  const days = tradingDays();
  const bars = known.bars(days.length);
  const closes = bars.map((bar) => bar.close);
  return {
    chart: {
      error: null,
      result: [
        {
          meta: {
            symbol,
            currency: known.currency,
            exchangeTimezoneName: 'America/New_York',
            regularMarketPrice: closes[closes.length - 1],
            regularMarketTime: secondsAt(LAST_DAY, '21:00:00'),
            currentTradingPeriod: { regular: { start: secondsAt(LAST_DAY, '14:30:00'), end: secondsAt(LAST_DAY, '21:00:00') } },
          },
          timestamp: days.map((day) => secondsAt(day, '14:30:00')),
          indicators: { quote: [{ close: closes, high: closes.map((close) => close * 1.004), low: closes.map((close) => close * 0.996), volume: bars.map((bar) => bar.volume) }] },
        },
      ],
    },
  };
}

/** What an outside address answers on this day. */
function outsideAnswer(url, now) {
  const chart = /^query[12]\.finance\.yahoo\.com$/.test(url.hostname) && /^\/v8\/finance\/chart\/([^/]+)$/.exec(url.pathname);
  const body = chart ? chartFor(decodeURIComponent(chart[1])) : null;
  const headers = { 'content-type': 'application/json', date: new Date(now).toUTCString() };
  return new Response(JSON.stringify(body ?? { error: 'Nothing outside this machine is read in this test.' }), { status: body ? 200 : 503, headers });
}

/** Put the day in place, in this process. */
function start(at) {
  const RealDate = Date;
  const ahead = RealDate.parse(at) - RealDate.now();
  const now = () => RealDate.now() + ahead;
  // A stand-in for the real Date and not a class built on it: Next wraps Date in turn and copies only what is Date's own,
  // so a class that inherits `parse` loses it there and the server answers nothing.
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

module.exports = { STARTS_AT, IDEA, IDEA_PRICE, chartFor, outsideAnswer };
if (process.env.LYRA_FIXED_DAY) start(process.env.LYRA_FIXED_DAY === '1' ? STARTS_AT : process.env.LYRA_FIXED_DAY);

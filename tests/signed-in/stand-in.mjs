#!/usr/bin/env node
/**
 * A stand-in for Supabase, for taking pictures of signed-in screens (tests/signed-in/pictures.shots.ts).
 *
 * The app decides "signed in" by asking the address in NEXT_PUBLIC_SUPABASE_URL who the reader is, and
 * reads its tables from the same address. The picture build points that address here, so the unchanged
 * app shows a signed-in reader with no real account, no secret and no call to any real database.
 *
 * It answers three things:
 *   - who the reader is (/auth/v1/user), from the made-up session the test puts in a cookie
 *   - table reads (/rest/v1/<table>), from rows.json and the *-rows.mjs files, with the plain filters the app uses
 *   - everything else with an empty answer, so a write or an unknown call does nothing
 * It keeps four kinds of write for as long as it runs: a pretend buy with Lyra's note and results on it (pretend-trade.shots.ts
 * buys one and then looks for it on Track Record, and nightly-result.loop.ts has the nightly job work its result out), a goal set, changed or cleared (goal-setup.shots.ts), and a buy the
 * reader logs (buy-day.loop.ts), and, with the loop's rows, a holding added, changed or removed (holdings-kept.loop.ts). The loop tests have their own rows (ROWS_FILE) and start again before each one
 * (/start-again). Every request is listed in REQUEST_LOG, so a screen that asks for a table
 * with no sample rows can be seen.
 */
import { twinRows } from './twin-rows.mjs';
import { createServer } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { goalRows } from './goal-rows.mjs';
import { practiceRows } from './practice-rows.mjs';
import { themeRows } from './theme-rows.mjs';
import { worldRows } from './world-rows.mjs';
import { companyRows } from './company-rows.mjs';
import { newsRows } from './news-rows.mjs';
import { makeStore } from './store-stand-in.mjs';
import { updatesStore } from './updates-rows.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
// Under 32768: Linux and macOS give the ports above it to any program that asks for a free one.
export const STAND_IN_PORT = 24399;

/** A token shaped like a real one (three parts) that nothing can verify, because nothing here is real. */
export function tokenFor(userId) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'none', typ: 'JWT' })}.${part({ sub: userId, role: 'authenticated', aud: 'authenticated', exp: 4102444800 })}.sample`;
}

function userIdIn(authorization) {
  const token = /^Bearer (.+)$/.exec(authorization ?? '')?.[1];
  try {
    return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub ?? null;
  } catch {
    return null;
  }
}

/**
 * Joining and signing in through the app's own form (join-and-sign-in.loop.ts), as the sign-in service answers it.
 * A new account is told to check its email. The link in that email works once, and comes back to the address the form
 * gave, with a code. Only the browser that asked can swap the code for a session, as it alone holds what the code was
 * asked with. A PIN signs in only the account it was set for, and only once its email is confirmed.
 * Nobody here is real and no email is sent: a test reads the link at /sent-link. A sample reader has no PIN.
 */
function makeJoining() {
  /** By email: the account, its PIN, what the code was asked with, the link's token and the code it gave. */
  const joined = new Map();
  const refuse = (status, error_code, msg) => [status, { code: status, error_code, msg }];
  const matches = (asked, verifier) =>
    Boolean(asked) && typeof verifier === 'string' && (asked === verifier || asked === createHash('sha256').update(verifier).digest('base64url'));
  return {
    startAgain: () => joined.clear(),
    /** The link the email would carry, for a test to open. */
    sentLink(origin, email) {
      const entry = joined.get(String(email ?? '').toLowerCase());
      if (!entry) return [404, { error: 'no link was sent to this address' }];
      return [200, { link: `${origin}/auth/v1/verify?token=${entry.token}&type=signup&redirect_to=${encodeURIComponent(entry.redirectTo ?? '')}` }];
    },
    /** Answers a request to the sign-in service, or nothing when it is not one of these. `users` is the sample's list, which a new account joins. */
    answer(users, method, url, body) {
      const sent = method === 'POST' && body ? JSON.parse(body) : {};
      if (method === 'POST' && url.pathname === '/auth/v1/signup') {
        const email = String(sent.email ?? '').toLowerCase();
        if (users.some((user) => user.email === email) && !joined.has(email)) return refuse(422, 'user_already_exists', 'User already registered');
        const user = {
          id: randomUUID(),
          email,
          aud: 'authenticated',
          role: 'authenticated',
          app_metadata: { provider: 'email' },
          user_metadata: sent.data ?? {},
          created_at: new Date().toISOString(),
          email_confirmed_at: null,
        };
        const before = users.findIndex((candidate) => candidate.email === email);
        if (before >= 0) users.splice(before, 1);
        users.push(user);
        joined.set(email, { user, pin: sent.password, asked: sent.code_challenge ?? null, token: randomUUID(), code: null, used: false, redirectTo: url.searchParams.get('redirect_to') });
        return [200, user];
      }
      if (method === 'GET' && url.pathname === '/auth/v1/verify') {
        const entry = [...joined.values()].find((candidate) => candidate.token === url.searchParams.get('token'));
        if (!entry || !entry.redirectTo) return refuse(403, 'otp_expired', 'Email link is invalid or has expired');
        const back = new URL(entry.redirectTo);
        if (entry.used) {
          back.searchParams.set('error', 'access_denied');
          back.searchParams.set('error_code', 'otp_expired');
          back.searchParams.set('error_description', 'Email link is invalid or has expired');
        } else {
          entry.used = true;
          entry.user.email_confirmed_at = new Date().toISOString();
          entry.code = randomUUID();
          back.searchParams.set('code', entry.code);
        }
        return [303, undefined, { location: back.href }];
      }
      if (method === 'POST' && url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'pkce') {
        const entry = [...joined.values()].find((candidate) => candidate.code && candidate.code === sent.auth_code);
        if (!entry) return refuse(404, 'flow_state_not_found', 'invalid flow state, no valid flow state found');
        if (!matches(entry.asked, sent.code_verifier)) return refuse(400, 'bad_code_verifier', 'code challenge does not match previously saved code verifier');
        entry.code = null;
        return [200, sessionFor(entry.user)];
      }
      if (method === 'POST' && url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
        const entry = joined.get(String(sent.email ?? '').toLowerCase());
        if (!entry || typeof sent.password !== 'string' || entry.pin !== sent.password) return refuse(400, 'invalid_credentials', 'Invalid login credentials');
        if (!entry.user.email_confirmed_at) return refuse(400, 'email_not_confirmed', 'Email not confirmed');
        return [200, sessionFor(entry.user)];
      }
      return null;
    },
  };
}

/** The session the browser client and the server both read from the cookie. */
export function sessionFor(user) {
  return {
    access_token: tokenFor(user.id),
    token_type: 'bearer',
    expires_in: 31536000,
    expires_at: 4102444800,
    refresh_token: `refresh-${user.id}`,
    user,
  };
}

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'and', 'or', 'not.and', 'not.or']);

function same(cell, text) {
  if (cell === null || cell === undefined) return text === 'null';
  return String(cell) === text;
}

function compare(cell, text) {
  const a = Number(cell);
  const b = Number(text);
  if (cell !== null && cell !== '' && Number.isFinite(a) && Number.isFinite(b)) return a - b;
  return String(cell ?? '').localeCompare(text);
}

function list(text) {
  return text.replace(/^\(|\)$/g, '').split(',').map((item) => item.replace(/^"|"$/g, ''));
}

/** One PostgREST filter, such as eq.5, in.(a,b), is.null, not.is.null, gte.2026-01-01, cs.{a,b} (a list that holds each). */
function passes(cell, filter) {
  const negate = filter.startsWith('not.');
  const [op, ...rest] = (negate ? filter.slice(4) : filter).split('.');
  const text = rest.join('.');
  let ok = true;
  if (op === 'eq') ok = same(cell, text);
  else if (op === 'neq') ok = !same(cell, text);
  else if (op === 'is') ok = text === 'null' ? cell === null || cell === undefined : String(cell) === text;
  else if (op === 'in') ok = list(text).some((item) => same(cell, item));
  else if (op === 'gt') ok = compare(cell, text) > 0;
  else if (op === 'gte') ok = compare(cell, text) >= 0;
  else if (op === 'lt') ok = compare(cell, text) < 0;
  else if (op === 'lte') ok = compare(cell, text) <= 0;
  else if (op === 'cs') ok = Array.isArray(cell) && text.replace(/^\{|\}$/g, '').split(',').map((item) => item.replace(/^"|"$/g, '')).every((item) => cell.includes(item));
  return negate ? !ok : ok;
}

/** The parts of a PostgREST list, split at the commas that are not inside brackets. */
function parts(text) {
  const out = [''];
  let depth = 0;
  for (const letter of text) {
    if (letter === ',' && depth === 0) {
      out.push('');
      continue;
    }
    if (letter === '(') depth += 1;
    if (letter === ')') depth -= 1;
    out[out.length - 1] += letter;
  }
  return out;
}

/** One part of an `or`, such as a.is.null or and(a.not.is.null,b.is.null). */
export function holds(row, part) {
  const group = /^(and|or)\((.*)\)$/.exec(part);
  if (group) return parts(group[2])[group[1] === 'and' ? 'every' : 'some']((each) => holds(row, each));
  const dot = part.indexOf('.');
  return passes(row[part.slice(0, dot)], part.slice(dot + 1));
}

/** Rows of one table after the request's filters, order and limit. A filter on a column no sample row has is ignored. */
export function read(rows, params) {
  let out = rows;
  for (const [column, filter] of params) {
    if (RESERVED.has(column)) continue;
    if (!rows.some((row) => column in row)) continue;
    out = out.filter((row) => passes(row[column], filter));
  }
  for (const order of (params.get('order') ?? '').split(',').filter(Boolean).reverse()) {
    const [column, direction] = order.split('.');
    out = [...out].sort((a, b) => compare(a[column], String(b[column] ?? '')) * (direction === 'desc' ? -1 : 1));
  }
  const offset = Number(params.get('offset') ?? 0);
  const limit = params.get('limit');
  return out.slice(offset, limit === null ? undefined : offset + Number(limit));
}

/**
 * What `save_paper_fill` does (migration 134), as far as the app can see: the trade, the position and the idea in one
 * step, and the same order never twice. The idea carries its trade, as the app's own read of it embeds one, with the day
 * its price is from under the name that read gives it.
 */
function savePretendBuy(tables, userId, asked) {
  const before = tables.paper_trades.find((trade) => trade.user_id === userId && trade.source_order_id === asked.p_order_id);
  if (before) return [{ saved_trade_id: before.id, already_saved: true }];
  const trade = {
    id: `90000000-0000-4000-8000-${String(tables.paper_trades.length + 1).padStart(12, '0')}`, user_id: userId, paper_account_id: asked.p_account_id,
    source_order_id: asked.p_order_id, symbol: asked.p_symbol, quantity: asked.p_quantity, entry_price: asked.p_fill_price, fees: asked.p_fee,
    exit_time: null, exit_price: null, realised_pnl: null, price_day: asked.p_signal?.priceDay ?? null,
    // The tags the buy sheet showed, as the real read gives them from the trade's snapshot.
    reasons: asked.p_signal?.reasons ?? null,
  };
  tables.paper_trades.push(trade);
  tables.paper_positions.push({ paper_account_id: asked.p_account_id, user_id: userId, symbol: asked.p_symbol, quantity: asked.p_quantity, average_price: asked.p_fill_price });
  if (asked.p_idea) {
    const unread = Object.fromEntries(['index_exit_price', 'stop_reached_on', 'target_reached_on', 'levels_checked_to', ...[5, 20, 60].flatMap((days) => [`return_${days}d`, `index_return_${days}d`])].map((column) => [column, null]));
    tables.paper_trade_ideas.push({
      paper_trade_id: trade.id, user_id: userId, symbol: trade.symbol, bought_at: new Date().toISOString(), currency: null, entry_price: null, index_symbol: null, index_entry_price: null,
      ...unread, ...asked.p_idea, paper_trades: trade,
    });
  }
  return [{ saved_trade_id: trade.id, already_saved: false }];
}

/**
 * What the app's own writes to a reader's holdings do, as far as it can see: a new holding gets an id and its times, and a
 * change lands on the rows its filters name. Only the reader's own rows are written, as the database's row rules have it.
 * The database also refuses a second holding of one name at the same price on the same day. No sample reader adds one, so that is not here.
 */
function keepHoldings(rows, reader, method, sent, params) {
  const at = new Date().toISOString();
  if (method === 'POST') {
    const asked = [sent].flat();
    if (!reader || asked.some((row) => row?.user_id !== reader)) {
      return { status: 403, body: { code: '42501', details: null, hint: null, message: 'new row violates row-level security policy for table "portfolio_positions"' } };
    }
    const made = asked.map((row, index) => ({
      id: `70000000-0000-4000-8000-${String(rows.length + index + 1).padStart(12, '0')}`,
      brokerage_fee: 0, purchase_date: null, notes: null, is_active: true, created_at: at, updated_at: at, ...row,
    }));
    rows.push(...made);
    return { status: 201, rows: made };
  }
  const own = read(rows, params).filter((row) => row.user_id === reader);
  for (const row of own) Object.assign(row, sent, { updated_at: at });
  return { status: 200, rows: own };
}

/** What `save_account_goal` and `clear_account_goal` do (migration 132): the plan and the older Money goal figure change together. */
function keepGoal(tables, userId, asked) {
  tables.account_goals = tables.account_goals.filter((row) => row.user_id !== userId);
  if (asked) {
    tables.account_goals.push({
      user_id: userId, target_kind: asked.p_kind, target_value: asked.p_target_value, target_date: asked.p_target_date, starting_amount: asked.p_starting_amount,
      started_on: asked.p_started_on, monthly_addition: asked.p_monthly_addition, addition_day: asked.p_addition_day, currency: asked.p_currency,
    });
  }
  const profile = tables.operator_profiles.find((row) => row.user_id === userId);
  if (profile) profile.goal_target_amount = asked?.p_kind === 'amount' ? asked.p_target_value : null;
  // Saving writes the monthly amount too; clearing leaves it.
  if (profile && asked) profile.monthly_contribution = asked.p_monthly_addition;
}

/**
 * The made-up scan (`scan` in rows.json), opened out into the tables the app reads: each name with its newest signal, its
 * newest and older stored price, and what its filings gave. Only the readers it is for see its names.
 */
export function openScan(tables, scan, now) {
  const ago = (days) => new Date(now - days * 86_400_000).toISOString();
  // Their scan stands in place of the few names every other reader shares.
  for (const row of tables.stock_tickers) row.not_for = [row.not_for ?? [], scan.only_for].flat();
  for (const only_for of scan.only_for) {
    for (const [symbol, company, price, move, threeMonths] of scan.names) {
      tables.stock_tickers.push({
        only_for, symbol, company_name: company, name: company, is_active: true, exchange: 'NYSE', currency: 'USD',
        newest: [{ close: price }], older: threeMonths === null ? [] : [{ close: price / (1 + threeMonths / 100) }],
        stock_signals: [{
          symbol, timeframe: '1h', candle_time: ago(1 / 24), signal_score: 60, signal_type: 'Hourly scan', signal_status: 'watchlist', previous_signal_score: 58,
          signal_score_delta: 2, action_state: 'watch', lifecycle_state: 'unchanged', explanation: null,
          raw_payload: { close: price, ...(move === null ? {} : { price_change_1d: move }), rsi_14: 50, previous_rsi_14: 49, rsi_delta: 1, macd_histogram: 0.1, previous_macd_histogram: 0.05, macd_histogram_slope: 0.05, macd_state: 'Bullish', volume_ratio: 1 },
        }],
      });
    }
  }
  Object.assign(tables, companyRows(scan, now));
  tables.company_values = scan.names.map(([symbol, , price, , , worth, perDollar]) => {
    const shares = (worth ?? 100) * 1e9 / price;
    const loss = perDollar === 'loss';
    return {
      symbol, read_at: ago(1), price_at_read: price, cover_on: ago(40).slice(0, 10), profit_from: ago(425).slice(0, 10), profit_to: ago(60).slice(0, 10),
      diluted_shares: shares, cover_shares: worth === null ? null : shares, no_value_reason: worth === null ? 'foreign_accounts' : null,
      profit_usd: loss ? -1e9 : perDollar === null ? null : (price * shares) / perDollar, no_profit_reason: perDollar === null ? 'foreign_accounts' : null,
    };
  });
}

/**
 * What `log_buy_trade` (migration 131) and `log_buy_trade_day_unknown` (138) do with a first buy of a name, as far as
 * the app can see: the holding, the trade and the cash. With no day given the first dates it today, and the second
 * leaves it with none. No sample reader buys a name they already hold, so that is refused, not guessed.
 */
function saveBuy(tables, userId, asked, { dayUnknown }) {
  const refuse = (message) => ({ status: 400, body: { code: 'P0001', message } });
  const money = tables.operator_profiles.find((row) => row.user_id === userId);
  const base = tables.profiles.find((row) => row.id === userId)?.base_currency;
  if (money?.cash_available == null) return refuse('Set available cash in onboarding before logging trades.');
  if (asked.p_currency !== base) return refuse(`Cross-currency trade not supported yet: ${asked.p_symbol} trades in ${asked.p_currency}, but your account is in ${base}. Adjust the holding in Portfolio manually for now.`);
  if (money.cash_available < asked.p_notional) return refuse(`Not enough available cash. You have ${money.cash_available}.`);
  if (tables.portfolio_positions.some((row) => row.user_id === userId && row.symbol === asked.p_symbol)) return refuse('The stand-in only knows a first buy.');
  const at = new Date().toISOString();
  const day = dayUnknown ? null : asked.p_traded_on ?? at.slice(0, 10);
  const id = (kind, rows) => `${kind}0000000-0000-4000-8000-${String(rows.length + 1).padStart(12, '0')}`;
  const holding = {
    id: id(7, tables.portfolio_positions), user_id: userId, symbol: asked.p_symbol, quantity: asked.p_quantity_delta, average_buy_price: asked.p_fill_price, brokerage_fee: asked.p_fee ?? 0,
    currency: asked.p_currency, purchase_date: day, notes: `Created from chat trade log on ${at.slice(0, 10)}`, is_active: true, created_at: at, updated_at: at,
  };
  const trade = {
    id: id(8, tables.user_trade_logs), user_id: userId, portfolio_position_id: holding.id, symbol: asked.p_symbol, side: 'buy', notional_value: asked.p_notional, quantity_delta: asked.p_quantity_delta,
    fill_price: asked.p_fill_price, cash_delta: -asked.p_notional, status: 'applied', source: asked.p_source, currency: asked.p_currency, traded_on: day, created_at: at, undone_at: null,
  };
  tables.portfolio_positions.push(holding);
  tables.user_trade_logs.push(trade);
  money.cash_available -= asked.p_notional;
  return { status: 200, body: { id: trade.id, symbol: trade.symbol, currency: trade.currency, tradedOn: day, cashAvailable: money.cash_available, ...(dayUnknown ? { holdingHasDay: false } : {}) } };
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,HEAD,POST,PATCH,PUT,DELETE,OPTIONS',
  'access-control-expose-headers': 'content-range',
};

export function startStandIn({ port = STAND_IN_PORT, rowsFile = join(HERE, 'rows.json'), logFile = process.env.REQUEST_LOG } = {}) {
  // "@now-2h" in a sample row is a time that long before the run, so "Today" and "Yesterday" stay true.
  const started = Date.now();
  const UNIT = { m: 60_000, h: 3_600_000, d: 86_400_000 };
  const sample = () => {
    const rows = JSON.parse(readFileSync(rowsFile, 'utf8'), (_key, value) => {
      const ago = typeof value === 'string' ? /^@now(?:-(\d+)([mhd]))?$/.exec(value) : null;
      return ago ? new Date(started - Number(ago[1] ?? 0) * UNIT[ago[2] ?? 'm']).toISOString() : value;
    });
    for (const [table, more] of Object.entries(twinRows(started, rows.users))) rows.tables[table] = [...(rows.tables[table] ?? []), ...more];
    if (rows.scan) openScan(rows.tables, rows.scan, started);
    Object.assign(rows.tables, worldRows(started), themeRows(started));
    for (const [table, more] of [goalRows(started), practiceRows(started)].flatMap((made) => Object.entries(made))) rows.tables[table] = [...(rows.tables[table] ?? []), ...more];
    for (const [table, more] of Object.entries(newsRows(started))) rows.tables[table] = [...(rows.tables[table] ?? []), ...more];
    // The loop's rows also hold the readers of the monthly goal check-in (goal-monthly.loop.ts), on the loop's fixed day.
    if (rowsFile.endsWith('loop-rows.json')) {
      const monthly = JSON.parse(readFileSync(join(HERE, 'goal-monthly-rows.json'), 'utf8'));
      rows.users = [...rows.users, ...monthly.users];
      for (const [table, more] of Object.entries(monthly.tables)) rows.tables[table] = [...(rows.tables[table] ?? []), ...more];
    }
    return rows;
  };
  let data = sample();
  if (logFile) {
    mkdirSync(dirname(logFile), { recursive: true });
    writeFileSync(logFile, '');
  }
  const note = (line) => logFile && appendFileSync(logFile, `${line}\n`);
  // The made-up shared store, for the one copy of the app that is given its address (store-stand-in.mjs).
  const store = makeStore(updatesStore());
  const joining = makeJoining();

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, `http://${request.headers.host}`);
    const send = (status, body, headers = {}) => {
      response.writeHead(status, { 'content-type': 'application/json', ...CORS, ...headers });
      response.end(request.method === 'HEAD' || body === undefined ? undefined : JSON.stringify(body));
    };
    let body = '';
    for await (const part of request) body += part;
    const reader = userIdIn(request.headers.authorization);
    if (request.method === 'OPTIONS') return send(204);
    if (url.pathname === '/') return send(200, { standIn: true });
    if (url.pathname === '/store' && request.method === 'POST') return send(...store.answer(body));
    if (url.pathname === '/store-away') {
      store.away(url.searchParams.get('on') === '1');
      return send(200, { away: url.searchParams.get('on') === '1' });
    }
    if (url.pathname === '/start-again') {
      data = sample();
      joining.startAgain();
      return send(200, { startedAgain: true });
    }
    if (url.pathname === '/sent-link' && request.method === 'GET') return send(...joining.sentLink(`http://${request.headers.host}`, url.searchParams.get('email')));

    if (url.pathname.startsWith('/auth/v1/')) {
      // Joining and signing in through the form. The PIN and the address are never written to the log.
      const joiningAnswer = joining.answer(data.users, request.method, url, body);
      if (joiningAnswer) {
        note(`auth ${request.method} ${url.pathname} ${url.searchParams.get('grant_type') ?? ''} -> ${joiningAnswer[0]}`);
        return send(...joiningAnswer);
      }
      const user = data.users.find((candidate) => candidate.id === userIdIn(request.headers.authorization));
      if (url.pathname === '/auth/v1/user' && request.method === 'GET') {
        note(`auth user ${user ? user.id : 'nobody'}`);
        return user ? send(200, user) : send(401, { code: 401, error_code: 'bad_jwt', msg: 'no sample reader has this session' });
      }
      note(`auth ${request.method} ${url.pathname} (answered empty)`);
      return send(200, {});
    }

    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const name = url.pathname.slice('/rest/v1/rpc/'.length);
      if (name === 'save_account_goal' || name === 'clear_account_goal') {
        note(`rpc ${name} kept`);
        keepGoal(data.tables, reader, name === 'save_account_goal' ? JSON.parse(body) : null);
        return send(200, null);
      }
      if (name === 'save_paper_fill') {
        note(`rpc ${name} kept`);
        return send(200, savePretendBuy(data.tables, reader, JSON.parse(body)));
      }
      if ((name === 'log_buy_trade' || name === 'log_buy_trade_day_unknown') && reader && data.tables.user_trade_logs) {
        const saved = saveBuy(data.tables, reader, JSON.parse(body), { dayUnknown: name === 'log_buy_trade_day_unknown' });
        note(`rpc ${name} ${saved.status === 200 ? 'kept' : 'refused'}`);
        return send(saved.status, saved.body);
      }
      const known = name in (data.rpc ?? {});
      note(`rpc ${name} ${known ? 'sample' : 'NO SAMPLE, answered null'}`);
      return send(200, known ? data.rpc[name] : null);
    }

    if (url.pathname.startsWith('/rest/v1/')) {
      const table = url.pathname.slice('/rest/v1/'.length);
      const known = table in data.tables;
      // One reader's engine runs cannot be read, so the Model Lab's failed read has a picture too.
      if (table === 'emerging_winner_runs' && reader === data.users.find((user) => user.email === 'missed-reader@example.test')?.id) {
        note(`read ${table} -> failed on purpose`);
        return send(500, { code: 'XX000', details: null, hint: null, message: 'made-up failure' });
      }
      if (request.method === 'PATCH' && table === 'paper_trade_ideas') {
        const rows = read(data.tables[table], url.searchParams);
        for (const row of rows) Object.assign(row, JSON.parse(body));
        note(`write ${table} (kept, ${rows.length})`);
        // The nightly job's client asks for the rows back, and the app's does not.
        return (request.headers.prefer ?? '').includes('return=representation') ? send(200, rows) : send(204);
      }
      // A holding added, changed or removed (holdings-kept.loop.ts), with the loop's rows only: the pictures share one stand-in and none may change another's book.
      if ((request.method === 'POST' || request.method === 'PATCH') && table === 'portfolio_positions' && data.tables.user_trade_logs) {
        const kept = keepHoldings(data.tables[table], reader, request.method, JSON.parse(body), url.searchParams);
        note(`write ${request.method} ${table} (${kept.rows ? `kept, ${kept.rows.length}` : 'refused'})`);
        if (!kept.rows) return send(kept.status, kept.body);
        if (!(request.headers.prefer ?? '').includes('return=representation')) return send(request.method === 'POST' ? 201 : 204);
        if (!(request.headers.accept ?? '').includes('vnd.pgrst.object')) return send(kept.status, kept.rows);
        if (kept.rows.length !== 1) return send(406, { code: 'PGRST116', details: `The result contains ${kept.rows.length} rows`, hint: null, message: 'JSON object requested, multiple (or no) rows returned' });
        return send(kept.status, kept.rows[0]);
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        note(`write ${request.method} ${table} (not kept)`);
        return send(request.method === 'POST' ? 201 : 200, []);
      }
      // The nightly job asks which pretend buys are still open with an `or`. On every other table one is still ignored.
      const either = table === 'paper_trade_ideas' ? url.searchParams.get('or') : null;
      const seen = (data.tables[table] ?? []).filter((row) => (!row.only_for || row.only_for === reader) && ![row.not_for ?? []].flat().includes(reader));
      const rows = read(either ? seen.filter((row) => holds(row, `or${either}`)) : seen, url.searchParams);
      note(`read ${table} ${url.search} -> ${rows.length} of ${(data.tables[table] ?? []).length}${known ? '' : ' NO SAMPLE ROWS'}`);
      const range = { 'content-range': `${rows.length ? `0-${rows.length - 1}` : '*'}/${rows.length}` };
      if ((request.headers.accept ?? '').includes('vnd.pgrst.object')) {
        if (rows.length === 0) return send(406, { code: 'PGRST116', details: 'The result contains 0 rows', hint: null, message: 'JSON object requested, multiple (or no) rows returned' });
        return send(200, rows[0], range);
      }
      return send(200, rows, range);
    }

    note(`other ${request.method} ${url.pathname} (answered empty)`);
    return send(200, {});
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject); // a port already taken, say
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { ROWS_FILE } = process.env;
  await startStandIn(ROWS_FILE ? { rowsFile: join(HERE, ROWS_FILE) } : {});
  console.log(`stand-in for Supabase on http://127.0.0.1:${STAND_IN_PORT}`);
}

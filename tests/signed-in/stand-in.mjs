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
 *   - table reads (/rest/v1/<table>), from rows.json, with the plain filters the app uses
 *   - everything else with an empty answer, so a write or an unknown call does nothing
 * It never keeps a write, unless it is started to (KEEP_WRITES=1, for the loop test: keeps.mjs). Every request is
 * listed in REQUEST_LOG, so a screen that asks for a table with no sample rows can be seen.
 */
import { createServer } from 'node:http';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { call, knows, write } from './keeps.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const STAND_IN_PORT = 54399;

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

/** One PostgREST filter, such as eq.5, in.(a,b), is.null, not.is.null, gte.2026-01-01. */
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
  return negate ? !ok : ok;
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

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,HEAD,POST,PATCH,PUT,DELETE,OPTIONS',
  'access-control-expose-headers': 'content-range',
};

export function startStandIn({ port = STAND_IN_PORT, rowsFile = join(HERE, 'rows.json'), logFile = process.env.REQUEST_LOG, keep = false, now = () => new Date().toISOString() } = {}) {
  // "@now-2h" in a sample row is a time that long before the run, so "Today" and "Yesterday" stay true.
  const started = Date.now();
  const UNIT = { m: 60_000, h: 3_600_000, d: 86_400_000 };
  const sample = () => JSON.parse(readFileSync(rowsFile, 'utf8'), (_key, value) => {
    const ago = typeof value === 'string' ? /^@now(?:-(\d+)([mhd]))?$/.exec(value) : null;
    return ago ? new Date(started - Number(ago[1] ?? 0) * UNIT[ago[2] ?? 'm']).toISOString() : value;
  });
  let data = sample();
  if (logFile) {
    mkdirSync(dirname(logFile), { recursive: true });
    writeFileSync(logFile, '');
  }
  const note = (line) => logFile && appendFileSync(logFile, `${line}\n`);

  const sentBy = async (request) => {
    const parts = [];
    for await (const part of request) parts.push(part);
    const text = Buffer.concat(parts).toString();
    return text ? JSON.parse(text) : {};
  };

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, `http://${request.headers.host}`);
    const send = (status, body, headers = {}) => {
      response.writeHead(status, { 'content-type': 'application/json', ...CORS, ...headers });
      response.end(request.method === 'HEAD' || body === undefined ? undefined : JSON.stringify(body));
    };
    const sent = keep && request.method !== 'GET' && request.method !== 'HEAD' ? await sentBy(request).catch(() => ({})) : null;
    request.resume();
    if (request.method === 'OPTIONS') return send(204);
    if (url.pathname === '/') return send(200, { standIn: true });
    // The sample rows again, as they were at the start: each loop test, and each second try of one, begins there.
    if (keep && url.pathname === '/start-again') {
      data = sample();
      return send(200, { startedAgain: true });
    }

    if (url.pathname.startsWith('/auth/v1/')) {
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
      if (keep && knows(name)) {
        const answer = call(data, name, userIdIn(request.headers.authorization), sent, now());
        note(`rpc ${name} kept, answered ${answer.status}`);
        return send(answer.status, answer.body);
      }
      const known = name in (data.rpc ?? {});
      note(`rpc ${name} ${known ? 'sample' : 'NO SAMPLE, answered null'}`);
      return send(200, known ? data.rpc[name] : null);
    }

    if (url.pathname.startsWith('/rest/v1/')) {
      const table = url.pathname.slice('/rest/v1/'.length);
      const known = table in data.tables;
      if (keep && sent) {
        const wrote = write(data, table, request.method, sent, request.method === 'PATCH' ? read(data.tables[table] ?? [], url.searchParams) : []);
        note(`write ${request.method} ${table} kept, ${wrote.length} rows`);
        const one = (request.headers.accept ?? '').includes('vnd.pgrst.object');
        return send(request.method === 'POST' ? 201 : 200, one ? wrote[0] : wrote);
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        note(`write ${request.method} ${table} (not kept)`);
        return send(request.method === 'POST' ? 201 : 200, []);
      }
      const rows = read(data.tables[table] ?? [], url.searchParams);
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
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { ROWS_FILE, KEEP_WRITES, STARTS_AT } = process.env;
  // With STARTS_AT its clock begins there, as the app's does (fixed-day.cjs), so a trade is stamped on the same day.
  const ahead = STARTS_AT ? Date.parse(STARTS_AT) - Date.now() : 0;
  await startStandIn({ ...(ROWS_FILE ? { rowsFile: join(HERE, ROWS_FILE) } : {}), keep: KEEP_WRITES === '1', now: () => new Date(Date.now() + ahead).toISOString() });
  console.log(`stand-in for Supabase on http://127.0.0.1:${STAND_IN_PORT}`);
}

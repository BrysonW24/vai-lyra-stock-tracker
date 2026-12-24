import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => store.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => void store.set(key, structuredClone(value)),
}));

import { readSecFilings } from '../filings-live';
import { readForm4FromSec } from '../form4';
import { companyNumber, sameCompany, tickerNumbers, TWO_COMPANIES } from '../identity';
import { SCANNED_NAMES } from '../names';
import { readSecCompany, readSecFundamentals } from '../read';

/**
 * A made-up ticker, ZZ, that SEC's list gives to two companies (the fault measured on 24 Dec 2026 was
 * "S": Sprint beside SentinelOne). No reply here was fetched; each is the shape SEC answers with.
 */
const NOW = Date.parse('2026-12-07T00:00:00Z');
const [FIRST, SECOND] = SCANNED_NAMES.map(([symbol]) => symbol) as [string, string];
const facts = (cik: number) => ({ cik, entityName: 'A company', facts: { 'us-gaap': { Revenues: { units: { USD: [{ start: '2025-01-01', end: '2025-12-31', val: 1000, filed: '2026-02-03', form: '10-K', fp: 'FY' }] } } } } });
const index = (cik: number, tickers: string[]) => ({
  cik: String(cik).padStart(10, '0'),
  tickers,
  filings: { recent: { accessionNumber: ['0000000011-26-000001'], filingDate: ['2026-12-01'], form: ['10-Q'], primaryDocument: ['q.htm'], items: [''] } },
});
const sec = (tickers: unknown, answer: (url: string) => unknown) =>
  vi.fn(async (url: string | URL | Request, _init?: RequestInit) => Response.json(String(url).endsWith('company_tickers.json') ? tickers : answer(String(url))));
const asked = (fetchImpl: ReturnType<typeof sec>) => fetchImpl.mock.calls.map(([url]) => String(url)).filter((url) => !url.endsWith('company_tickers.json'));

beforeEach(() => store.clear());

describe('which company a ticker is', () => {
  it('drops a ticker SEC gives to two companies, and keeps one listed twice for the same company', () => {
    const map = tickerNumbers([
      { cik_str: 11, ticker: 'ZZ' },
      { cik_str: 22, ticker: 'ZZ' },
      { cik_str: 33, ticker: 'yy' },
      { cik_str: 33, ticker: 'YY' },
    ]);
    expect(companyNumber(map, 'ZZ')).toEqual({ state: 'two' });
    expect(companyNumber(map, 'YY')).toEqual({ state: 'one', cik: 33 });
    expect(companyNumber(map, 'XX')).toEqual({ state: 'none' });
  });

  it('stays dropped whichever order SEC lists the two in, and with a third listing', () => {
    for (const order of [[11, 22, 11], [22, 11, 22], [11, 11, 22]]) {
      expect(companyNumber(tickerNumbers(order.map((cik_str) => ({ cik_str, ticker: 'ZZ' }))), 'ZZ')).toEqual({ state: 'two' });
    }
  });

  it('never reads a company number from a word every object carries', () => {
    const map = tickerNumbers([{ cik_str: 11, ticker: 'ZZ' }]);
    for (const word of ['constructor', 'toString', '__proto__']) expect(companyNumber(map, word)).toEqual({ state: 'none' });
    expect(companyNumber({ ZZ: TWO_COMPANIES }, 'ZZ')).toEqual({ state: 'two' });
  });

  it('accepts a reply only for the company asked for, and for this ticker where the reply lists tickers', () => {
    expect(sameCompany({ cik: '0000000011', tickers: ['ZZ'] }, 11, 'ZZ')).toBe(true);
    expect(sameCompany({ cik: 11 }, 11, 'ZZ')).toBe(true);
    expect(sameCompany({ cik: 22, tickers: ['ZZ'] }, 11, 'ZZ')).toBe(false);
    expect(sameCompany({ cik: 11, tickers: ['QQ'] }, 11, 'ZZ')).toBe(false);
    expect(sameCompany({ tickers: ['ZZ'] }, 11, 'ZZ')).toBe(false);
    expect(sameCompany(null, 11, 'ZZ')).toBe(false);
    // A share class: readers write BRK.B, SEC writes BRK-B.
    expect(sameCompany({ cik: 11, tickers: ['BRK-A', 'BRK-B'] }, 11, 'BRK.B')).toBe(true);
  });
});

describe('a ticker map kept before this rule', () => {
  it('is not used: a map that guessed one of the two companies does not decide any read', async () => {
    // What the older code kept for a week: the last company listed, under the older keys.
    store.set('sec:tickers:all:v1', { ZZ: 22, [FIRST]: 22 });
    store.set('sec:tickers:v1', { [FIRST]: 22 });
    const twice = { 0: { cik_str: 11, ticker: 'ZZ' }, 1: { cik_str: 22, ticker: 'ZZ' }, 2: { cik_str: 11, ticker: FIRST }, 3: { cik_str: 22, ticker: FIRST } };
    const fetchImpl = sec(twice, (url) => (url.includes('submissions') ? index(22, ['ZZ', FIRST]) : facts(22)));
    expect(await readForm4FromSec('ZZ', { nowMs: NOW, fetchImpl, spacingMs: 0 })).toEqual({ status: 'unclear' });
    expect(await readSecCompany(FIRST, { nowMs: NOW, fetchImpl })).toMatchObject({ state: 'unclear' });
    expect((await readSecFilings({ nowMs: NOW, fetchImpl, spacingMs: 0 })).unclear).toContain(FIRST);
    expect(asked(fetchImpl)).toEqual([]);
  });
});

describe('insider trades for a ticker SEC lists twice', () => {
  it('says so and asks SEC for neither company', async () => {
    const fetchImpl = sec({ 0: { cik_str: 11, ticker: 'ZZ' }, 1: { cik_str: 22, ticker: 'ZZ' } }, () => index(11, ['ZZ']));
    expect(await readForm4FromSec('ZZ', { nowMs: NOW, fetchImpl, spacingMs: 0 })).toEqual({ status: 'unclear' });
    expect(asked(fetchImpl)).toEqual([]);
  });

  it('does not use an index that is another company\'s or does not list the ticker, and does not keep asking', async () => {
    for (const reply of [index(22, ['ZZ']), index(11, ['QQ'])]) {
      store.clear();
      const fetchImpl = sec({ 0: { cik_str: 11, ticker: 'ZZ' } }, () => reply);
      expect(await readForm4FromSec('ZZ', { nowMs: NOW, fetchImpl, spacingMs: 0 })).toEqual({ status: 'unclear' });
      // Only the index was asked for: no filing of the other company was opened.
      expect(asked(fetchImpl)).toHaveLength(1);
      // A second view gets the same answer without another request: never the wrong company, never a loop.
      expect(await readForm4FromSec('ZZ', { nowMs: NOW + 60_000, fetchImpl, spacingMs: 0 })).toEqual({ status: 'unclear' });
      expect(asked(fetchImpl)).toHaveLength(1);
    }
  });
});

describe('company figures for a ticker SEC lists twice', () => {
  const twice = { 0: { cik_str: 11, ticker: FIRST }, 1: { cik_str: 22, ticker: FIRST }, 2: { cik_str: 33, ticker: SECOND } };

  it('shows no figures for it, says why, and still reads the others', async () => {
    const fetchImpl = sec(twice, (url) => facts(Number(url.match(/CIK0*(\d+)\.json/)![1])));
    const board = await readSecFundamentals({ nowMs: NOW, fetchImpl, spacingMs: 0 });
    expect(board.rows[0]).toMatchObject({ symbol: FIRST, state: 'unclear' });
    expect(board.rows[1]).toMatchObject({ symbol: SECOND, state: 'ok', cik: 33 });
    expect(asked(fetchImpl).some((url) => /CIK0*(11|22)\.json/.test(url))).toBe(false);
  });

  it('says the same on the company\'s own page', async () => {
    const fetchImpl = sec(twice, () => facts(11));
    expect(await readSecCompany(FIRST, { nowMs: NOW, fetchImpl })).toMatchObject({ symbol: FIRST, state: 'unclear' });
    expect(asked(fetchImpl)).toEqual([]);
  });

  it('keeps no figure from a file that is another company\'s, and asks again only after a day', async () => {
    const fetchImpl = sec({ 0: { cik_str: 11, ticker: FIRST } }, () => facts(22));
    const board = await readSecFundamentals({ nowMs: NOW, fetchImpl, spacingMs: 0 });
    expect(board.rows[0]).toMatchObject({ symbol: FIRST, state: 'unclear' });
    expect(board.rows[0]).not.toHaveProperty('figures');
    expect(asked(fetchImpl)).toHaveLength(1);

    // Views inside the day, on the list and on the company's own page, ask SEC nothing more.
    await readSecFundamentals({ nowMs: NOW + 3_600_000, fetchImpl, spacingMs: 0 });
    expect(await readSecCompany(FIRST, { nowMs: NOW + 3_600_000, fetchImpl })).toMatchObject({ symbol: FIRST, state: 'unclear' });
    expect(asked(fetchImpl)).toHaveLength(1);

    // A day on it is read again, once, and a right answer is then used.
    const right = sec({ 0: { cik_str: 11, ticker: FIRST } }, () => facts(11));
    expect(await readSecCompany(FIRST, { nowMs: NOW + 25 * 3_600_000, fetchImpl: right })).toMatchObject({ symbol: FIRST, state: 'ok', cik: 11 });
  });

  it('says unclear on the company\'s own page when that page is the first to read the wrong file', async () => {
    const fetchImpl = sec({ 0: { cik_str: 11, ticker: FIRST } }, () => facts(22));
    expect(await readSecCompany(FIRST, { nowMs: NOW, fetchImpl })).toMatchObject({ symbol: FIRST, state: 'unclear' });
    expect(await readSecCompany(FIRST, { nowMs: NOW + 60_000, fetchImpl })).toMatchObject({ symbol: FIRST, state: 'unclear' });
    expect(asked(fetchImpl)).toHaveLength(1);
  });
});

describe('the filings list for a ticker SEC lists twice', () => {
  it('lists nothing for it and names it, and lists nothing from another company\'s index', async () => {
    const fetchImpl = sec(
      { 0: { cik_str: 11, ticker: FIRST }, 1: { cik_str: 22, ticker: FIRST }, 2: { cik_str: 33, ticker: SECOND } },
      // SECOND's index comes back as another company's.
      () => index(44, [SECOND]),
    );
    const board = await readSecFilings({ nowMs: NOW, fetchImpl, spacingMs: 0 });
    expect(board.unclear).toEqual([FIRST, SECOND]);
    expect(board.rows).toEqual([]);
    expect(asked(fetchImpl).some((url) => /CIK0*(11|22)\.json/.test(url))).toBe(false);
    // The wrong index is not asked for again on the next view.
    const once = asked(fetchImpl).length;
    await readSecFilings({ nowMs: NOW + 60_000, fetchImpl, spacingMs: 0 });
    expect(asked(fetchImpl)).toHaveLength(once);
  });

  it('lists the filing when the index is this company\'s and names this ticker', async () => {
    const fetchImpl = sec({ 0: { cik_str: 33, ticker: SECOND } }, () => index(33, [SECOND]));
    const board = await readSecFilings({ nowMs: NOW, fetchImpl, spacingMs: 0 });
    expect(board.unclear).toBeUndefined();
    expect(board.rows.map((row) => row.symbol)).toEqual([SECOND]);
  });
});

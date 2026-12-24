import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => store.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => void store.set(key, value),
}));

import { SCANNED_NAMES } from '@/lib/sec/names';
import { CompanyHealth } from '../CompanyHealth';

/** Made-up companies: ZZQ files yearly accounts, ZZF (a fund) files none. The figures are samples. */
const YEAR = new Date().getUTCFullYear() - 1;
const flow = (...vals: number[]) => ({
  units: { USD: vals.map((val, back) => ({ start: `${YEAR - back}-01-01`, end: `${YEAR - back}-12-31`, val, filed: `${YEAR + 1}-02-03`, form: '10-K', fp: 'FY' })) },
});
const held = (val: number) => ({ units: { USD: [{ end: `${YEAR}-12-31`, val, filed: `${YEAR + 1}-02-03`, form: '10-K', fp: 'FY' }] } });
const accounts = {
  cik: 901,
  facts: {
    'us-gaap': {
      Revenues: flow(1000, 900),
      NetIncomeLoss: flow(-20),
      NetCashProvidedByUsedInOperatingActivities: flow(200),
      PaymentsToAcquirePropertyPlantAndEquipment: flow(50),
      CashAndCashEquivalentsAtCarryingValue: held(80),
      LongTermDebt: held(300),
    },
  },
};
const asked: string[] = [];

beforeEach(() => {
  store.clear();
  asked.length = 0;
  vi.stubGlobal('fetch', async (url: string | URL | Request) => {
    const path = String(url);
    asked.push(path);
    if (path.endsWith('company_tickers.json')) return Response.json({ 0: { cik_str: 901, ticker: 'ZZQ' }, 1: { cik_str: 902, ticker: 'ZZF' } });
    return path.includes('CIK0000000901') ? Response.json(accounts) : Response.json({}, { status: 404 });
  });
});
afterEach(() => vi.unstubAllGlobals());

const shown = async (symbol: string) => {
  const card = await CompanyHealth({ symbol });
  return card ? renderToStaticMarkup(card) : '';
};

describe('the health checks on a stock\'s own page', () => {
  it('are there for a US stock that is not on the built-in list', async () => {
    expect(SCANNED_NAMES.some(([symbol]) => symbol === 'ZZQ')).toBe(false);
    const page = await shown('ZZQ');
    expect(page).toContain('Passes 3 of 4 checks, 1 not in the filing');
    expect(page).toContain(`year to 31 Dec ${YEAR}`);
  });

  it('say why there are none for a US fund, instead of showing nothing', async () => {
    expect(await shown('ZZF')).toContain('SEC has no recent US-dollar annual accounts under this ticker, so its health is not checked.');
  });

  it('are left out for a stock listed in Australia, and SEC is not asked', async () => {
    expect(await shown('ZZQ.AX')).toBe('');
    expect(asked).toEqual([]);
  });
});

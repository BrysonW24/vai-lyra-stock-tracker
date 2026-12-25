/**
 * Row 631: the fundamentals worker writes 99 snapshots a night and no screen read them. The ticker page now shows
 * the newest one, with its source and date, and says plainly when there is none.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => ({ result: { data: [] as unknown[] | null, error: null as unknown }, client: true, symbol: '' }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () =>
    query.client
      ? {
          from: () => ({
            select: () => ({
              eq: (_column: string, value: string) => {
                query.symbol = value;
                return { order: () => ({ limit: async () => query.result }) };
              },
            }),
          }),
        }
      : null,
}));

import { getTickerFundamentals, mapFundamentalsRow, type FundamentalsRow } from '@/lib/fundamentals-live';
import { FundamentalsPanel, fundamentalsLines } from '@/components/tickers/TickerFundamentals';

const ROW: FundamentalsRow = {
  symbol: 'nvda',
  snapshot_date: '2026-12-10',
  market_cap: '3100.5',
  revenue_growth_yoy: 126,
  gross_margin: '71.2',
  operating_margin: 54.1,
  eps_growth: null,
  pe: 52.3,
  forward_pe: null,
  price_to_sales: '28.4',
  ev_to_ebitda: null,
  source_name: 'Finnhub company profile and metrics, market value in USD',
  source_url: 'https://finnhub.io/docs/api/company-basic-financials',
  read_at: '2026-12-10T22:20:00Z',
};

describe('mapFundamentalsRow', () => {
  it('reads PostgREST numeric strings and keeps the source', () => {
    const f = mapFundamentalsRow(ROW)!;
    expect(f.symbol).toBe('NVDA');
    expect(f.marketCapBillions).toBe(3100.5);
    expect(f.grossMarginPct).toBe(71.2);
    expect(f.epsGrowthPct).toBeNull();
    expect(f.source).toEqual({ name: 'Finnhub company profile and metrics', url: 'https://finnhub.io/docs/api/company-basic-financials', readAt: '2026-12-10T22:20:00Z' });
  });

  it('a row with no figures is not a snapshot', () => {
    expect(mapFundamentalsRow({ symbol: 'X', snapshot_date: '2026-12-10', market_cap: null, pe: 'abc' })).toBeNull();
  });

  it('drops a link that is not https', () => {
    expect(mapFundamentalsRow({ ...ROW, source_url: 'javascript:alert(1)' })!.source?.url).toBeNull();
  });
});

describe('fundamentalsLines', () => {
  it('leaves blanks out and calls a loss-making P/E not meaningful', () => {
    const f = mapFundamentalsRow({ ...ROW, pe: -12 })!;
    const lines = fundamentalsLines(f);
    expect(lines.map((line) => line.label)).toEqual(['Market cap', 'Revenue growth', 'Gross margin', 'Operating margin', 'P/E', 'Price / sales']);
    expect(lines.find((line) => line.label === 'P/E')?.value).toBe('Not meaningful (loss)');
    expect(lines.find((line) => line.label === 'Market cap')?.value).toBe('$3.10T');
    expect(lines.find((line) => line.label === 'Revenue growth')?.value).toBe('+126.0%');
    for (const line of lines) expect(line.hint.length).toBeGreaterThan(10);
  });
});

describe('FundamentalsPanel', () => {
  it('shows the figures, the source link and the day Lyra stored them', () => {
    const html = renderToStaticMarkup(<FundamentalsPanel symbol="NVDA" read={{ status: 'ok', fundamentals: mapFundamentalsRow(ROW)! }} />);
    expect(html).toContain('Company figures');
    expect(html).toContain('71.2%');
    expect(html).toContain('href="https://finnhub.io/docs/api/company-basic-financials"');
    expect(html).toMatch(/<\/a>, stored Thu 10 Dec/);
    expect(html).not.toMatch(/\bbuy\b|\bsell\b/i);
    expect(html).not.toContain('—');
  });

  it('says when nothing is stored, and when the read failed', () => {
    expect(renderToStaticMarkup(<FundamentalsPanel symbol="ZZZ" read={{ status: 'none' }} />)).toContain('No company figures are stored for ZZZ yet.');
    expect(renderToStaticMarkup(<FundamentalsPanel symbol="ZZZ" read={{ status: 'unavailable' }} />)).toContain('could not be read just now');
  });

  it('draws nothing on Solo, which stores no company figures', () => {
    expect(renderToStaticMarkup(<FundamentalsPanel symbol="NVDA" read={{ status: 'no_database' }} />)).toBe('');
  });
});

describe('a market cap not known to be in US dollars', () => {
  const panel = (f: ReturnType<typeof mapFundamentalsRow>) => renderToStaticMarkup(<FundamentalsPanel symbol="TSM" read={{ status: 'ok', fundamentals: f! }} />);
  const old = { ...ROW, symbol: 'TSM', market_cap: '53550', source_name: 'Finnhub company profile and metrics' };

  it('is never drawn as dollars, and the panel says why and keeps the other figures', () => {
    const html = panel(mapFundamentalsRow(old, { TSM: 'TWD' }));
    expect(html).not.toContain('$53.55T');
    expect(html).not.toContain('>Market cap<');
    expect(html).toContain('Market cap is left out because its source gives it in TWD, not US dollars.');
    expect(html).toContain('52.3x');
  });

  it('is left out when nothing says what currency an older row is in', () => {
    const f = mapFundamentalsRow(old)!;
    expect(f.marketCapBillions).toBeNull();
    expect(panel(f)).toContain('its currency was not saved');
  });
});

describe('getTickerFundamentals', () => {
  beforeEach(() => {
    query.client = true;
    query.result = { data: [], error: null };
  });

  it('reads the newest row for the upper-case symbol', async () => {
    query.result = { data: [ROW], error: null };
    const read = await getTickerFundamentals('nvda');
    expect(query.symbol).toBe('NVDA');
    expect(read.status).toBe('ok');
  });

  it('none, unavailable and no database are told apart', async () => {
    expect((await getTickerFundamentals('X')).status).toBe('none');
    query.result = { data: null, error: { message: 'boom' } };
    expect((await getTickerFundamentals('X')).status).toBe('unavailable');
    query.client = false;
    expect((await getTickerFundamentals('X')).status).toBe('no_database');
  });
});

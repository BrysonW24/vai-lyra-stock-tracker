import { describe, expect, it } from 'vitest';
import { didNotLoadHeadline, figuresLine, insiderLine, moreHref, openPanels } from '@/lib/ticker-more';
import type { TickerFundamentals } from '@/lib/fundamentals-live';
import type { InsiderFilingsRead } from '@/lib/emerging-winner/insider-filings';

describe('the More about screen addresses', () => {
  it('opens nothing when nothing is named, and drops words it does not know', () => {
    expect(openPanels(undefined)).toEqual([]);
    expect(openPanels('')).toEqual([]);
    expect(openPanels('nonsense,<script>')).toEqual([]);
  });

  it('names the open panels in the screen order, each once', () => {
    expect(openPanels('insider,figures,insider')).toEqual(['figures', 'insider']);
    // The setup read and the figures behind the score, moved here from the stock page, come after the company's rows.
    expect(openPanels('chart,metrics,read,research')).toEqual(['research', 'read', 'metrics', 'chart']);
  });

  it('opens the chart for a full-setup link', () => {
    expect(openPanels(undefined, 'setup')).toEqual(['chart']);
    expect(openPanels('figures', 'setup')).toEqual(['figures', 'chart']);
  });

  it('a row opens its panel when shut and shuts it when open, keeping the rest', () => {
    expect(moreHref('NVDA', [], 'figures')).toBe('/tickers/NVDA/more?open=figures');
    expect(moreHref('NVDA', ['figures'], 'insider')).toBe('/tickers/NVDA/more?open=figures%2Cinsider');
    expect(moreHref('NVDA', ['figures', 'insider'], 'figures')).toBe('/tickers/NVDA/more?open=insider');
    expect(moreHref('NVDA', ['figures'], 'figures')).toBe('/tickers/NVDA/more');
  });

  it('keeps the setup view and encodes the symbol', () => {
    expect(moreHref('BRK-B', ['chart'], 'prices', 'setup')).toBe('/tickers/BRK-B/more?open=chart%2Cprices&view=setup');
    expect(moreHref('BHP.AX', [], 'chart')).toBe('/tickers/BHP.AX/more?open=chart');
  });

  it('shuts the chart that a full-setup link opened, and leaves it shut', () => {
    const open = openPanels(undefined, 'setup');
    expect(open).toEqual(['chart']);
    const shut = moreHref('NVDA', open, 'chart', 'setup');
    expect(shut).toBe('/tickers/NVDA/more');
    const next = new URL(shut, 'https://x.test').searchParams;
    expect(openPanels(next.get('open') ?? undefined, next.get('view') ?? undefined)).toEqual([]);
  });

  it('keeps the full-setup chart open while another row is opened', () => {
    const open = openPanels(undefined, 'setup');
    const next = new URL(moreHref('NVDA', open, 'figures', 'setup'), 'https://x.test').searchParams;
    expect(openPanels(next.get('open') ?? undefined, next.get('view') ?? undefined)).toEqual(['figures', 'chart']);
  });

  it('counts what did not load in words', () => {
    expect(didNotLoadHeadline(1)).toBe('One of these did not load.');
    expect(didNotLoadHeadline(2)).toBe('Two of these did not load.');
  });
});

const figures = (over: Partial<TickerFundamentals> = {}): TickerFundamentals => ({
  symbol: 'NVDA',
  snapshotDate: '2026-12-11',
  marketCapBillions: 4450,
  revenueGrowthPct: null,
  grossMarginPct: null,
  operatingMarginPct: null,
  epsGrowthPct: null,
  pe: 52.31,
  forwardPe: null,
  priceToSales: null,
  evToEbitda: null,
  source: null,
  ...over,
});

describe('what the closed company rows say, as the render draws them', () => {
  it('names market cap and P/E on Company figures when they are stored', () => {
    expect(figuresLine({ status: 'ok', fundamentals: figures() })).toBe('Market cap $4.45T · P/E 52.3x');
    expect(figuresLine({ status: 'ok', fundamentals: figures({ marketCapBillions: 12.34 }) })).toBe('Market cap $12.3B · P/E 52.3x');
    // A loss makes P/E not meaningful: the line leaves it off rather than print a negative multiple.
    expect(figuresLine({ status: 'ok', fundamentals: figures({ pe: -8 }) })).toBe('Market cap $4.45T');
    expect(figuresLine({ status: 'ok', fundamentals: figures({ marketCapBillions: null }) })).toBe('P/E 52.3x');
    expect(figuresLine({ status: 'ok', fundamentals: figures({ marketCapBillions: null, pe: null }) })).toBe('Reported figures, from the nightly read');
  });

  it('says whose figures they are when the source was kept, and names none beside no figure', () => {
    const source = { name: 'Finnhub company profile and metrics', url: null, readAt: null };
    expect(figuresLine({ status: 'ok', fundamentals: figures({ source }) })).toBe('Market cap $4.45T · P/E 52.3x · Finnhub');
    expect(figuresLine({ status: 'ok', fundamentals: figures({ marketCapBillions: null, pe: null, source }) })).toBe('Reported figures, from the nightly read');
  });

  it('says a failed read failed, and says when nothing is stored', () => {
    expect(figuresLine({ status: 'unavailable' })).toBe('Did not load');
    expect(figuresLine({ status: 'none' })).toBe('None stored yet');
    expect(figuresLine({ status: 'no_database' })).toBe('Reported figures, from the nightly read');
    expect(figuresLine(null)).toBe('Reported figures, from the nightly read');
  });

  const trades = (sides: Array<'buy' | 'sell'>, notRead = 0): InsiderFilingsRead => ({
    status: 'available',
    predictedAt: '2026-12-12T02:00:00Z',
    origin: 'sec',
    notRead,
    filings: [
      { filed: '2026-12-05', url: 'https://www.sec.gov/a', read_at: null, transactions: sides.map((side) => ({ date: '2026-12-01', side, shares: 100, price_usd: 120, value_usd: 12000 })) },
    ],
  });

  it('ends the 90 days on the Sydney day the trades were read, so an old read never says "the last 90 days"', () => {
    const read = { ...trades(['sell'], 2), predictedAt: '2026-11-10T20:00:00Z' } as InsiderFilingsRead;
    expect(insiderLine(read, { dated: true })).toBe('1 sale in the 90 days to 11 Nov 2026, more not read');
    expect(insiderLine(trades([]), { dated: true })).toBe('No open-market trades in the 90 days to 12 Dec 2026');
    expect(insiderLine(null, { dated: true })).toBe('Open-market trades in the last 90 days');
    expect(insiderLine({ status: 'unavailable' }, { dated: true })).toBe('Did not load');
  });

  it('counts the open-market purchases and sales on Insider trades', () => {
    expect(insiderLine(trades(['sell', 'sell']))).toBe('2 sales in the last 90 days');
    expect(insiderLine(trades(['buy']))).toBe('1 purchase in the last 90 days');
    expect(insiderLine(trades(['buy', 'sell', 'buy']))).toBe('2 purchases and 1 sale in the last 90 days');
    expect(insiderLine(trades([]))).toBe('No open-market trades in the last 90 days');
    // Filings SEC did not answer are said, so a count is never read as all of them.
    expect(insiderLine(trades(['sell'], 2))).toBe('1 sale in the last 90 days, more not read');
  });

  it('keeps the plain line when the trades are not known yet, and says a failed or non-US read', () => {
    expect(insiderLine(null)).toBe('Open-market trades in the last 90 days');
    expect(insiderLine({ status: 'unavailable' })).toBe('Did not load');
    expect(insiderLine({ status: 'not-us' })).toBe('None: Form 4 is a US filing');
  });
});

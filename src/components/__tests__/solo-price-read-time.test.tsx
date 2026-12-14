/**
 * Solo has no scanner. Its pages say when the price was read - never "Last scan", and never a
 * read time for a sample row that was not read at all.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

import { MetricStrip } from '@/components/MetricStrip';
import { TickerDetail } from '@/components/TickerDetail';
import { demoDashboardData } from '@/lib/demo-data';
import { applyLiveSignals } from '@/lib/live-signals';
import { buildSoloMarketDashboard } from '@/lib/local-dashboard';

const sample = demoDashboardData.signals[0];
const read = { ...sample, lastUpdated: new Date(Date.now() - 4 * 60_000).toISOString(), priceFinal: true };
const intel = { news: [], newsSource: 'sample' as const, events: [], eventsSource: 'sample' as const, pageMode: 'solo' as const };

afterEach(() => vi.unstubAllGlobals());

describe('Solo ticker page', () => {
  it('says what the price is as of and when it was fetched, with no scan wording', () => {
    const html = renderToStaticMarkup(<TickerDetail signal={{ ...read, priceDay: '2026-12-11' }} intel={intel} />);
    expect(html).toContain('At the close, Fri 11 Dec');
    expect(html).toMatch(/Prices: Yahoo Finance, read (\d{1,2} [A-Z][a-z]{2}, )?\d{1,2}:\d{2}(am|pm)/);
    expect(html).not.toMatch(/last scan|previous scan|two scans/i);
  });

  it('shows only the daily move - Solo has no hourly prices', () => {
    const html = renderToStaticMarkup(<TickerDetail signal={{ ...read, priceChange1h: Number.NaN, priceChange1d: -7.8 }} intel={intel} />);
    expect(html).not.toContain('1H');
    expect(html).toContain('-7.8%');
    expect(renderToStaticMarkup(<TickerDetail signal={read} intel={{ ...intel, pageMode: 'supabase' }} />)).toContain('1H / 1D');
  });

  it('claims no read time for a sample row', () => {
    const html = renderToStaticMarkup(<TickerDetail signal={{ ...sample, sample: true }} intel={intel} />);
    expect(html).toMatch(/Prices did not load just\snow\./);
    expect(html).not.toMatch(/read \d/);
    expect(html).not.toMatch(/months ago/);
  });

  it('on an account, a score read from daily prices says price read and previous day, not scan', () => {
    // The normal account row: data.ts overlays the daily recompute on every database row (scoredOn: 'daily').
    const html = renderToStaticMarkup(<TickerDetail signal={{ ...read, scoredOn: 'daily', priceDay: '2026-12-11' }} intel={{ ...intel, pageMode: 'supabase' }} />);
    expect(html).toContain('At the close, Fri 11 Dec');
    expect(html).toContain('Since the previous day');
    expect(html).not.toMatch(/last scan|previous hourly scan|two scans/i);
  });

  it('on an account, a row that kept the hourly scan says last scan and previous hourly scan', () => {
    // The recompute failed, so the row is the worker's stored 1h scan and its time is the scan time.
    const html = renderToStaticMarkup(<TickerDetail signal={read} intel={{ ...intel, pageMode: 'supabase' }} />);
    expect(html).toContain('Last scan');
    expect(html).toContain('previous hourly scan');
    expect(html).not.toMatch(/Price read|previous trading day/);
  });
});

describe('Solo home tile', () => {
  it('shows when prices were read instead of the sample run', () => {
    const data = buildSoloMarketDashboard(demoDashboardData, [read, { ...sample, sample: true }]);
    expect(data.latestRun.finishedAt).toBe(read.lastUpdated);
    expect(data.latestRun.tickersScanned).toBe(1); // the sample row was not read
    const html = renderToStaticMarkup(<MetricStrip data={data} soloMode />);
    expect(html).toContain('Prices read');
    expect(html).not.toMatch(/Hourly|US tech universe|months ago/);
  });
});

describe('the read time itself', () => {
  const bars = Array.from({ length: 260 }, (_, i) => 100 + Math.sin(i / 7) * 5);
  const chart = { chart: { result: [{ indicators: { quote: [{ close: bars, high: bars, low: bars, volume: bars }] } }] } };

  it('is when the price source answered, so a cached answer is not stamped as new', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(chart), { headers: { date: 'Mon, 07 Dec 2026 01:00:00 GMT' } }));
    const [row] = await applyLiveSignals([sample], 'demo');
    expect(row.lastUpdated).toBe('2026-12-07T01:00:00.000Z');
    expect(row.sample).toBeUndefined();
  });

  it('marks a recomputed row as read from daily bars, and leaves a database row that could not be recomputed as the hourly scan', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(chart), { headers: { date: 'Mon, 07 Dec 2026 01:00:00 GMT' } }));
    expect((await applyLiveSignals([sample], 'db'))[0].scoredOn).toBe('daily');
    vi.stubGlobal('fetch', async () => new Response('', { status: 500 }));
    const [kept] = await applyLiveSignals([sample], 'db');
    expect(kept.scoredOn).toBeUndefined();
    expect(kept.sample).toBeUndefined();
  });

  it('marks a row the source never answered for as sample', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 500 }));
    const [row] = await applyLiveSignals([sample], 'demo');
    expect(row.sample).toBe(true);
  });
});

describe('source to screen: ticker freshness and outcome wording', () => {
  it('the since panel says daily reads when the score was read from daily bars (account or Solo)', async () => {
    const { ScanDeltaPanel } = await import('@/components/tickers/ScanDeltaPanel');
    for (const html of [
      renderToStaticMarkup(<ScanDeltaPanel signal={{ ...read, scoredOn: 'daily' }} />),
      renderToStaticMarkup(<ScanDeltaPanel signal={read} solo />),
    ]) {
      expect(html).toContain('Since the previous day');
      expect(html).not.toMatch(/last scan|previous hourly scan|two scans/i);
    }
  });

  it('the since panel says hourly scan for a row that kept the worker scan (recompute failed)', async () => {
    const { ScanDeltaPanel } = await import('@/components/tickers/ScanDeltaPanel');
    const html = renderToStaticMarkup(<ScanDeltaPanel signal={{ ...read, scoredOn: 'hourly' }} />);
    expect(html).toContain('Since last scan');
    expect(html).toContain('previous hourly scan');
    expect(html).not.toMatch(/previous trading day/);
  });

  it('the past-similar-setups panel points to the measured track record, not "no live backtest"', async () => {
    const { OutcomeHistoryPanel } = await import('@/components/tickers/OutcomeHistoryPanel');
    const html = renderToStaticMarkup(<OutcomeHistoryPanel signalType="momentum_recovery_v1" signalStatus="watchlist_setup" />);
    expect(html).toContain('/track-record');
    expect(html).not.toMatch(/no live backtest|Illustrative/i);
  });

  it('the cadence tile does not call the scores hourly', () => {
    const data = { ...demoDashboardData, mode: 'supabase' as const };
    const html = renderToStaticMarkup(<MetricStrip data={data} />);
    expect(html).not.toMatch(/Hourly · market hrs/);
  });
});

describe('measured-outcome wording on the illustrative path', () => {
  it('names the median, never a bare "returned"', async () => {
    const { getOutcomeDistribution, formatOutcomeSummary } = await import('@/lib/outcomes');
    const text = formatOutcomeSummary(getOutcomeDistribution('momentum_recovery_v1', 'strong_setup'));
    expect(text).toContain('median 20-day return');
    expect(text).not.toMatch(/returned/);
  });
});

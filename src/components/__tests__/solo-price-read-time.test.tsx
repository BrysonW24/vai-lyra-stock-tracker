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
const read = { ...sample, lastUpdated: new Date(Date.now() - 4 * 60_000).toISOString() };
const intel = { news: [], newsSource: 'sample' as const, events: [], eventsSource: 'sample' as const, pageMode: 'solo' as const };

afterEach(() => vi.unstubAllGlobals());

describe('Solo ticker page', () => {
  it('says when the price was read, with no scan wording', () => {
    const html = renderToStaticMarkup(<TickerDetail signal={read} intel={intel} />);
    expect(html).toContain('Price read');
    expect(html).toContain('4 minutes ago');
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
    expect(html).toContain('Sample, not read');
    expect(html).not.toMatch(/months ago/);
  });

  it('says price read, not scan, with a scanner too: the time shown is when the price was read', () => {
    const html = renderToStaticMarkup(<TickerDetail signal={read} intel={{ ...intel, pageMode: 'supabase' }} />);
    expect(html).toContain('Price read');
    expect(html).not.toMatch(/last scan|previous scan|two scans/i);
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

  it('marks a row the source never answered for as sample', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 500 }));
    const [row] = await applyLiveSignals([sample], 'demo');
    expect(row.sample).toBe(true);
  });
});

describe('source to screen: ticker freshness and outcome wording', () => {
  it('the since panel says daily reads, never scans, with a scanner too', async () => {
    const { ScanDeltaPanel } = await import('@/components/tickers/ScanDeltaPanel');
    const html = renderToStaticMarkup(<ScanDeltaPanel signal={read} />);
    expect(html).toContain('Since the previous day');
    expect(html).not.toMatch(/last scan|previous scan|two scans|these two scans/i);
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

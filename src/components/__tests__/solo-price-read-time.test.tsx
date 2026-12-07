/**
 * Solo has no scanner. Its pages say when the price was read - never "Last scan", and never a
 * read time for a sample row that was not read at all.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

import { MetricStrip } from '@/components/MetricStrip';
import { TickerDetail, TickerHeader } from '@/components/TickerDetail';
import { demoDashboardData } from '@/lib/demo-data';
import { applyLiveSignals } from '@/lib/live-signals';
import { buildSoloMarketDashboard } from '@/lib/local-dashboard';

const sample = demoDashboardData.signals[0];
const read = { ...sample, lastUpdated: new Date(Date.now() - 4 * 60_000).toISOString() };
const intel = { news: [], newsSource: 'sample' as const, events: [], eventsSource: 'sample' as const, pageMode: 'solo' as const };

afterEach(() => vi.unstubAllGlobals());

/** The ticker page as it is laid out: the header, then the detail under the chart. */
const TickerPage = (props: Parameters<typeof TickerDetail>[0]) => (
  <>
    <TickerHeader signal={props.signal} solo={props.intel.pageMode === 'solo'} />
    <TickerDetail {...props} />
  </>
);

describe('Solo ticker page', () => {
  it('says when the price was read, with no scan wording', () => {
    const html = renderToStaticMarkup(<TickerPage signal={read} intel={intel} />);
    expect(html).toContain('Price read');
    expect(html).toContain('4 minutes ago');
    expect(html).not.toMatch(/last scan|previous scan|two scans/i);
  });

  it('shows only the daily move - Solo has no hourly prices', () => {
    const html = renderToStaticMarkup(<TickerPage signal={{ ...read, priceChange1h: Number.NaN, priceChange1d: -7.8 }} intel={intel} />);
    expect(html).not.toContain('Last hour');
    expect(html).toContain('-7.8%');
    expect(renderToStaticMarkup(<TickerPage signal={read} intel={{ ...intel, pageMode: 'supabase' }} />)).toContain('Last hour');
  });

  it('claims no read time for a sample row', () => {
    const html = renderToStaticMarkup(<TickerPage signal={{ ...sample, sample: true }} intel={intel} />);
    expect(html).toContain('Sample, not read');
    expect(html).not.toMatch(/months ago/);
  });

  it('keeps the scan wording where there is a scanner', () => {
    const html = renderToStaticMarkup(<TickerPage signal={read} intel={{ ...intel, pageMode: 'supabase' }} />);
    expect(html).toContain('Last scan');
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

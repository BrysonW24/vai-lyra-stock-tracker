/**
 * Row 381: the ticker page's move tile names 1H only where an hourly price exists. An account's score
 * is recomputed on daily bars, so a daily read shows "1D" alone, never "1H / 1D" with 1H as "-".
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

import { TickerDetail } from '@/components/TickerDetail';
import { demoDashboardData } from '@/lib/demo-data';
import type { SignalRow } from '@/types/scanner';

const base: SignalRow = { ...demoDashboardData.signals[0], lastUpdated: new Date().toISOString(), priceFinal: true, priceChange1d: -2.5 };
const account = { news: [], newsSource: 'sample' as const, events: [], eventsSource: 'sample' as const, pageMode: 'supabase' as const };
const solo = { ...account, pageMode: 'solo' as const };

function moveTile(signal: SignalRow, intel: typeof account | typeof solo): string {
  const html = renderToStaticMarkup(<TickerDetail signal={signal} intel={intel} />);
  const at = html.indexOf('-2.5%');
  expect(at, 'the daily move is on the page').toBeGreaterThan(-1);
  return html.slice(Math.max(0, at - 400), at + 10);
}

describe('the move tile on the ticker page (row 381)', () => {
  it('shows 1D alone on an account whose score is read from daily bars', () => {
    const tile = moveTile({ ...base, scoredOn: 'daily', priceChange1h: Number.NaN }, account);
    expect(tile).toContain('>1D<');
    expect(tile).not.toContain('1H');
    expect(tile).not.toMatch(/>-\s*\/|— \/|- \//);
  });

  it('shows 1D alone when a daily read still carries an old hourly figure', () => {
    const tile = moveTile({ ...base, scoredOn: 'daily', priceChange1h: 0.4 }, account);
    expect(tile).not.toContain('1H');
    expect(tile).not.toContain('+0.4%');
  });

  it('shows 1D alone when the stored scan has no hourly figure', () => {
    const tile = moveTile({ ...base, priceChange1h: Number.NaN }, account);
    expect(tile).toContain('>1D<');
    expect(tile).not.toContain('1H');
  });

  it('keeps 1H / 1D on the stored hourly scan, where an hourly price exists', () => {
    const tile = moveTile({ ...base, priceChange1h: 0.4 }, account);
    expect(tile).toContain('1H / 1D');
    expect(tile).toContain('+0.4% / ');
  });

  it('shows 1D alone in Solo', () => {
    const tile = moveTile({ ...base, priceChange1h: 0.4 }, solo);
    expect(tile).not.toContain('1H');
  });
});

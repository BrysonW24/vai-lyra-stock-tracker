// @vitest-environment jsdom
/**
 * Audit V5B-022 (board row 475): the loading screen was the Lyra mark and three dots, with no words
 * until the eight-second watchdog spoke. Main's fix (V5-064, v0.182.72) says "Loading the page"; this
 * holds it from the first paint. V5B-042 (row 483): a stock page said "Tap the ?", wrong with a mouse.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

import Loading from '@/app/loading';
import { ScoreFiguresPanel } from '@/components/tickers/ScoreDetail';
import { demoDashboardData } from '@/lib/demo-data';

const INTEL = { news: [], newsSource: 'sample' as const, pageMode: 'solo' as const };

afterEach(cleanup);

describe('the loading screen', () => {
  it('says "Loading the page" as a status from the first paint, before the watchdog offers a reload', () => {
    render(<Loading />);
    const line = screen.getByText('Loading the page');
    expect(line.getAttribute('role')).toBe('status');
    expect(line.className).toContain('text-ink-2');
    expect(screen.queryByText(/reload/i)).toBeNull();
  });
});

describe('the metric hint on a stock (the figures behind the score, on More about)', () => {
  it('says "Select the ?", which is true with a mouse and with a finger', () => {
    const signal = demoDashboardData.signals[0];
    const html = renderToStaticMarkup(<ScoreFiguresPanel signal={signal} mode={INTEL.pageMode} />);
    expect(html).toContain('Select the ? on any metric');
    expect(html).not.toContain('Tap the ?');
  });
});

// @vitest-environment jsdom
/**
 * Audit V5B-042 (board row 483): a stock page said "Tap the ?", which is wrong with a mouse.
 * (V5B-022, the loading screen's missing words, shipped in train 31 as "Loading the page"; its test is
 * in keyboard-466.test.tsx.)
 */
import { cleanup } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

import { TickerDetail } from '@/components/TickerDetail';
import { demoDashboardData } from '@/lib/demo-data';

const INTEL = { news: [], newsSource: 'sample' as const, events: [], eventsSource: 'sample' as const, pageMode: 'solo' as const };

afterEach(cleanup);

describe('the metric hint on a stock page', () => {
  it('says "Select the ?", which is true with a mouse and with a finger', () => {
    const signal = demoDashboardData.signals[0];
    const html = renderToStaticMarkup(<TickerDetail signal={signal} intel={INTEL} />);
    expect(html).toContain('Select the ? on any metric');
    expect(html).not.toContain('Tap the ?');
  });
});

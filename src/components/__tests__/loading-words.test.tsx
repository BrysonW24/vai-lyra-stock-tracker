// @vitest-environment jsdom
/**
 * Audit V5B-022 (board row 475): the loading screen was the Lyra mark and three dots, with no words
 * at all until the eight-second watchdog spoke. V5B-042 (row 483): "Tap the ?" on a desktop.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

import Loading from '@/app/loading';
import { TickerDetail } from '@/components/TickerDetail';
import { demoDashboardData } from '@/lib/demo-data';

const INTEL = { news: [], newsSource: 'sample' as const, events: [], eventsSource: 'sample' as const, pageMode: 'solo' as const };

afterEach(cleanup);

describe('the loading screen', () => {
  it('says it is loading from the first moment, before the watchdog has anything to add', () => {
    render(<Loading />);
    const line = screen.getByText('Loading Lyra...');
    expect(line.getAttribute('role')).toBe('status');
    expect(screen.queryByText('Reload')).toBeNull();
  });
});

describe('the metric hint on a stock page', () => {
  it('says "Select the ?", which is true with a mouse and with a finger', () => {
    const signal = demoDashboardData.signals[0];
    const html = renderToStaticMarkup(<TickerDetail signal={signal} intel={INTEL} />);
    expect(html).toContain('Select the ? on any metric');
    expect(html).not.toContain('Tap the ?');
  });
});

// @vitest-environment jsdom
/**
 * Rows 525 and 579: a figure or item from a source links to the original, with when Lyra read it.
 * - The wire's live news and event rows open the stored article or event page; sample rows never get a link.
 * - The ticker page's price and its month chart open the symbol's Yahoo Finance pages, not just the name in words.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

import { LiveWire } from '@/components/LiveWire';
import { ScoreFiguresPanel } from '@/components/tickers/ScoreDetail';
import { TickerMonthPrice } from '@/components/tickers/TickerMonthPrice';
import { buildLiveWire } from '@/lib/feed';
import { demoDashboardData } from '@/lib/demo-data';
import type { CalendarEvent } from '@/lib/calendar';
import type { IntelligenceItem } from '@/lib/intelligence';

afterEach(cleanup);

const NEWS = {
  headline: 'Nvidia ships a new data centre part',
  tickers: ['NVDA'],
  publishedAt: '2026-12-12T09:00:00Z',
  sentiment: 'positive',
  sourceName: 'Reuters',
  sourceUrl: 'https://www.reuters.com/technology/nvidia-part',
  sourceReadAt: '2026-12-12T09:05:00Z',
} as unknown as IntelligenceItem;

const EVENT = {
  id: 'e1',
  date: '2026-12-10',
  title: 'MSFT quarterly results',
  type: 'earnings',
  importance: 'high',
  ticker: 'MSFT',
  source: { name: 'Finnhub earnings calendar', url: 'https://finnhub.io/docs/api/earnings-calendar', readAt: '2026-12-10T22:00:00Z' },
} as unknown as CalendarEvent;

describe('the wire carries each row\'s stored source', () => {
  it('keeps the article address and read time on a live news row, and the provider on an event row', () => {
    const items = buildLiveWire([], [NEWS], [EVENT], false, false);
    const news = items.find((i) => i.kind === 'news');
    const event = items.find((i) => i.kind === 'event');
    expect(news).toMatchObject({ source: 'Reuters', url: 'https://www.reuters.com/technology/nvidia-part', readAt: '2026-12-12T09:05:00Z' });
    expect(event).toMatchObject({ source: 'Finnhub earnings calendar', url: 'https://finnhub.io/docs/api/earnings-calendar', readAt: '2026-12-10T22:00:00Z' });
  });

  it('shows a live row\'s source as a link that opens the original in a new tab', () => {
    const { container } = render(<LiveWire items={buildLiveWire([], [NEWS], [EVENT], false, false)} newsReadAt={NEWS.sourceReadAt} zone="Australia/Sydney" todayIso="2026-12-12" />);
    const reuters = screen.getByRole('link', { name: /Reuters/ });
    expect(reuters.getAttribute('href')).toBe('https://www.reuters.com/technology/nvidia-part');
    expect(reuters.getAttribute('target')).toBe('_blank');
    // When it was read is said once, at the foot of the wire.
    expect(container.textContent).toContain('Headlines: Finnhub, read 8:05pm');
    // An event opens its calendar entry, which links to the original.
    fireEvent.click(screen.getByRole('button', { name: new RegExp(EVENT.title) }));
    // By its words: jsdom cannot work out roles inside the open drawer.
    const finnhub = screen.getByText('Source: Finnhub earnings calendar').closest('a');
    expect(finnhub?.getAttribute('href')).toBe('https://finnhub.io/docs/api/earnings-calendar');
  });

  it('says plainly when a live row has no stored address, and never links a sample row', () => {
    const bare = buildLiveWire([], [{ ...NEWS, sourceUrl: undefined, sourceReadAt: undefined } as IntelligenceItem], [], false, false);
    render(<LiveWire items={bare} />);
    expect(screen.getByText(/Reuters/).textContent).toMatch(/no link stored/);
    expect(screen.queryByRole('link', { name: /Reuters/ })).toBeNull();
    cleanup();
    render(<LiveWire items={buildLiveWire([], [NEWS], [], true, true)} />);
    expect(screen.queryByRole('link', { name: /Reuters/ })).toBeNull();
  });
});

// The link sits beside the price in the figures behind the score, on More about, one tap from the ticker page.
describe('the ticker page links its prices to the original', () => {

  it('links the price to the symbol\'s Yahoo Finance quote page with the read time', () => {
    const signal = { ...demoDashboardData.signals[0], symbol: 'BHP.AX', sample: false, lastUpdated: '2026-12-12T06:10:00Z' };
    const html = renderToStaticMarkup(<ScoreFiguresPanel signal={signal} mode="solo" />);
    expect(html).toContain('href="https://finance.yahoo.com/quote/BHP.AX"');
    expect(html).toMatch(/Source: Yahoo Finance<\/span>/);
    expect(html).toContain('dateTime="2026-12-12T06:10:00Z"');
  });

  it('gives a sample figure no source link, since it was not read from anywhere', () => {
    const signal = { ...demoDashboardData.signals[0], sample: true };
    const html = renderToStaticMarkup(<ScoreFiguresPanel signal={signal} mode="solo" />);
    expect(html).not.toContain('finance.yahoo.com/quote/');
  });

  it('links the month chart to the symbol\'s Yahoo Finance price history', () => {
    const series = { currency: 'USD', points: [{ date: '2026-12-10', value: 130 }, { date: '2026-12-11', value: 132 }] };
    render(<TickerMonthPrice symbol="nvda" series={series} />);
    const link = screen.getByRole('link', { name: /Source: Yahoo Finance price history/ });
    expect(link.getAttribute('href')).toBe('https://finance.yahoo.com/quote/NVDA/history');
  });
});

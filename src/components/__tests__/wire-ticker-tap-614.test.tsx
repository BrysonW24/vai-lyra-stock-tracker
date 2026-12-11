// @vitest-environment jsdom
/**
 * Row 614, what the walk of 0.198.0 still found once #593, #603 and #640 are counted: on /wire every
 * ticker at the start of a line was a 16px-tall link inside its sentence (40 of them on one phone
 * screen), where the global coarse-pointer hit area does not reach. TAP_INLINE gives each a 44px
 * target on a touch screen without moving the line.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LiveWire } from '@/components/LiveWire';
import type { FeedItem } from '@/lib/feed';
import { TAP_INLINE } from '@/lib/tap';

afterEach(cleanup);

describe('the wire ticker links (row 614)', () => {
  it('does not repeat a ticker already at the start of an event title', () => {
    const row: FeedItem = { id: 'earnings', kind: 'event', tone: 'neutral', ticker: 'BEGI', text: 'BEGI Earnings', time: '2026-12-11T00:00:00Z', source: 'Calendar' };
    const { container } = render(<LiveWire items={[row]} intelligenceIsSample={false} />);
    expect(screen.getByRole('link', { name: 'BEGI' }).getAttribute('href')).toBe('/tickers/BEGI');
    expect(container.textContent).toContain('BEGI Earnings');
    expect(container.textContent).not.toContain('BEGI BEGI Earnings');
  });
  it('each ticker has a 44px target on a touch screen', () => {
    const rows: FeedItem[] = ['MU', 'ADI', 'DOCU'].map((ticker, i) => ({
      id: String(i),
      kind: 'signal',
      tone: 'pos',
      ticker,
      text: 'moved into the reset band.',
      time: '2026-12-11T00:00:00Z',
      source: 'Engine',
    }));
    render(<LiveWire items={rows} intelligenceIsSample={false} />);
    for (const ticker of ['MU', 'ADI', 'DOCU']) {
      const link = screen.getByRole('link', { name: ticker });
      expect(link.getAttribute('href')).toBe(`/tickers/${ticker}`);
      for (const cls of TAP_INLINE.split(' ')) expect(link.classList.contains(cls), `${ticker} ${cls}`).toBe(true);
    }
  });
});

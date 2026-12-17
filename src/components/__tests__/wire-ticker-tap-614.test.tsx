// @vitest-environment jsdom
/**
 * Row 614, what the walk of 0.198.0 still found once #593, #603 and #640 are counted: on /wire every
 * ticker at the start of a line was a 16px-tall link inside its sentence (40 of them on one phone
 * screen), where the global coarse-pointer hit area does not reach. TAP_INLINE gives each a 44px
 * target on a touch screen without moving the line.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LiveWire } from '@/components/LiveWire';
import type { FeedItem } from '@/lib/feed';

afterEach(cleanup);

describe('the wire ticker links (row 614)', () => {
  it('does not repeat a ticker already at the start of an event title', () => {
    const row: FeedItem = { id: 'earnings', kind: 'event', tone: 'neutral', ticker: 'BEGI', text: 'BEGI Earnings', time: '2026-12-11T00:00:00Z', source: 'Calendar' };
    const { container } = render(<LiveWire items={[row]} intelligenceIsSample={false} />);
    expect(container.textContent).toContain('BEGI Earnings');
    expect(container.textContent).not.toContain('BEGI BEGI Earnings');
  });
  it('each row is one 44px tap, and the ticker page is one tap further in its view', () => {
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
    // A signal row is a single button: no link sits inside it.
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    for (const ticker of ['MU', 'ADI', 'DOCU']) {
      const row = screen.getByRole('button', { name: new RegExp(`^${ticker} `) });
      expect(row.className).toMatch(/min-h-\[52px\]/);
      fireEvent.click(row);
      const link = within(screen.getByRole('dialog')).getByRole('link', { name: `Open ${ticker}` });
      expect(link.getAttribute('href')).toBe(`/tickers/${ticker}`);
      fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]!);
    }
  });
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LiveWire } from '@/components/LiveWire';
import { TradingViewChart } from '@/components/TradingViewChart';
import type { FeedItem } from '@/lib/feed';

afterEach(cleanup);

const NOTE = 'Rows tagged "sample" are examples, not real news.';
const sample = { id: '1', kind: 'news', tone: 'neutral', text: 'Example headline', time: '2026-12-07T00:00:00Z', source: 'Example', sample: true } as FeedItem;

describe('the sample note on the wire', () => {
  it('is not shown above an empty list', () => {
    render(<LiveWire items={[]} />);
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('follows the sample rows in and out of view', () => {
    render(<LiveWire items={[sample]} />);
    expect(screen.getByText(NOTE)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Events' }));
    expect(screen.queryByText(NOTE)).toBeNull();
  });
});

describe('the note under the price chart', () => {
  it('does not claim a backend computed the figures', () => {
    const { container } = render(<TradingViewChart symbol="NVDA" exchange="NASDAQ" />);
    expect(container.textContent).toContain("Lyra's own fixed rules, not from this chart");
    expect(container.textContent).not.toContain('backend');
  });
});

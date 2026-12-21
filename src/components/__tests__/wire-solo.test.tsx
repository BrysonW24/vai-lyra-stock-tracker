// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LiveWire } from '@/components/LiveWire';
import type { FeedItem } from '@/lib/feed';

afterEach(cleanup);

describe('the empty wire', () => {
  it('in Solo has no sample badge and promises no rows', () => {
    const { container } = render(<LiveWire items={[]} solo />);
    expect(screen.getByText(/Solo keeps no history of signal changes/)).toBeTruthy();
    // Solo has a calendar of its own, so its empty wire never says it has none.
    expect(screen.getByText(/Coming dates are in Calendar/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/calendar feed/);
    expect(screen.queryByText('Sample')).toBeNull();
    expect(container.textContent).not.toMatch(/\byet\b|rows appear|newest first/);
  });

  it('with an account says nothing is there yet, and wears no badge', () => {
    // Live feeds that returned nothing: the case that used to pulse Live.
    render(<LiveWire items={[]} />);
    expect(screen.getByText('Nothing on the wire yet')).toBeTruthy();
    expect(screen.queryByText('Live')).toBeNull();
    expect(screen.queryByText('Sample')).toBeNull();
  });
});

describe('what the wire says it was read from', () => {
  const row: FeedItem = { id: '1', kind: 'news', tone: 'neutral', text: 'Headline', time: '2026-12-07T00:00:00Z', source: 'Wire' };

  it('names a read only when a row is live, and a sample wire says Sample', () => {
    const { container } = render(<LiveWire items={[row]} />);
    expect(container.textContent).toContain('Headlines: Finnhub');
    expect(screen.queryByText('Sample')).toBeNull();
    cleanup();
    const examples = render(<LiveWire items={[{ ...row, sample: true }]} />);
    expect(examples.container.textContent).not.toMatch(/Headlines: Finnhub|Scan /);
    expect(screen.getByText('Sample')).toBeTruthy();
  });

  it('does not call the whole wire empty when only one filter is', () => {
    render(<LiveWire items={[row]} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Events' }));
    expect(screen.getByText('Nothing of this kind on the wire.')).toBeTruthy();
    expect(screen.queryByText('Nothing on the wire yet')).toBeNull();
  });
});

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
    expect(screen.queryByText('Sample')).toBeNull();
    expect(container.textContent).not.toMatch(/\byet\b|rows appear|newest first/);
  });

  it('with an account says nothing is recorded yet, and wears no badge', () => {
    // Live feeds that returned nothing: the case that used to pulse Live.
    render(<LiveWire items={[]} intelligenceIsSample={false} />);
    expect(screen.getByText(/Nothing has been recorded yet/)).toBeTruthy();
    expect(screen.queryByText('Live')).toBeNull();
    expect(screen.queryByText('Sample')).toBeNull();
  });
});

describe('the wire badge', () => {
  const row: FeedItem = { id: '1', kind: 'news', tone: 'neutral', text: 'Headline', time: '2026-12-07T00:00:00Z', source: 'Wire' };

  it('says Live only when a row is live', () => {
    render(<LiveWire items={[row]} />);
    expect(screen.getByText('Live')).toBeTruthy();
    cleanup();
    render(<LiveWire items={[{ ...row, sample: true }]} intelligenceIsSample={false} />);
    expect(screen.queryByText('Live')).toBeNull();
    expect(screen.getByText('Sample')).toBeTruthy();
  });

  it('does not call the whole wire empty when only one filter is', () => {
    render(<LiveWire items={[row]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Events' }));
    expect(screen.getByText('Nothing of this kind on the wire.')).toBeTruthy();
    expect(screen.queryByText(/Nothing has been recorded/)).toBeNull();
  });
});

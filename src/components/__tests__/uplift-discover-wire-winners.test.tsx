// @vitest-environment jsdom
/**
 * UI uplift, Discover routes: Live Wire and Emerging Winners open on a short list with a way to
 * the rest, and the wire groups by day in the reader's own zone.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmergingWinnerView } from '@/components/emerging-winner/EmergingWinnerView';
import { LiveWire } from '@/components/LiveWire';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';
import type { EmergingWinnerQueue, EmergingWinnerResult } from '@/lib/emerging-winner/types';
import type { FeedItem } from '@/lib/feed';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const wireItems = (count: number, start = '2026-12-17T03:00:00Z', hoursApart = 1): FeedItem[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `n${i}`,
    kind: 'news',
    tone: 'neutral',
    text: `Headline ${i}`,
    time: new Date(Date.parse(start) - i * hoursApart * 3_600_000).toISOString(),
    source: 'Wire',
    url: `https://example.com/${i}`,
    readAt: start,
  }));

describe('Live Wire', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-17T04:00:00Z'), toFake: ['Date'] });
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Australia/Sydney' } as Intl.ResolvedDateTimeFormatOptions);
  });

  it('shows 30 rows, then older ones on request', () => {
    render(<LiveWire items={wireItems(70)} />);
    expect(screen.getAllByText(/^Headline \d+$/)).toHaveLength(30);
    fireEvent.click(screen.getByRole('button', { name: 'Show older' }));
    expect(screen.getAllByText(/^Headline \d+$/)).toHaveLength(60);
    fireEvent.click(screen.getByRole('button', { name: 'Show older' }));
    expect(screen.queryByRole('button', { name: 'Show older' })).toBeNull();
  });

  it('has no Show older button when everything is already shown', () => {
    render(<LiveWire items={wireItems(5)} />);
    expect(screen.queryByRole('button', { name: 'Show older' })).toBeNull();
  });

  it('groups by the reader\'s day: Today, Yesterday, then the date', async () => {
    await act(async () => {
      render(<LiveWire items={wireItems(30, '2026-12-17T03:00:00Z', 2)} />);
    });
    expect(screen.getByText('Today, 17 Dec')).toBeTruthy();
    expect(screen.getByText('Yesterday, 16 Dec')).toBeTruthy();
    expect(screen.getByText('Tue 15 Dec')).toBeTruthy();
  });
});

describe('Emerging Winners', () => {
  const result = (symbol: string, surfaced: boolean): EmergingWinnerResult => ({ ...DEMO_QUEUE.queue[0]!, symbol, surfaced });
  const none = (queue: EmergingWinnerQueue['queue']): EmergingWinnerQueue => ({ queue, generated_at: '2026-12-02T00:00:00Z', engine_version: 'test', demo: false, note: '' });

  it('opens on the first six names and shows the rest, and the gated names, on request', () => {
    const queue = [...Array.from({ length: 10 }, (_, i) => result(`AAA${i}`, true)), result('BLOCKED', false)];
    const { container } = render(<EmergingWinnerView queue={none(queue)} />);
    expect(screen.getByRole('button', { name: 'Show all 11' })).toBeTruthy();
    expect(container.textContent).toContain('AAA5');
    expect(container.textContent).not.toContain('AAA6');
    expect(container.textContent).not.toContain('Filtered out by the risk gates');
    fireEvent.click(screen.getByRole('button', { name: 'Show all 11' }));
    expect(container.textContent).toContain('AAA9');
    expect(container.textContent).toContain('Filtered out by the risk gates (1)');
  });
});

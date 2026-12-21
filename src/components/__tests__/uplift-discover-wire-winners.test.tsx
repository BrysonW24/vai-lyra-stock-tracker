// @vitest-environment jsdom
/**
 * UI uplift, Discover routes: Live Wire and Emerging Winners open on a short list with a way to
 * the rest, and the wire groups by day in the reader's own zone.
 */
import { renderToString } from 'react-dom/server';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

  it('groups by the reader\'s day from the first paint: Today, Yesterday, then the date', () => {
    // No effect and no second render: the zone and today come in as props, so the server and the browser print the same headings.
    const items = wireItems(30, '2026-12-17T03:00:00Z', 2);
    const html = renderToString(<LiveWire items={items} zone="Australia/Sydney" todayIso="2026-12-17" />);
    expect(html).toContain('Today, 17 Dec');
    expect(html).toContain('Yesterday, 16 Dec');
    // Two days at first, as drawn. The third is one tap on, and reads as its date when it is first.
    expect(html).not.toContain('Tue 15 Dec');
    expect(renderToString(<LiveWire items={items.slice(20)} zone="Australia/Sydney" todayIso="2026-12-17" />)).toContain('Tue 15 Dec');
  });

  it('shows two days, ten rows of a day, and the rest of either on request', () => {
    // 2pm on 17 Dec in Sydney, an item an hour: 15 today, 24 yesterday, 24 on the 15th.
    render(<LiveWire items={wireItems(63)} zone="Australia/Sydney" todayIso="2026-12-17" />);
    const rows = () => screen.getAllByText(/^Headline \d+$/).length;
    expect(rows()).toBe(20);
    fireEvent.click(screen.getByRole('button', { name: 'Show the rest of today' }));
    expect(rows()).toBe(25);
    fireEvent.click(screen.getByRole('button', { name: 'Show older' }));
    expect(rows()).toBe(35);
    expect(screen.getByRole('heading', { name: 'Tue 15 Dec' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show older' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show the rest of Tue 15 Dec' }));
    expect(rows()).toBe(49);
  });

  it('draws no headings when it is not given a zone', () => {
    const html = renderToString(<LiveWire items={wireItems(5)} />);
    expect(html).not.toContain('Today,');
  });
});

describe('Emerging Winners', () => {
  const result = (symbol: string, surfaced: boolean): EmergingWinnerResult => ({ ...DEMO_QUEUE.queue[0]!, symbol, surfaced });
  const none = (queue: EmergingWinnerQueue['queue']): EmergingWinnerQueue => ({ queue, generated_at: '2026-12-02T00:00:00Z', engine_version: 'test', demo: false, note: '' });

  it('opens on the first six ranked names, holds the gated group back, and counts all of it once shown', () => {
    const queue = [...Array.from({ length: 10 }, (_, i) => result(`AAA${i}`, true)), result('BLOCK1', false), result('BLOCK2', false), result('BLOCK3', false)];
    const { container } = render(<EmergingWinnerView queue={none(queue)} />);
    expect(screen.getByRole('button', { name: 'Show all 13' })).toBeTruthy();
    expect(container.textContent).toContain('AAA5');
    expect(container.textContent).not.toContain('AAA6');
    expect(container.textContent).not.toContain('Filtered out by the risk gates');
    fireEvent.click(screen.getByRole('button', { name: 'Show all 13' }));
    expect(container.textContent).toContain('AAA9');
    expect(container.textContent).toContain('Filtered out by the risk gates (3)');
  });

  it('says so plainly when names were ranked but none passed, and shows the held-back group at once', () => {
    const queue = Array.from({ length: 8 }, (_, i) => result(`HELD${i}`, false));
    const { container } = render(<EmergingWinnerView queue={none(queue)} />);
    expect(container.textContent).not.toContain('No candidates in the current run');
    expect(container.textContent).toContain('No name passed the risk gates in this run.');
    expect(container.textContent).toContain('The 8 names held back are below.');
    expect(container.textContent).toContain('Filtered out by the risk gates (8)');
    expect(container.textContent).toContain('HELD7');
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
  });

  it('says No candidates only when nothing was ranked at all', () => {
    const { container } = render(<EmergingWinnerView queue={none([])} />);
    expect(container.textContent).toContain('No candidates in the current run.');
  });
});

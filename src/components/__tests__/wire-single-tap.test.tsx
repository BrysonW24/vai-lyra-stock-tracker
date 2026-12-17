// @vitest-environment jsdom
/** The wire's rows are one tap each: a signal change opens its view, a headline opens its source, nothing nests a link. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LiveWire } from '@/components/LiveWire';
import type { FeedItem } from '@/lib/feed';

afterEach(cleanup);

const signal: FeedItem = { id: 's', kind: 'signal', tone: 'pos', ticker: 'NVDA', text: 'NVDA moved to Strong', time: '2026-12-11T09:05:00Z', source: 'Signal engine', change: 6, status: 'improving' };
const sameDay: FeedItem = { id: 'n1', kind: 'news', tone: 'pos', ticker: 'NVDA', text: 'Nvidia supplier lifts output', time: '2026-12-11T03:00:00Z', source: 'Reuters', url: 'https://example.com/a', readAt: '2026-12-11T04:00:00Z' };
const otherDay: FeedItem = { id: 'n2', kind: 'news', tone: 'neutral', ticker: 'NVDA', text: 'An older story', time: '2026-12-09T03:00:00Z', source: 'Reuters', url: 'https://example.com/b' };
const noLink: FeedItem = { id: 'n3', kind: 'news', tone: 'neutral', ticker: 'AMD', text: 'Chip export rules widened', time: '2026-12-10T03:00:00Z', source: 'Wire' };

describe('the wire rows', () => {
  it('open a headline at its source as the whole row, and leave a row with no address plain', () => {
    render(<LiveWire items={[sameDay, noLink]} intelligenceIsSample={false} />);
    const link = screen.getByRole('link', { name: /Nvidia supplier lifts output/ });
    expect(link.getAttribute('href')).toBe('https://example.com/a');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.querySelector('a')).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByText(/no link stored/)).toBeTruthy();
  });

  it('open a signal change in a view with what was recorded, the same-day headlines only, and the way to the ticker', () => {
    render(<LiveWire items={[signal, sameDay, otherDay]} intelligenceIsSample={false} hasLiveSignalChanges />);
    fireEvent.click(screen.getByRole('button', { name: /NVDA moved to Strong/ }));
    const view = within(screen.getByRole('dialog'));
    expect(view.getByText('Improving')).toBeTruthy();
    expect(view.getByText('+6')).toBeTruthy();
    expect(view.getByText('Nvidia supplier lifts output')).toBeTruthy();
    expect(view.queryByText('An older story')).toBeNull();
    expect(view.getByRole('link', { name: 'Open NVDA' }).getAttribute('href')).toBe('/tickers/NVDA');
    expect(view.queryByText(/Was \d+/)).toBeNull();
  });
});

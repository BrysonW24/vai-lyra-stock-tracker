// @vitest-environment jsdom
/**
 * Walk of live 0.545.0 (20 Dec): an opened signal change on /wire was titled "score rose to 100 since the previous
 * trading day - a strong setup (+27)": no ticker, lower case. The engine's text carries neither; the row adds the
 * ticker, and now the opened view's title does too.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LiveWire } from '@/components/LiveWire';
import type { FeedItem } from '@/lib/feed';

afterEach(cleanup);

const signal = (ticker: string, text: string): FeedItem => ({
  id: `s-${ticker}`, kind: 'signal', tone: 'pos', ticker, text, time: '2026-12-20T10:00:00Z', source: 'Signal engine', change: 27, status: 'improving',
});

/** The opened sheet's title: the heading the dialog is labelled by. */
function openedTitle(): string {
  const dialog = screen.getByRole('dialog');
  return document.getElementById(dialog.getAttribute('aria-labelledby') ?? '')?.textContent ?? '';
}

describe('an opened signal change on the wire', () => {
  it('is titled with its ticker, as its row reads', () => {
    render(<LiveWire items={[signal('CTSH', 'score rose to 100 since the previous trading day - a strong setup (+27)')]} intelligenceIsSample={false} hasLiveSignalChanges />);
    fireEvent.click(screen.getByRole('button', { name: /CTSH score rose to 100/ }));
    expect(openedTitle()).toBe('CTSH score rose to 100 since the previous trading day - a strong setup (+27)');
  });

  it('does not say the ticker twice when the text already starts with it', () => {
    render(<LiveWire items={[signal('NVDA', 'NVDA moved to Strong')]} intelligenceIsSample={false} hasLiveSignalChanges />);
    fireEvent.click(screen.getByRole('button', { name: /NVDA moved to Strong/ }));
    expect(openedTitle()).toBe('NVDA moved to Strong');
  });
});

// @vitest-environment jsdom
/**
 * A Saved row leads with the price and the day's move; the score is in the opened row. The move names
 * its own session day, and a move that was not read says so in words, never as +0.0%.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

import { MOVE_NOT_READ, ResearchQueueView, type CurrentSnapshot } from '@/components/research/ResearchQueueView';
import { toggleSave } from '@/lib/research-queue';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(() => {
  // The Monday after the close below: a day name is only used within a week.
  vi.useFakeTimers({ now: new Date('2026-12-14T02:00:00Z'), toFake: ['Date'] });
  installMemoryStorage();
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ actions: {} })));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A made-up company at a finished close on Friday 11 December 2026, as a stored scan row gives it. */
const kestrel: CurrentSnapshot = {
  score: 72, scoreDelta: 1, close: 110, dayChangePct: 1.8, closeAt: '2026-12-11T21:00:00Z', priceDay: '2026-12-11', priceFinal: true,
  companyName: 'Kestrel Tools', status: 'watch',
};
const keep = (symbol: string) => toggleSave({ symbol, kind: 'ticker', label: symbol, savedScore: 60, savedPrice: 100, savedAt: '2026-12-01T00:00:00Z' });
const show = (current: Record<string, CurrentSnapshot>) => render(<ResearchQueueView current={current} watchlist={[]} mode="supabase" />);
const row = (symbol: string) => screen.getByRole('link', { name: symbol }).closest('li') as HTMLElement;
/** The words of the row while it is closed: everything outside its opened area. */
const closedWords = (symbol: string) => {
  const copy = row(symbol).cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[hidden]').forEach((part) => part.remove());
  return copy.textContent ?? '';
};

describe('a Saved row leads with the price and the move', () => {
  it('shows the price and the day\'s move, with its day, and no score until the row is opened', () => {
    keep('KESTR');
    show({ KESTR: kestrel });
    expect(closedWords('KESTR')).toContain('US$110.00');
    expect(closedWords('KESTR')).toContain('+1.8% on Friday');
    // The score chip is gone from the closed row. "Since you saved it: score +12" is a change, not the score.
    expect(closedWords('KESTR')).not.toMatch(/Score 72|score 72/);

    const now = screen.getByText('score 72 · US$110.00');
    expect(now.closest('[hidden]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'KESTR details' }));
    expect(now.closest('[hidden]')).toBeNull();
  });

  it('says "today" while the session is still open, and shows a fall as a fall', () => {
    keep('KESTR');
    show({ KESTR: { ...kestrel, dayChangePct: -0.4, priceFinal: false } });
    expect(closedWords('KESTR')).toContain('-0.4% today');
  });

  it.each([
    ['null, as a stored scan row with no day change gives it', null],
    ['left out', undefined],
    ['not a number', Number.NaN],
  ])('says the move was not read when it is %s, never +0.0%%', (_case, dayChangePct) => {
    keep('KESTR');
    show({ KESTR: { ...kestrel, dayChangePct } });
    expect(closedWords('KESTR')).toContain('US$110.00');
    expect(closedWords('KESTR')).toContain(MOVE_NOT_READ);
    expect(closedWords('KESTR')).not.toMatch(/0\.0%/);
  });

  it('shows a real flat day as 0.0%, which is not the same as not read', () => {
    keep('KESTR');
    show({ KESTR: { ...kestrel, dayChangePct: 0 } });
    expect(closedWords('KESTR')).toContain('0.0% on Friday');
    expect(closedWords('KESTR')).not.toContain(MOVE_NOT_READ);
  });

  // A stored scan row can carry a close of 0, or none that reads as a number. The figure is left out.
  it.each([
    ['zero', 0],
    ['not a number', Number.NaN],
    ['below zero', -3],
  ])('leaves the price out when it is %s: no lone dash, no "$0.00", and still no score', (_case, close) => {
    keep('KESTR');
    show({ KESTR: { ...kestrel, close } });
    // What the row leads with is its move alone, in the place the price and the move share.
    const figure = screen.getByText('+1.8% on Friday').parentElement as HTMLElement;
    expect(figure.textContent).toBe('+1.8% on Friday');
    expect(closedWords('KESTR')).toContain('Kestrel Tools');
    expect(closedWords('KESTR')).not.toContain('$');
    expect(closedWords('KESTR')).not.toMatch(/Score 72/);
  });

  it('says the move was not read beside no price at all, when neither is usable', () => {
    keep('KESTR');
    show({ KESTR: { ...kestrel, close: 0, dayChangePct: null } });
    const figure = screen.getByText(MOVE_NOT_READ).parentElement as HTMLElement;
    expect(figure.textContent).toBe(MOVE_NOT_READ);
    expect(closedWords('KESTR')).toContain('Kestrel Tools');
    expect(closedWords('KESTR')).not.toContain('$');
  });

  it('shows no price and no move for a saved name that is not in the scan', () => {
    keep('MARLO');
    show({ KESTR: kestrel });
    expect(closedWords('MARLO')).not.toContain('$');
    expect(closedWords('MARLO')).not.toContain('%');
    expect(closedWords('MARLO')).not.toContain(MOVE_NOT_READ);
    expect(closedWords('MARLO')).toContain('Since you saved it: score n/a');
  });
});

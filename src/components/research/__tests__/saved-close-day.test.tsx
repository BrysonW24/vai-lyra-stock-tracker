// @vitest-environment jsdom
/** Saved names its close by the exchange's session day (the ticker page's day), not the day the price was read: under the list when the names share it, on the row when they do not. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));

import { ResearchQueueView, type CurrentSnapshot } from '@/components/research/ResearchQueueView';
import { toggleSave } from '@/lib/research-queue';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

// The screen checks a close against the clock, so the clock is held at the morning this price was read: Thu 17 Dec, 9:30am Sydney.
const READ_AT = new Date('2026-12-16T22:30:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: READ_AT });
  installMemoryStorage();
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ actions: { AAA: { splits: [] } } })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

// Read on the morning of Thu 17 Dec (Sydney), from the finished session of Wed 16 Dec in New York.
const read: Record<string, CurrentSnapshot> = {
  AAA: { score: 72, scoreDelta: 1, close: 110, closeAt: '2026-12-16T21:30:00Z', priceDay: '2026-12-16', priceFinal: true, companyName: 'Triple A', status: 'watch' },
};

describe('/saved close day', () => {
  const keep = (symbol: string) => toggleSave({ symbol, kind: 'ticker', savedScore: 60, savedPrice: 100, savedAt: new Date().toISOString() });

  it('says Wed 16 Dec under the list and Now on the row, never the 17th the price was read', async () => {
    keep('AAA');
    const { container } = render(<ResearchQueueView current={read} watchlist={[]} mode="solo" />);
    await waitFor(() => expect(container.textContent).toContain('Scores at the last close, Wed 16 Dec'));
    fireEvent.click(screen.getByText('Triple A'));
    expect(screen.getByText('Now')).toBeTruthy();
    expect(container.textContent).not.toMatch(/17 Dec/);
  });

  it('says Wed 16 Dec on the row when another name is not at a finished close', async () => {
    keep('AAA');
    keep('BBB');
    // BBB's session is still open, so the two names share no close for the line under the list.
    const two = { ...read, BBB: { ...read.AAA!, companyName: 'Triple B', priceFinal: false } };
    const { container } = render(<ResearchQueueView current={two} watchlist={[]} mode="solo" />);
    await waitFor(() => expect(container.textContent).toContain('Scores from the latest available scan.'));
    expect(screen.getByText('Now, Wed 16 Dec')).toBeTruthy();
    // The open session's price says its own time, never Now.
    expect(screen.getByText('16:30 New York')).toBeTruthy();
    expect(screen.queryByText('Now')).toBeNull();
    expect(container.textContent).not.toMatch(/17 Dec/);
  });

  it('never calls a price Now when the name\'s scan has stopped: it gives the old close its day', async () => {
    keep('AAA');
    keep('BBB');
    // BBB was last scanned on Fri 4 Dec; AAA is at Wednesday's close. They share no close.
    const two = { ...read, BBB: { ...read.AAA!, companyName: 'Triple B', closeAt: '2026-12-04T21:00:00Z', priceDay: '2026-12-04' } };
    const { container } = render(<ResearchQueueView current={two} watchlist={[]} mode="solo" />);
    await waitFor(() => expect(container.textContent).toContain('Scores from the latest available scan.'));
    expect(screen.getByText('Now, Wed 16 Dec')).toBeTruthy();
    expect(screen.getByText('Fri 4 Dec close')).toBeTruthy();
    expect(screen.queryByText('Now')).toBeNull();
  });

  it('a list of one stale name does not say Now either', async () => {
    keep('AAA');
    const old = { AAA: { ...read.AAA!, closeAt: '2026-12-04T21:00:00Z', priceDay: '2026-12-04' } };
    const { container } = render(<ResearchQueueView current={old} watchlist={[]} mode="solo" />);
    await waitFor(() => expect(container.textContent).toContain('Scores from the latest available scan.'));
    expect(screen.getByText('Fri 4 Dec close')).toBeTruthy();
    expect(screen.queryByText(/^Now/)).toBeNull();
  });
});

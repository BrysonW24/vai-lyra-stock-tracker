// @vitest-environment jsdom
/**
 * The Saved mockup: "Since you saved it" reads score then price, the opened row links to the name, and
 * the source line names the close the scores are from (through the shared close-day rule) or says the
 * latest scan when the names do not share one.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
const closeDay = vi.hoisted(() => ({ value: 'Fri 11 Dec' as string | null, calls: [] as unknown[] }));
vi.mock('@/lib/price-as-of', () => ({
  sharedCloseDay: (prices: unknown[]) => {
    closeDay.calls.push(prices);
    return closeDay.value;
  },
}));

import { ResearchQueueView, type CurrentSnapshot } from '@/components/research/ResearchQueueView';
import { toggleSave } from '@/lib/research-queue';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(() => {
  installMemoryStorage();
  closeDay.calls = [];
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ actions: { AAA: { splits: [] } } })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const now: Record<string, CurrentSnapshot> = {
  AAA: { score: 72, scoreDelta: 1, close: 110, closeAt: '2026-12-11T21:00:00Z', companyName: 'Triple A', status: 'watch' },
};
const save = (symbol: string) => toggleSave({ symbol, kind: 'ticker', savedScore: 60, savedPrice: 100, savedAt: new Date().toISOString() });

describe('Saved uplift', () => {
  it('names the close the scores are from, read from the shown names', async () => {
    save('AAA');
    render(<ResearchQueueView current={now} />);
    await waitFor(() => expect(screen.getByText(/Since you saved it:/).textContent).toContain('price +10.0%'));
    expect(screen.getByText(/Saved on this device · Scores at the last close, Fri 11 Dec\./)).toBeTruthy();
    expect(closeDay.calls.at(-1)).toEqual([{ stamp: '2026-12-11T21:00:00Z', symbol: 'AAA' }]);
  });

  it('says the latest scan when the names share no close', () => {
    closeDay.value = null;
    save('AAA');
    render(<ResearchQueueView current={now} />);
    expect(screen.getByText(/Saved on this device · Scores from the latest available scan\./)).toBeTruthy();
    closeDay.value = 'Fri 11 Dec';
  });

  it('links the opened row to the name, beside the Watchlist link and Remove', () => {
    save('AAA');
    render(<ResearchQueueView current={now} />);
    fireEvent.click(screen.getByRole('button', { name: 'AAA details' }));
    expect(screen.getByRole('link', { name: 'Open AAA' }).getAttribute('href')).toBe('/tickers/AAA/more?view=setup');
    expect(screen.getByRole('link', { name: 'Open Watchlist' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove AAA' })).toBeTruthy();
  });
});

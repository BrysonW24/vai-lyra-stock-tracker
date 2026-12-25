// @vitest-environment jsdom
/** "Since saved" must be worked out from the saved snapshot, and say n/a when there is nothing to compare. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResearchQueueView, type CurrentSnapshot } from '@/components/research/ResearchQueueView';
import { loadQueue, toggleSave } from '@/lib/research-queue';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

beforeEach(() => {
  installMemoryStorage();
  // No split on record for any name: the price move is shown once that history has been read.
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ actions: { AAA: { splits: [] }, ZZZ: { splits: [] } } })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const now: Record<string, CurrentSnapshot> = {
  AAA: { score: 72, scoreDelta: 1, close: 110, companyName: 'Triple A', status: 'watch' },
};
const save = (symbol: string) =>
  toggleSave({ symbol, kind: 'ticker', savedScore: 60, savedPrice: 100, savedAt: new Date().toISOString() });
const since = () => screen.getByText(/Since you saved it:/).textContent;

describe('ResearchQueueView', () => {
  it('says the queue is empty before anything is saved', () => {
    render(<ResearchQueueView current={now} watchlist={[]} mode="solo" />);
    expect(screen.getByText('Nothing saved yet.')).toBeTruthy();
  });

  it('shows the score and price move since the name was saved', async () => {
    save('AAA');
    render(<ResearchQueueView current={now} watchlist={[]} mode="solo" />);
    await waitFor(() => expect(since()).toContain('price'));
    expect(since()).toBe('Since you saved it: score +12 · price +10.0%');
  });

  it('shows no price words while the split history is still being read', () => {
    vi.stubGlobal('fetch', () => new Promise<Response>(() => {}));
    save('AAA');
    render(<ResearchQueueView current={now} watchlist={[]} mode="solo" />);
    expect(since()).toBe('Since you saved it: score +12');
  });

  it.each([
    ['the split list is missing', async () => new Response(JSON.stringify({ actions: { AAA: {} } }))],
    ['the request fails', async () => Promise.reject(new Error('offline'))],
    ['the server answers with an error', async () => new Response('nope', { status: 500 })],
    ['this name has no history in the answer', async () => new Response(JSON.stringify({ actions: { AAA: null } }))],
  ])('says the price change is not checked when %s', async (_case, answer) => {
    vi.stubGlobal('fetch', answer);
    save('AAA');
    render(<ResearchQueueView current={now} watchlist={[]} mode="solo" />);
    await waitFor(() => expect(since()).toContain('not checked'));
    // Said in words, with no figure that might be a split.
    expect(since()).toBe('Since you saved it: score +12 · price not checked');
    expect(since()).not.toMatch(/%/);
    expect(screen.getByText('price not checked').getAttribute('title')).toMatch(/share-split history/);
  });

  it('says n/a for a saved name that is not in the current scan', () => {
    save('ZZZ');
    render(<ResearchQueueView current={now} watchlist={[]} mode="solo" />);
    expect(since()).toBe('Since you saved it: score n/a');
  });

  it('keeps a note and removes a name on request', () => {
    save('AAA');
    render(<ResearchQueueView current={now} watchlist={[]} mode="solo" />);
    expect(screen.queryByRole('button', { name: 'Remove AAA' })).toBeNull();
    expect(screen.getByText('1 improved')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'AAA details' }));
    expect(screen.getByText('score 60 · US$100.00')).toBeTruthy();
    expect(screen.getByText('score 72 · US$110.00')).toBeTruthy();
    fireEvent.blur(screen.getByPlaceholderText('Add a note...'), { target: { value: 'wait for earnings' } });
    expect(loadQueue()[0].note).toBe('wait for earnings');

    fireEvent.click(screen.getByRole('button', { name: 'Remove AAA' }));
    expect(loadQueue()).toEqual([]);
    expect(screen.getByText('Nothing saved yet.')).toBeTruthy();
  });
});

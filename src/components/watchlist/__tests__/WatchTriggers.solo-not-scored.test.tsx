// @vitest-environment jsdom
/** A Solo watchlist name outside the scan says it is priced but not scored (row 332). */
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addLocalWatchItem } from '@/lib/local-watchlist';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { SOLO_NOT_SCORED_NOTE } from '@/lib/solo-not-scored';

vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({ COST: { price: 900 } }) }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => undefined }));

afterEach(() => cleanup());

describe('WatchTriggers on Solo', () => {
  it('says plainly that a name outside the scan is priced but not scored', async () => {
    const kept = new Map<string, string>();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) },
    });
    addLocalWatchItem({ symbol: 'COST', targetBuyPrice: 800, targetSignalScore: 60 });
    const { container } = render(<WatchTriggers rows={[]} signals={[]} soloMode />);
    await waitFor(() => expect(container.textContent).toContain(SOLO_NOT_SCORED_NOTE));
    expect(container.textContent).toMatch(/priced but not scored on Solo/);
    expect(container.textContent).toMatch(/With an account, Lyra scores names you add within about 30 minutes/);
  });

  it('leaves the note to the page when the page already prints it, so it is said once', async () => {
    const { container } = render(<WatchTriggers rows={[]} signals={[]} soloMode scanNoteShownAbove />);
    await waitFor(() => expect(container.textContent).toContain('COST'));
    expect(container.textContent).not.toContain(SOLO_NOT_SCORED_NOTE);
  });

  it('says nothing about scoring off Solo', () => {
    const { container } = render(<WatchTriggers rows={[]} signals={[]} soloMode={false} />);
    expect(container.textContent).not.toContain('priced but not scored');
  });
});

// @vitest-environment jsdom
/** A Solo watchlist name outside the scan says it is priced but not scored (row 332). */
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addLocalWatchItem } from '@/lib/local-watchlist';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { WatchlistSource } from '@/components/watchlist/WatchlistIntro';
import { HowLyraWorks } from '@/components/HowLyraWorks';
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
    const { container } = render(<WatchTriggers rows={[]} signals={[]} soloMode simple />);
    await waitFor(() => expect(container.textContent).toContain('COST'));
    expect(container.querySelector('[data-watch-list] > li')!.textContent).toContain('priced, not scored');
    // A reading Lyra does not have is a dash, never a dash with a unit.
    expect(container.querySelector('[data-watch-list] > li')!.textContent).toContain('Volume vs normal-');
    expect(container.textContent).not.toContain('-x');
  });

  it('says the long note once, behind How it works, not in the list', async () => {
    const list = render(<WatchTriggers rows={[]} signals={[]} soloMode simple />);
    await waitFor(() => expect(list.container.textContent).toContain('COST'));
    expect(list.container.textContent).not.toContain(SOLO_NOT_SCORED_NOTE);
    expect(list.container.querySelector('[data-watchlist-source] a')?.getAttribute('href')).toMatch(/^\/account\/how-it-works#/);
    const source = render(<HowLyraWorks />).container.querySelector('#watchlist-portfolio');
    expect(source?.textContent).toMatch(/priced but not scored on Solo/);
    expect(source?.textContent).toMatch(/With an account, Lyra scores names you add within about 30 minutes/);
  });

  it('says nothing about scoring off Solo', () => {
    const { container } = render(<WatchTriggers rows={[]} signals={[]} soloMode={false} />);
    expect(container.textContent).not.toContain('priced but not scored');
    expect(render(<WatchlistSource closeDay={null} soloMode={false} />).container.textContent).not.toContain('not scored');
  });
});

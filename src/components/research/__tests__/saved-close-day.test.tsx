// @vitest-environment jsdom
/** Saved names its close by the exchange's session day (the ticker page's day), not the day the price was read: under the list when the names share it, on the row when they do not. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));

import { ResearchQueueView, type CurrentSnapshot } from '@/components/research/ResearchQueueView';
import { SaveButton } from '@/components/research/SaveButton';
import { loadQueue, toggleSave } from '@/lib/research-queue';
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
    await waitFor(() => expect(container.textContent).toContain('Scores at the last close, Wed 16 Dec, from Yahoo Finance prices.'));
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
    await waitFor(() => expect(container.textContent).toContain('Scores from the latest available scan of Yahoo Finance prices.'));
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
    await waitFor(() => expect(container.textContent).toContain('Scores from the latest available scan of Yahoo Finance prices.'));
    expect(screen.getByText('Now, Wed 16 Dec')).toBeTruthy();
    expect(screen.getByText('Fri 4 Dec close')).toBeTruthy();
    expect(screen.queryByText('Now')).toBeNull();
  });

  it('a list of one stale name does not say Now either', async () => {
    keep('AAA');
    const old = { AAA: { ...read.AAA!, closeAt: '2026-12-04T21:00:00Z', priceDay: '2026-12-04' } };
    const { container } = render(<ResearchQueueView current={old} watchlist={[]} mode="solo" />);
    await waitFor(() => expect(container.textContent).toContain('Scores from the latest available scan of Yahoo Finance prices.'));
    expect(screen.getByText('Fri 4 Dec close')).toBeTruthy();
    expect(screen.queryByText(/^Now/)).toBeNull();
  });
});

describe('the day a saved price was from', () => {
  const show = (item: Partial<Parameters<typeof toggleSave>[0]>, current: Record<string, CurrentSnapshot> = read, mode: 'solo' | 'supabase' = 'solo') => {
    // Tapped on Sunday 13 December in Sydney.
    toggleSave({ symbol: 'AAA', kind: 'ticker', savedScore: 60, savedPrice: 100, savedAt: '2026-12-13T01:00:00Z', ...item });
    return render(<ResearchQueueView current={current} watchlist={[]} mode={mode} />).container.textContent;
  };

  it("names the price's own session, not the day of the tap", () => {
    const text = show({ savedPriceDay: '2026-12-11', savedPriceFinal: true, savedScoreDay: '2026-12-11' });
    expect(text).toContain('When saved, Fri 11 Dec close');
    expect(text).toContain('score 60 · US$100');
  });

  it('gives no day to a save from before the day was kept', () => {
    expect(show({})).toMatch(/When saved(?!,)/);
  });

  it('on an account, gives no score change when only one of the two scores is on daily prices', () => {
    const day = '2026-12-15';
    const daily = { AAA: { ...read.AAA!, scoreDay: day } };
    expect(show({ savedScoreDay: '2026-12-11' }, daily, 'supabase')).toContain('score +12');
    for (const [item, now] of [[{ savedScoreDay: '2026-12-11' }, read], [{}, daily]] as const) {
      cleanup();
      window.localStorage.clear();
      const text = show(item, now, 'supabase');
      expect(text).toContain('score n/a');
      expect(text).not.toContain('score +12');
    }
  });

  it('on Solo, where every score is daily, keeps the change of a save from before the day was kept', () => {
    const text = show({}, { AAA: { ...read.AAA!, scoreDay: '2026-12-15' } }, 'solo');
    expect(text).toContain('score +12');
    expect(text).not.toContain('score n/a');
  });

  it('says which close the score counts to beside a price from an open session', () => {
    expect(show({ savedPriceDay: '2026-12-11', savedPriceFinal: false, savedScoreDay: '2026-12-10' })).toContain('When saved, Fri 11 Dec sessionscore 60 (Thu 10 Dec close) · US$100');
    cleanup();
    window.localStorage.clear();
    expect(show({}, { AAA: { ...read.AAA!, priceFinal: false, scoreDay: '2026-12-15' } })).toContain('score 72 (Tue 15 Dec close)');
  });
});

it("keeps the day of the price and the score with a save, and none when they are not known", () => {
  render(<SaveButton symbol="AMD" price={100} score={60} priceDay="2026-12-11" priceFinal scoreDay="2026-12-11" />);
  fireEvent.click(screen.getByRole('button'));
  expect(loadQueue()[0]).toMatchObject({ symbol: 'AMD', savedPriceDay: '2026-12-11', savedPriceFinal: true, savedScoreDay: '2026-12-11' });
  cleanup();
  render(<SaveButton symbol="MSFT" price={100} score={60} />);
  fireEvent.click(screen.getByRole('button'));
  expect(loadQueue()[0]).not.toHaveProperty('savedPriceDay');
});

// @vitest-environment jsdom
/** A Solo name saved with no price level, scanned but with no score yet, reads "no score yet": never a 0 or "flat". */
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { addLocalWatchItem } from '@/lib/local-watchlist';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { demoDashboardData } from '@/lib/demo-data';
import type { SignalRow } from '@/types/scanner';

vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => undefined }));

afterEach(() => cleanup());

it('shows no score yet for an unscored watch-only name, with no 0 and no "flat"', async () => {
  const kept = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) },
  });
  addLocalWatchItem({ symbol: 'QQQX' });
  const signal: SignalRow = { ...demoDashboardData.signals[0]!, symbol: 'QQQX', companyName: 'Quiet Co', score: null, scoreDelta: null, sample: false, close: 42 };
  const { container } = render(<WatchTriggers rows={[]} signals={[signal]} soloMode />);
  await waitFor(() => expect(container.textContent).toContain('QQQX'));
  const text = container.textContent ?? '';
  expect(text).toContain('no score yet');
  expect(text).not.toMatch(/\bflat\b/i);
  expect(text).not.toMatch(/Score change [+-]?0\b/);
});

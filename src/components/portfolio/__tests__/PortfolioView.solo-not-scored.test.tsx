// @vitest-environment jsdom
/** Solo hand-added names are priced but not scored, and the screen says so (row 332). */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { addLocalHolding } from '@/lib/local-portfolio';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/use-solo-quotes', () => {
  const quotes = {};
  return { useSoloQuotes: () => quotes };
});
vi.mock('@/lib/use-split-history', () => {
  const read = () => ({ splits: [] });
  return { useSplitHistory: () => read };
});

beforeEach(() => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, account: false, owner: null, plans: [], actions: {} })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const solo = { portfolio: [], signals: [], mode: 'solo', generatedFrom: 'demo', latestRun: { timeframe: '1h' } } as unknown as DashboardData;

describe('Solo book, names that are not scored', () => {
  it('says plainly that a hand-added name is priced but not scored', async () => {
    addLocalHolding({ symbol: 'ZZZZ', quantity: 5, averageBuyPrice: 10 });
    const { container } = render(<PortfolioView data={solo} />);
    await waitFor(() => expect(container.textContent).toMatch(/not scored on Solo/));
    expect(container.textContent).toMatch(/Names outside Lyra's scan are priced but not scored on Solo\. With an account, Lyra scores names you add after a successful scan, when it can read their price history\./);
    expect(container.textContent).toMatch(/Scheduled scans are attempted twice an hour; the score shown uses daily bars and alerts use the scan's stored bars\./);
    expect(container.textContent).not.toMatch(/stays on this device|never see|cannot score/i);
    expect(screen.getAllByText(/not scanned, price only/i).length).toBeGreaterThan(0);
  });

  it('says nothing when the book is empty', () => {
    const { container } = render(<PortfolioView data={solo} />);
    expect(container.textContent).not.toMatch(/not scored on Solo/);
  });
});

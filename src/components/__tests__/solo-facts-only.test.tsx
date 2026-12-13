// @vitest-environment jsdom
/** Solo's home never passes the direct form, whatever the server is configured with. */
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const seen = vi.hoisted(() => [] as Array<{ direct?: boolean }>);
vi.mock('@/lib/portfolio-actions', async (original) => {
  const real = await original<typeof import('@/lib/portfolio-actions')>();
  return {
    ...real,
    computePortfolioActions: (input: Parameters<typeof real.computePortfolioActions>[0]) => {
      seen.push(input);
      return real.computePortfolioActions(input);
    },
  };
});
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

import { SoloCommandLayout } from '@/components/SoloCommandLayout';
import { demoDashboardData } from '@/lib/demo-data';
import { buildSoloMarketDashboard } from '@/lib/local-dashboard';
import { addLocalHolding } from '@/lib/local-portfolio';

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Solo home', () => {
  it('cannot get the direct form', async () => {
    vi.stubEnv('FOUNDER_EMAILS', 'owner@example.test');
    // The split history answers with no splits, so the loss is a real one.
    const history = { [demoDashboardData.signals[0].symbol]: { currency: 'USD', dividends: [], splits: [], closes: {}, readAt: '2026-12-07T00:00:00Z' } };
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ actions: history })));
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    });
    Object.defineProperty(window, 'localStorage', { configurable: true, value: localStorage });
    // These cards are widgets the reader has added to Home (off until then since 0.318.0).
    stored.set('lyra.commandLayout.v2', JSON.stringify({ order: ['goal-cockpit', 'next-best', 'portfolio-exposure'], hidden: [], seen: ['goal-cockpit', 'next-best', 'portfolio-exposure'] }));
    // Bought far above today's price, so the card is past the loss line.
    addLocalHolding({ symbol: demoDashboardData.signals[0].symbol, quantity: 10, averageBuyPrice: 100000 });
    const data = buildSoloMarketDashboard(demoDashboardData, demoDashboardData.signals);
    const sections = ['goal-cockpit', 'next-best', 'portfolio-exposure'].map((id) => ({ id, title: id, node: null }));
    const props = { sourceData: data, market: {}, sections } as unknown as Parameters<typeof SoloCommandLayout>[0];
    const view = render(<SoloCommandLayout {...props} />);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((input) => !input.direct)).toBe(true);
    await waitFor(() => expect(view.container.textContent).toMatch(/past the -8% loss line|setup has broken/));
    expect(view.container.textContent).not.toMatch(/trim|bank some|risk-free|exit plan|exit review|reduce risk/i);
  });
});

// @vitest-environment jsdom
/** A widget the reader switched on must draw something: Your holdings in depth on Solo, one holding, whatever the split read says. */
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));
vi.mock('@/components/TradingViewChart', () => ({ TradingViewChart: () => null, DEFAULT_CHART_INDICATORS: { bb: true, rsi: false, macd: false } }));

import { SoloCommandLayout } from '@/components/SoloCommandLayout';
import { demoDashboardData } from '@/lib/demo-data';
import { buildSoloMarketDashboard } from '@/lib/local-dashboard';
import { addLocalHolding } from '@/lib/local-portfolio';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Your holdings in depth, switched on in Solo', () => {
  for (const symbols of [['NVDA'], ['ZZQX'], ['NVDA', 'MSFT', 'AMD', 'CRM', 'CRWD']]) {
    it(`draws the card with ${symbols.length} holding(s) (${symbols.join(', ')}), splits not yet read`, async () => {
      const stored = new Map<string, string>();
      vi.stubGlobal('localStorage', {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => void stored.set(key, value),
        removeItem: (key: string) => void stored.delete(key),
      });
      Object.defineProperty(window, 'localStorage', { configurable: true, value: localStorage });
      stored.set('lyra.commandLayout.v2', JSON.stringify({ order: ['holdings'], hidden: [], seen: ['holdings'] }));
      vi.stubGlobal('fetch', async () => new Response('{}'));
      for (const symbol of symbols) addLocalHolding({ symbol, quantity: 5, averageBuyPrice: 50 });
      const data = buildSoloMarketDashboard(demoDashboardData, demoDashboardData.signals);
      const props = { sourceData: data, market: {}, sections: [{ id: 'holdings', title: 'holdings', node: null }] } as unknown as Parameters<typeof SoloCommandLayout>[0];
      const view = render(<SoloCommandLayout {...props} />);
      await waitFor(() => expect(view.container.querySelector('[data-widget="holdings"]')?.textContent ?? '').toContain('Your holdings in depth'));
    });
  }
});

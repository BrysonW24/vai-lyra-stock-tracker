// @vitest-environment jsdom
/** Home with no accounts: a calendar that did not answer is named on Next for you, and one it never keeps is not. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

import { SoloCommandLayout } from '@/components/SoloCommandLayout';
import { demoDashboardData } from '@/lib/demo-data';
import { buildSoloMarketDashboard } from '@/lib/local-dashboard';

const data = buildSoloMarketDashboard(demoDashboardData, demoDashboardData.signals);
const home = (calendarUnavailable: boolean) => {
  const props = { sourceData: data, market: {}, sections: [{ id: 'needs-you', node: null }], reportDates: null, calendarUnavailable } as unknown as Parameters<typeof SoloCommandLayout>[0];
  return <SoloCommandLayout {...props} />;
};

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ actions: {} })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('names a calendar that did not answer, never says nothing needs them, and says nothing of one it does not keep', async () => {
  const { rerender } = render(home(true));
  expect(await screen.findByText('Lyra could not read the calendar just now.')).toBeTruthy();
  expect(screen.queryByText('Nothing needs you today')).toBeNull();
  rerender(home(false));
  expect(screen.queryByText('Lyra could not read the calendar just now.')).toBeNull();
});

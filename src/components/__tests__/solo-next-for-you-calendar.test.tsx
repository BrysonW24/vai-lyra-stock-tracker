// @vitest-environment jsdom
/** Home with no accounts: a calendar that did not answer is named on Next for you, and one it never keeps is not. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

import { SoloCommandLayout } from '@/components/SoloCommandLayout';
import { demoDashboardData } from '@/lib/demo-data';
import { buildSoloMarketDashboard } from '@/lib/local-dashboard';

const data = buildSoloMarketDashboard(demoDashboardData, demoDashboardData.signals);
const home = (over: object) => {
  const props = { sourceData: data, market: {}, sections: [], reportDates: null, ...over } as unknown as Parameters<typeof SoloCommandLayout>[0];
  return render(<SoloCommandLayout {...props} />);
};

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ actions: {} })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('names a calendar that did not answer, and never says nothing needs them', async () => {
  home({ calendarUnavailable: true });
  await waitFor(() => expect(screen.getByText('Lyra could not read the calendar just now.')).toBeTruthy());
  expect(screen.queryByText('Nothing needs you today')).toBeNull();
});

it('says nothing of a calendar this install does not keep', async () => {
  const { container } = home({ calendarUnavailable: false });
  await waitFor(() => expect(container.querySelector('[data-skeleton]')).toBeNull());
  expect(container.textContent).not.toContain('could not read the calendar');
});

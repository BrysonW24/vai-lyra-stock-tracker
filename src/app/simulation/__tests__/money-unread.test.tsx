// @vitest-environment jsdom
/** What-if tests open in the reader's own currency. One that could not be read is said, and no form opens in US dollars instead. */
import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ money: null as unknown }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/simulation' }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/components/simulation/SimulationLab', () => ({ SimulationLab: ({ baseCurrency }: { baseCurrency?: string | null }) => <p>form in {String(baseCurrency)}</p> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ mode: 'supabase', portfolio: [], signals: [] }) }));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => at.money }));

import SimulationPage from '../page';

const text = () => document.body.textContent ?? '';
afterEach(cleanup);

it('says the cash and currency could not be loaded', async () => {
  at.money = { unread: true };
  render(await SimulationPage());
  expect(text()).toContain('could not load your cash and currency');
  expect(text()).not.toContain('form in');
});

it('opens for a reader who saved a currency, and for one who saved none', async () => {
  at.money = { baseCurrency: 'AUD' };
  render(await SimulationPage());
  expect(text()).toContain('form in AUD');
  cleanup();
  at.money = { baseCurrency: null };
  render(await SimulationPage());
  expect(text()).toContain('form in null');
  expect(text()).not.toContain('could not load');
});

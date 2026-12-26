// @vitest-environment jsdom
/** The price beside other names says where its figures came from and the day they were stored, and never guesses either. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PriceAgainstOthers } from '@/components/tickers/PriceAgainstOthers';
import type { PriceContext } from '@/lib/price-context';

const mocks = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@/lib/price-context-live', () => ({ getPriceContext: mocks.read }));
afterEach(cleanup);

const context: PriceContext = { measure: 'profit', value: 60, middle: 20, others: 21, place: 'dearer' };
const shown = async (over: Partial<PriceContext> = {}) => {
  mocks.read.mockResolvedValue({ ...context, ...over });
  return render(await PriceAgainstOthers({ symbol: 'NVDA' })).container.textContent;
};

it('names the source and the day the figures were stored', async () => {
  expect(await shown({ source: 'Finnhub company profile and metrics', asOf: '2026-12-19' })).toMatch(/Finnhub, stored Sat 19 Dec; the other names as last stored$/);
});

it('says only what was kept, and nothing when neither was', async () => {
  expect(await shown({ source: 'Finnhub company profile and metrics' })).toMatch(/Finnhub; the other names as last stored$/);
  cleanup();
  expect(await shown({ asOf: '2026-12-19' })).toMatch(/Stored Sat 19 Dec; the other names as last stored$/);
  cleanup();
  expect(await shown()).not.toMatch(/Finnhub|[Ss]tored/);
});

it('says how old the other names are, when the day of every one was kept', async () => {
  const own = { source: 'Finnhub company profile and metrics', asOf: '2026-12-19' };
  expect(await shown({ ...own, othersAsOf: { from: '2026-12-14', to: '2026-12-19' } })).toMatch(/Finnhub, stored Sat 19 Dec; the other names stored Mon 14 Dec to Sat 19 Dec$/);
  cleanup();
  expect(await shown({ ...own, othersAsOf: { from: '2026-12-19', to: '2026-12-19' } })).toMatch(/; the other names stored Sat 19 Dec$/);
});

it('draws nothing when the name cannot be compared', async () => {
  mocks.read.mockResolvedValue(null);
  expect(await PriceAgainstOthers({ symbol: 'NVDA' })).toBeNull();
});

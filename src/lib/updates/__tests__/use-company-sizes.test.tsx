// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useCompanySizes } from '../use-company-sizes';

afterEach(() => vi.unstubAllGlobals());

it('sizes a company from the figure turned into US dollars, never from the one in its own currency', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({ sizes: { 'BHP.AX': 250_000, TSM: 53_550_000 }, tiers: { 'BHP.AX': { tier: 'large', marketCapUsdM: 162_500 } } }),
  })));
  const { result } = renderHook(() => useCompanySizes(['BHP.AX', 'TSM'], true));
  await waitFor(() => expect(result.current('bhp.ax')).toBe('large'));
  expect(result.current('TSM')).toBeNull();
});

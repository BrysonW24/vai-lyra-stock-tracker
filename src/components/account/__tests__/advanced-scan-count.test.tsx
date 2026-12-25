// Advanced counts the names the Scan list counts, not every listed name (walk, 21 Dec: 103 beside 99).
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

const dashboard = vi.hoisted(() => ({ mode: 'supabase', tickers: [] as object[], signals: [] as object[], unavailable: false }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => dashboard }));

import AdvancedPage from '@/app/account/advanced/page';

const count = async () => ((await AdvancedPage()) as ReactElement<{ scanCount: number | null }>).props.scanCount;
const tickers = [
  { symbol: 'AAA', isActive: true, scanEnabled: true },
  { symbol: 'BBB', isActive: true, scanEnabled: false },
  { symbol: 'CCC', isActive: false, scanEnabled: true },
];

describe('the Scan list count on Advanced', () => {
  it("counts an account's switched-on names", async () => {
    Object.assign(dashboard, { mode: 'supabase', tickers, signals: [], unavailable: false });
    expect(await count()).toBe(1);
  });

  it('gives no count when the names could not be read, so the row can say so', async () => {
    Object.assign(dashboard, { mode: 'supabase', tickers: [], signals: [], unavailable: true });
    expect(await count()).toBeNull();
  });

  it('counts the names with a real score where there is no account', async () => {
    Object.assign(dashboard, { mode: 'solo', unavailable: false, tickers, signals: [{ symbol: 'AAA' }, { symbol: 'BBB' }, { symbol: 'CCC', sample: true }] });
    expect(await count()).toBe(2);
  });
});

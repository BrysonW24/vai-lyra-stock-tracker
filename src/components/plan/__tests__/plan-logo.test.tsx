// @vitest-environment jsdom
/**
 * A company with no logo gets one stand-in everywhere on Plan: the kit's logo box, with the same letters the
 * pretend-money sheet's row shows. Plan used to draw its own coloured badge with one letter beside the kit's two.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TickerRow } from '@/components/ScreenKit';
import { TradePlanCard, type PlanSymbolContext } from '@/components/plan/TradePlanCard';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

beforeEach(() => installMemoryStorage());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const outcome = { winRatePct: 55, avgWinPct: 9, avgLossPct: 5 };
const names: PlanSymbolContext[] = [
  { symbol: 'KO', name: 'Coca-Cola', close: 60, status: 'strong_setup', outcome, provenance: 'illustrative' },
  { symbol: 'NVDA', name: 'Nvidia', close: 200, status: 'strong_setup', outcome, provenance: 'illustrative' },
];
/** What a logo box is, apart from its mark: its size and the letters under the mark. */
const box = (within: ParentNode) => [...within.querySelectorAll('[data-logo]')].map((el) => `${el.getAttribute('data-logo')}:${el.getAttribute('data-letters')}`);

describe("Plan's stand-in for a company with no logo", () => {
  it('is the kit row\'s own: the same box and the same two letters, in the list and once a ticker is chosen', () => {
    const kit = render(
      <ul>
        <TickerRow symbol="KO" company="Coca-Cola" />
      </ul>,
    );
    const [kitBox] = box(kit.container);
    expect(kitBox).toBe('row:KO');
    kit.unmount();

    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ valid: false, price: null })));
    const plan = render(<TradePlanCard symbols={names} defaultAccountSize={10000} baseCurrency="USD" defaultMaxPositionPct={20} hasCapitalOnFile />);
    expect(box(plan.container)).toHaveLength(2);
    expect(box(plan.container)).toEqual(expect.arrayContaining([kitBox, 'row:NV']));
    fireEvent.click(screen.getByRole('button', { name: /^KO/ }));
    expect(box(screen.getByRole('button', { name: 'Change ticker, currently KO' }))).toEqual([kitBox]);
  });

});

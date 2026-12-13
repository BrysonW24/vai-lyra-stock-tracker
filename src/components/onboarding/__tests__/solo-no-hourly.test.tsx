// @vitest-environment jsdom
/** Solo has no hourly scan, so setup neither marks a suggestion as scanned nor says it is about to scan. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SetupSummaryCard } from '@/components/onboarding/SetupSummaryCard';
import { TickerLookupInput } from '@/components/onboarding/TickerLookupInput';

const account = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => account.on }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const scanning = (activeSymbols: string[] | null, symbols: string[] = ['NVDA']) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ activeSymbols, symbols }) })));
const suggest = () => {
  const view = render(<TickerLookupInput onAdd={() => {}} />);
  const input = view.container.querySelector('input') as HTMLInputElement;
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'NVDA' } });
  expect(screen.getByText('Nvidia', { exact: false })).toBeTruthy();
};
const summary = () => {
  vi.stubGlobal('fetch', async () => new Response('{}'));
  return render(<SetupSummaryCard state={{ watchlist: [], portfolio: [] } as never} onFinish={() => {}} />).container.textContent;
};

describe('the scanned dot on ticker suggestions', () => {
  it('is not drawn on Solo', () => {
    account.on = false;
    suggest();
    expect(screen.queryByTitle('Enabled in the scan schedule at last check')).toBeNull();
  });

  it('is drawn on an account for a name the scan holds', async () => {
    account.on = true;
    scanning(['NVDA']);
    suggest();
    expect(await screen.findByTitle('Enabled in the scan schedule at last check')).toBeTruthy();
  });

  it.each(['ABBN.SW', 'AXP', 'BILL', 'CHKP', 'CLSK', 'DT', 'EBAY', 'ISRG', 'MELI', 'MRCY', 'NUWE', 'SE', 'UPST'])(
    'is not drawn for %s, which is suggested but not scanned',
    async (symbol) => {
      account.on = true;
      scanning(['NVDA']);
      const view = render(<TickerLookupInput onAdd={() => {}} />);
      await act(async () => {});
      const input = view.container.querySelector('input') as HTMLInputElement;
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: symbol } });
      const row = [...view.container.querySelectorAll('button span.font-mono')].find((node) => node.textContent === symbol);
      expect(row).toBeTruthy();
      expect(row?.closest('button')?.querySelector('[title="Enabled in the scan schedule at last check"]')).toBeNull();
    },
  );

  it('is not drawn when the scan list cannot be read', async () => {
    account.on = true;
    scanning(null);
    suggest();
    await act(async () => {});
    expect(screen.queryByTitle('Enabled in the scan schedule at last check')).toBeNull();
  });

  it('does not mark a just-disabled name even while its old score is cached', async () => {
    account.on = true;
    scanning([], ['NVDA']);
    suggest();
    await act(async () => {});
    expect(screen.queryByTitle('Enabled in the scan schedule at last check')).toBeNull();
  });
});

describe('the last setup step', () => {
  it('says what Solo will do next, not that it is ready to scan', () => {
    account.on = false;
    const shown = summary();
    // Coverage names what Solo scores; the Ready line says what happens next and does not repeat it.
    expect(shown).toContain('a few US tech names from daily prices');
    expect(shown).toContain('Ready. Open your dashboard next');
    expect(shown).not.toMatch(/ready to scan|signal changes/i);
  });

  it('keeps the account wording', () => {
    account.on = true;
    expect(summary()).toContain('Ready to scan.');
  });
});

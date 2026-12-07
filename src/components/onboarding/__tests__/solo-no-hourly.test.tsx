// @vitest-environment jsdom
/** Solo has no hourly scan, so setup neither marks a suggestion as scanned nor says it is about to scan. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SetupSummaryCard } from '@/components/onboarding/SetupSummaryCard';
import { TickerLookupInput } from '@/components/onboarding/TickerLookupInput';

const account = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => account.on }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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
    expect(screen.queryByTitle('Scanned hourly')).toBeNull();
  });

  it('is drawn on an account', () => {
    account.on = true;
    suggest();
    expect(screen.getAllByTitle('Scanned hourly').length).toBeGreaterThan(0);
  });
});

describe('the last setup step', () => {
  it('says what Solo will do next, not that it is ready to scan', () => {
    account.on = false;
    const shown = summary();
    expect(shown).toContain('Lyra scores a few US tech names from daily prices');
    expect(shown).not.toMatch(/ready to scan|signal changes/i);
  });

  it('keeps the account wording', () => {
    account.on = true;
    expect(summary()).toContain('Ready to scan.');
  });
});

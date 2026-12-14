// @vitest-environment jsdom
/**
 * Row 425 (audit V4-021, V4-022, V4-024), on the one-list Watchlist: the heading is one word, the
 * score is explained once behind "How it works" on every width, an empty list is one sentence
 * with the add line above it, and the fields say what they do.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WatchlistHeading, WatchlistSource } from '@/components/watchlist/WatchlistIntro';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
afterEach(cleanup);

describe('the heading (V4-022)', () => {
  it('is one word, with the score explained once behind a fold under the list', () => {
    render(<WatchlistHeading />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Watchlist');
    const { container } = render(<WatchlistSource bands="60 or more is worth watching." cadence="Scores update daily." soloMode={false} />);
    expect(container.querySelector('[data-watchlist-lede]')?.textContent).toBe('Scores update daily.');
    const fold = container.querySelector('details') as HTMLDetailsElement;
    expect(fold.open).toBe(false);
    expect(fold.querySelector('summary')?.textContent).toContain('How the score works');
    expect(screen.getByRole('link', { name: 'How it works' })).toBeTruthy();
    expect(fold.textContent).toContain('60 or more is worth watching.');
    // One explanation, not a desktop copy and a phone copy.
    expect(container.querySelectorAll('details')).toHaveLength(1);
  });

  it('keeps where Solo stores the list and that it sends no alerts behind the same fold', () => {
    const { container } = render(<WatchlistSource bands="" cadence="Recomputed from daily prices." soloMode />);
    expect(container.querySelector('details')?.textContent).toContain('Your list is saved on this device.');
    expect(container.querySelector('details')?.textContent).toContain('Solo sends no alerts.');
  });
});

describe('an empty list (V4-021)', () => {
  it.each([true, false])('is one sentence, with a way to add a name (Solo: %s)', (soloMode) => {
    const { container } = render(<><AddWatchRuleForm /><WatchTriggers rows={[]} signals={[]} soloMode={soloMode} /></>);
    const empty = container.querySelectorAll('[data-watchlist-empty]');
    expect(empty).toHaveLength(1);
    expect([...empty[0].querySelectorAll('p')].map((p) => p.textContent)).toEqual(['Not watching anything yet.', 'Add a ticker above.']);
    expect(screen.getByLabelText('Ticker')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy();
  });
});

describe('the alert fields (V4-024)', () => {
  it('say what they do', () => {
    render(<AddWatchRuleForm />);
    expect((screen.getByLabelText(/Price level/) as HTMLInputElement).name).toBe('targetPrice');
    expect(screen.getByLabelText('Price level (USD)')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'BHP.AX' } });
    expect(screen.getByLabelText('Price level (AUD)')).toBeTruthy();
    expect((screen.getByLabelText('Alert me when the setup score reaches') as HTMLInputElement).name).toBe('targetSignalScore');
    expect(screen.queryByText('Buy under ($)')).toBeNull();
    expect(screen.queryByText('Signal score ≥')).toBeNull();
  });
});

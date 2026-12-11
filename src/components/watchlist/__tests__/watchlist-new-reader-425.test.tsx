// @vitest-environment jsdom
/**
 * Row 425 (audit V4-021, V4-022, V4-024): the watchlist for a new reader. One short line says
 * what the list is, the score is explained behind "How the score works" on every width, an
 * empty list is a sentence and one action, and the alert fields say what they do.
 * (V4-023 column names and the KPI strip wait for #424, which holds those lines.)
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WatchlistEmpty, WatchlistIntro } from '@/components/watchlist/WatchlistIntro';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
afterEach(cleanup);

describe('the heading (V4-022)', () => {
  it('is one short line, with the score explained behind a fold', () => {
    const { container } = render(<WatchlistIntro bands="60 or more is worth watching." cadence="Scores update daily." />);
    expect(container.querySelector('[data-watchlist-lede]')?.textContent).toBe(
      'The names you follow, each with its setup score and how close it is to your level. Scores update daily.',
    );
    const fold = container.querySelector('details') as HTMLDetailsElement;
    expect(fold.open).toBe(false);
    expect(fold.querySelector('summary')?.textContent?.trim()).toBe('How the score works');
    expect(fold.textContent).toContain('60 or more is worth watching.');
    // One explanation, not a desktop copy and a phone copy.
    expect(container.querySelectorAll('details')).toHaveLength(1);
  });
});

describe('an empty list (V4-021)', () => {
  it('is a sentence and one action that goes to the form', () => {
    render(<WatchlistEmpty />);
    expect(screen.getByText('You are not watching any names yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Add your first name' }).getAttribute('href')).toBe('#watch-rule');
  });
});

describe('the alert fields (V4-024)', () => {
  it('say what they do', () => {
    render(<AddWatchRuleForm />);
    expect((screen.getByLabelText(/Alert me if the price falls to/) as HTMLInputElement).name).toBe('targetPrice');
    expect(screen.getByLabelText('Alert me if the price falls to (USD)')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'BHP.AX' } });
    expect(screen.getByLabelText('Alert me if the price falls to (AUD)')).toBeTruthy();
    expect((screen.getByLabelText('Alert me when the setup score reaches') as HTMLInputElement).name).toBe('targetSignalScore');
    expect(screen.queryByText('Buy under ($)')).toBeNull();
    expect(screen.queryByText('Signal score ≥')).toBeNull();
  });
});

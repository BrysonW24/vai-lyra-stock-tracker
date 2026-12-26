// @vitest-environment jsdom
/**
 * Row 425 (audit V4-021, V4-022, V4-024), on the one-list Watchlist: the heading is one word, the
 * score is explained once, on How it works, reached from the one line under the list on every
 * width, an empty list is one sentence with the add line above it, and the fields say what they do.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WATCH_FORM_MORE_EVENT, WatchlistHeading, WatchlistSource } from '@/components/watchlist/WatchlistIntro';
import { HowLyraWorks } from '@/components/HowLyraWorks';
import { SCORE_BANDS_SENTENCE } from '@/lib/score-bands';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
afterEach(cleanup);

describe('the heading (V4-022)', () => {
  it('is one word, with the score explained once on How it works, linked from the line under the list', () => {
    render(<WatchlistHeading />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Watchlist');
    const { container } = render(<WatchlistSource closeDay={null} soloMode={false} />);
    // How often scores update, linked to the pipeline; no fold under the list.
    expect(container.textContent).toContain('Scores update twice an hour');
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe('/account/how-it-works#pipeline');
    expect(container.querySelectorAll('details')).toHaveLength(0);
    // With the add form's More open, the line names the score bands and links to the score.
    act(() => {
      window.dispatchEvent(new CustomEvent(WATCH_FORM_MORE_EVENT, { detail: { open: true } }));
    });
    expect([...container.querySelectorAll('p')].map((p) => p.textContent)).toEqual([
      '60 or more is worth watching.',
      '75 or more is a strong setup. How it works',
    ]);
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe('/account/how-it-works#score');
    // The page it links to explains the score once, with the bands, and says how often it updates.
    const page = render(<HowLyraWorks />).container;
    expect(page.querySelector('#score')?.textContent).toContain(SCORE_BANDS_SENTENCE);
    expect(page.querySelector('#pipeline')?.textContent).toContain('twice an hour');
  });

  it('says which close the prices are from when they share one', () => {
    const { container } = render(<WatchlistSource closeDay="Fri 11 Dec" soloMode={false} />);
    expect(container.textContent).toContain('Prices at the last close, Fri 11 Dec');
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe('/account/how-it-works#watchlist-portfolio');
  });

  it('keeps where Solo stores the list and that it sends no alerts on How it works', () => {
    const { container } = render(<WatchlistSource closeDay={null} soloMode />);
    expect(container.textContent).toContain('Scores are recomputed from daily prices');
    const section = render(<HowLyraWorks />).container.querySelector('#watchlist-portfolio');
    expect(section?.textContent).toContain('On Solo, your watchlist and holdings are saved in this browser.');
    expect(section?.textContent).toContain('Solo sends no alerts.');
  });
});

describe('an empty list (V4-021)', () => {
  it.each([true, false])('is one sentence, with a way to add a name (Solo: %s)', (soloMode) => {
    const { container } = render(<><AddWatchRuleForm /><WatchTriggers rows={[]} signals={[]} soloMode={soloMode} /></>);
    const empty = container.querySelectorAll('[data-watchlist-empty]');
    expect(empty).toHaveLength(1);
    expect([...empty[0].querySelectorAll('p')].map((p) => p.textContent)).toEqual(['Not watching anything yet.', 'Add a ticker below to follow its price and score.']);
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
    expect((screen.getByLabelText('Setup score to watch for') as HTMLInputElement).name).toBe('targetSignalScore');
    expect(screen.queryByText('Buy under ($)')).toBeNull();
    expect(screen.queryByText('Signal score ≥')).toBeNull();
  });
});

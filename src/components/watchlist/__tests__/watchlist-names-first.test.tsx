// @vitest-environment jsdom
/** v3 review, money screens, 4: names before forms. The counts are one line, Add is in the head, the form is under the names. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/watchlist' }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

import { WatchlistAlerts } from '@/components/watchlist/BookAlerts';
import { countWords, WatchlistCounts } from '@/components/watchlist/WatchlistCounts';
import { WatchlistHeading } from '@/components/watchlist/WatchlistIntro';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the counts, in one line', () => {
  it('says how many names, then what is near your level and what is strong', () => {
    expect(countWords(4, 1, 1)).toBe('4 names \u00b7 1 near your level \u00b7 1 strong');
    expect(countWords(4, 1, 0)).toBe('4 names \u00b7 1 near your level');
  });

  it('says one name as one name, and leaves out a count of none', () => {
    expect(countWords(1, 0, 0)).toBe('1 name');
    expect(countWords(3, 0, 2)).toBe('3 names \u00b7 2 strong');
  });

  it('is what the page shows, and still opens every count', () => {
    const { container } = render(<WatchlistCounts simple rows={[{ scanned: true, signalScore: 78 }, { scanned: true, signalScore: 40 }]} />);
    const summary = container.querySelector('[data-watch-counts] summary')!;
    expect(summary.textContent).toBe('2 names \u00b7 1 strong');
    fireEvent.click(summary);
    expect(container.textContent).toContain('Every name on your watchlist.');
  });
});

describe('Add, in the head', () => {
  it('goes to the add form and puts the reader in its Ticker box', () => {
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => { run(0); return 0; });
    render(
      <>
        <WatchlistHeading />
        <section id="watch-rule"><input name="symbol" aria-label="Ticker" /></section>
      </>,
    );
    const add = screen.getByRole('link', { name: 'Add a name' });
    expect(add.getAttribute('href')).toBe('#watch-rule');
    expect(add.textContent).toBe('Add');
    fireEvent.click(add);
    expect(document.activeElement).toBe(screen.getByLabelText('Ticker'));
  });

  it('keeps the page name as the one heading', () => {
    render(<WatchlistHeading />);
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Watchlist');
  });
});

describe('the order of the page', () => {
  it('puts the names first and the add form after them', () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: false })));
    const { container } = render(
      <WatchlistAlerts names={[]} foot={<div data-part="form" />}>
        <div data-part="names" />
      </WatchlistAlerts>,
    );
    expect([...container.querySelectorAll('[data-part]')].map((part) => part.getAttribute('data-part'))).toEqual(['names', 'form']);
  });
});

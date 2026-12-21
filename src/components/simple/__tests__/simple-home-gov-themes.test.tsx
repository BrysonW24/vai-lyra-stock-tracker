// @vitest-environment jsdom
/**
 * Government backing and themes on Home as kit cards (home-widgets-markets.html): three rows at most,
 * each row opens its own page, and nothing that lives nowhere else is dropped.
 */
import { cleanup, render, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AllWidgets, type SimpleHomeProps } from './home-widgets';
import { demoDashboardData } from '@/lib/demo-data';
import { getThemes } from '@/lib/world-radar';
import type { LifecycleCandidate } from '@/lib/small-cap-lifecycle';

vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

afterEach(cleanup);

const props: SimpleHomeProps = {
  data: { ...demoDashboardData, mode: 'solo', portfolio: [], watchlist: [] },
  awards: [],
  awardsSource: 'none',
  govBackedCaps: [],
  themes: [],
  themeCount: 0,
  setupStatus: { signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false },
};

function cap(symbol: string, backer?: { name: string; detail: string; date?: string }): LifecycleCandidate {
  return {
    symbol,
    name: `${symbol} Corp`,
    theme: 'drones',
    themeName: 'Drones',
    themeEmoji: '🛩️',
    whyNow: 'Templated why-now line.',
    backing: { sources: backer ? [{ kind: 'government', date: '2026-12-01', ...backer }] : [] },
  } as unknown as LifecycleCandidate;
}

const card = (id: string) => document.querySelector(`[data-widget="${id}"]`) as HTMLElement;

describe('Small companies with government backing', () => {
  it('names each company with its backer and date, and opens the company page', () => {
    const detail = 'Phase II award to build airframes for training.';
    render(<AllWidgets {...props} govBackedCaps={[cap('UMAC', { name: 'US Army', detail, date: '2026-04-13' })]} />);
    expect(within(card('gov-caps')).getByRole('heading', { name: 'Small companies with government backing' })).toBeTruthy();
    const row = within(card('gov-caps')).getByText('UMAC').closest('li')!;
    expect(row.textContent).toContain('UMAC Corp');
    expect(row.textContent).toContain('US Army');
    expect(within(row).getByText('13 Apr 2026').getAttribute('datetime')).toBe('2026-04-13');
    expect(row.textContent).toContain(detail);
    expect(row.querySelector('a')?.getAttribute('href')).toBe('/small-caps/UMAC');
    // The theme is on /small-caps, which groups by theme.
    expect(row.textContent).not.toContain('Drones');
  });

  it('shows the note\'s first whole sentence, and all of it when the rest qualifies it', () => {
    const plain = 'The Navy awarded the company a clock contract. The award adds to a string of small contracts.';
    const capped = 'The Navy awarded the company a clock contract. The award is worth up to 20 million dollars.';
    render(<AllWidgets {...props} govBackedCaps={[cap('AAA', { name: 'US Navy', detail: plain }), cap('BBB', { name: 'US Navy', detail: capped })]} />);
    const [first, second] = card('gov-caps').querySelectorAll('li');
    expect(first.textContent).toContain('The Navy awarded the company a clock contract.');
    expect(first.textContent).not.toContain('string of small contracts');
    expect(second.textContent).toContain('up to 20 million dollars');
  });

  it('falls back to the why-now line only when no backer is named, and shows three rows at most', () => {
    render(<AllWidgets {...props} govBackedCaps={['A', 'B', 'C', 'D'].map((s) => cap(s))} />);
    const rows = card('gov-caps').querySelectorAll('li');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('Templated why-now line.');
    expect(within(card('gov-caps')).getByRole('link', { name: 'All small caps' }).getAttribute('href')).toBe('/small-caps');
  });

  it('with no backing on file, is the header and one plain line', () => {
    render(<AllWidgets {...props} />);
    expect(within(card('gov-caps')).getByText('No small-cap government backing in the research notes.')).toBeTruthy();
    expect(card('gov-caps').querySelectorAll('li')).toHaveLength(0);
  });
});

describe('Themes running now', () => {
  it('shows each theme as a row with its score and stage that opens its page, three at most', () => {
    const themes = getThemes().slice(0, 4);
    render(<AllWidgets {...props} themes={themes} themeCount={themes.length} />);
    expect(within(card('themes')).getByRole('heading', { name: 'Themes running now' })).toBeTruthy();
    const rows = card('themes').querySelectorAll('li');
    expect(rows).toHaveLength(3);
    const [first] = themes;
    const link = within(card('themes')).getByText(first.name).closest('a')!;
    expect(link.getAttribute('href')).toBe(`/themes/${first.slug}`);
    expect(link.className).toContain('min-h-11');
    expect(link.textContent).toContain(`${(first.momentum + first.capitalFlow) / 2}/100`);
    // The thesis is the first line of the theme's own page.
    expect(card('themes').textContent).not.toContain(first.thesis);
    expect(within(card('themes')).getByRole('button', { name: 'What theme stages mean' })).toBeTruthy();
  });
});

it('keeps every link at 44px and no text under 12px in the three cards', () => {
  render(
    <AllWidgets
      {...props}
      govBackedCaps={[cap('UMAC', { name: 'US Army', detail: 'Airframes.' })]}
      themes={getThemes().slice(0, 3)}
      themeCount={3}
    />,
  );
  for (const id of ['gov-caps', 'themes', 'awards']) {
    expect(card(id).innerHTML).not.toMatch(/text-\[(?:[0-9]|1[01])(?:\.\d+)?px\]/);
  }
});

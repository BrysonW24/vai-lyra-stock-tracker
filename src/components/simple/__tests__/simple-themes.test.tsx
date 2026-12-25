// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleThemes, SimpleThemesPending, weekEnds } from '@/components/simple/SimpleThemes';
import { HOME_WIDGETS, homeStacks } from '@/lib/command-layout';
import { getTheme } from '@/lib/world-radar';
import { wordsWidth } from '@/lib/tree-map';
import { WORLD_INSTRUMENTS } from '@/lib/world/instruments';
import type { StoredSeries } from '@/lib/world/stored';
import { rankThemes, type ThemeRanks } from '@/lib/world/theme-ranks';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
afterEach(cleanup);

/** Friday 25 December 2026, 1:00 UTC. */
const NOW = new Date('2026-12-25T01:00:00Z');
const MOVES: Record<string, number> = { quantum: -2.4, cybersecurity: -0.3, robotics: 0.6, chips: 1.2, ai: 3.1 };

/** Flat closes to `day`, then each theme's own move over the last five sessions. A company takes the first theme above it is in. */
function closes(leaveOut: string[] = [], usDay = '2026-12-24') {
  const stored = new Map<string, StoredSeries>();
  for (const { symbol, kind, themes, region } of WORLD_INSTRUMENTS) {
    const theme = Object.keys(MOVES).find((id) => themes?.includes(id));
    if (kind !== 'stock' || !theme || leaveOut.includes(theme)) continue;
    const day = region === 'us' ? usDay : '2026-12-24';
    stored.set(symbol, { latest: day, bars: { closes: [...Array<number>(11).fill(100), 100 + MOVES[theme]!], times: [], timezone: 'UTC', period: null } });
  }
  return stored;
}
const ranksOf = (...args: Parameters<typeof closes>) => rankThemes(closes(...args)) as Extract<ThemeRanks, { status: 'ok' }>;
const blocks = () => [...document.querySelectorAll<HTMLElement>('[data-theme-block]')];
const text = (name: string) => within(document.querySelector<HTMLElement>(`[data-theme-block="${name}"]`)!).getByRole('link').getAttribute('aria-label');

describe('Themes this week on Home', () => {
  it('draws one block a theme with its own five-session move, and the day it runs to', () => {
    const ranks = ranksOf();
    render(<SimpleThemes ranks={ranks} now={NOW} />);
    expect(blocks().map((block) => block.dataset.themeBlock)).toEqual(['AI', 'Chips', 'Robotics', 'Cyber', 'Quantum']);
    const printed = (id: string) => {
      const move = ranks.themes.find((theme) => theme.theme === id)!.avg5d;
      return `${move > 0 ? '+' : '-'}${Math.abs(move).toFixed(1)}%`;
    };
    expect(text('AI')).toBe(`AI ${printed('ai')}`);
    expect(text('Quantum')).toBe(`Quantum ${printed('quantum')}`);
    expect(screen.getByText('Five sessions to Thursday')).toBeTruthy();
  });

  it('opens a theme page that exists', () => {
    render(<SimpleThemes ranks={ranksOf()} now={NOW} />);
    for (const block of blocks()) {
      const href = within(block).getByRole('link').getAttribute('href')!;
      expect(getTheme(href.replace('/themes/', '')), href).toBeTruthy();
    }
  });

  it('gives every block room for a finger and its own name on a 320 phone', () => {
    render(<SimpleThemes ranks={ranksOf()} now={NOW} />);
    // The card's inside on a 320 phone, and the map's height. A block has 1px of gap on each side.
    for (const block of blocks()) {
      const width = (parseFloat(block.style.width) / 100) * 254 - 2;
      const height = (parseFloat(block.style.height) / 100) * 288 - 2;
      expect(width, block.dataset.themeBlock).toBeGreaterThanOrEqual(44);
      expect(height, block.dataset.themeBlock).toBeGreaterThanOrEqual(44);
      expect(width - 12, block.dataset.themeBlock).toBeGreaterThanOrEqual(wordsWidth(block.dataset.themeBlock!));
    }
    expect(screen.getByRole('list', { name: 'Themes this week' }).className).toContain('h-[288px]');
  });

  it('says a theme was not read, in its usual place and size, and never shows it as no move', () => {
    render(<SimpleThemes ranks={ranksOf()} now={NOW} />);
    const place = () => blocks().map((block) => block.getAttribute('style'));
    const usual = place();
    cleanup();
    render(<SimpleThemes ranks={ranksOf(['quantum'])} now={NOW} />);
    expect(text('Quantum')).toBe('Quantum Not read');
    expect(place()).toEqual(usual);
  });

  it('names both days while New York is a session behind', () => {
    expect(weekEnds(ranksOf([], '2026-12-23'), NOW)).toBe('Wednesday or Thursday');
    expect(weekEnds(ranksOf(), NOW)).toBe('Thursday');
    expect(weekEnds(ranksOf(), new Date('2027-01-08T01:00:00Z'))).toBe('Thu 24 Dec');
  });

  it('says so when the closes could not be read, with a way to try again and no figure', () => {
    const { container } = render(<SimpleThemes ranks={{ status: 'unavailable' }} />);
    expect(screen.getByRole('alert').textContent).toContain("This week's closes did not load.");
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(blocks()).toEqual([]);
    expect(container.textContent).not.toMatch(/\d%/);
  });

  it('holds the same room while it reads, when it is read and when it fails, so Home does not move', () => {
    const room = (node: React.ReactElement) => {
      const { container } = render(node);
      const body = container.querySelector('.h-\\[288px\\]')!.closest('section')!.lastElementChild!;
      const kept = [body.className, body.firstElementChild!.className, body.lastElementChild!.textContent];
      cleanup();
      return kept;
    };
    const drawn = room(<SimpleThemes ranks={ranksOf()} now={NOW} />);
    expect(room(<SimpleThemesPending />)).toEqual(drawn);
    expect(room(<SimpleThemes ranks={{ status: 'unavailable' }} />)).toEqual(drawn);
  });

  it('is on Home from the start, across the width, after What moved', () => {
    expect(HOME_WIDGETS['themes-week']).toMatchObject({ label: 'Themes this week', on: true });
    expect(homeStacks(['book', 'needs-you', 'markets-tape', 'watching', 'setups', 'movers', 'themes-week', 'news-tape']).bottom).toEqual(['themes-week', 'news-tape']);
  });
});

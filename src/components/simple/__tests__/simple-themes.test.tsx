// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleThemes, SimpleThemesPending, weekWords } from '@/components/simple/SimpleThemes';
import { HOME_WIDGETS, homeStacks } from '@/lib/command-layout';
import { getTheme } from '@/lib/world-radar';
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
/** How wide each word is at 12px in Verdana, the name bold and the figure not: the widest letters a machine without Apple's font draws. */
const WIDE = { AI: 15.9, Chips: 36.8, Robotics: 58, Cyber: 38.8, Quantum: 62, '-12.3%': 45.6, 'Not read': 52.2 } as Record<string, number>;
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
    expect(screen.getByText('Week to Thursday')).toBeTruthy();
  });

  it('opens a theme page that exists', () => {
    render(<SimpleThemes ranks={ranksOf()} now={NOW} />);
    for (const block of blocks()) {
      const href = within(block).getByRole('link').getAttribute('href')!;
      expect(getTheme(href.replace('/themes/', '')), href).toBeTruthy();
    }
  });

  it('gives every block room for a finger, its name and its figure on a 320 phone', () => {
    render(<SimpleThemes ranks={ranksOf()} now={NOW} />);
    // The card's inside on a 320 phone, and the map's height. A block has 1px of gap on each side.
    for (const block of blocks()) {
      const width = (parseFloat(block.style.width) / 100) * 254 - 2;
      const height = (parseFloat(block.style.height) / 100) * 288 - 2;
      expect(width, block.dataset.themeBlock).toBeGreaterThanOrEqual(44);
      expect(height, block.dataset.themeBlock).toBeGreaterThanOrEqual(44);
      // Its name, and under it the figure or "Not read", which the made-up closes behind the pictures never give. Two lines of 12px and the edges are 40 high.
      for (const words of [block.dataset.themeBlock!, '-12.3%', 'Not read']) expect(width - 12, `${block.dataset.themeBlock}: ${words}`).toBeGreaterThan(WIDE[words]! + 2);
    }
    // The least width never makes a smaller theme look bigger than a larger one.
    const areas = blocks().map((block) => parseFloat(block.style.width) * parseFloat(block.style.height));
    expect(areas).toEqual([...areas].sort((a, b) => b - a));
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

  it('names both days while New York is a session behind, on one line of a 320 phone', () => {
    const later = new Date('2027-01-08T01:00:00Z');
    const lines = [weekWords(ranksOf(), NOW), weekWords(ranksOf([], '2026-12-23'), NOW), weekWords(ranksOf(), later), weekWords(ranksOf([], '2026-12-23'), later)];
    expect(lines).toEqual(['Week to Thursday', 'Week to Wed or Thu', 'Week to Thu 24 Dec', 'Week to 23 or 24 Dec']);
    expect(weekWords({ status: 'ok', asOf: '2026-12-01', usAsOf: '2026-11-30', themes: [] }, NOW)).toBe('Week to 30 Nov or 1 Dec');
  });

  it('says so when the closes could not be read, with a way to try again and no figure', () => {
    const { container } = render(<SimpleThemes ranks={{ status: 'unavailable' }} />);
    expect(screen.getByRole('alert').textContent).toContain("This week's closes did not load.");
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(blocks()).toEqual([]);
    expect(container.textContent).not.toMatch(/\d%/);
  });

  it('shows the last good closes with their day, and says the newest did not load', () => {
    render(<SimpleThemes ranks={{ ...ranksOf(), old: true }} now={NOW} />);
    expect(blocks()).toHaveLength(5);
    expect(screen.getByText('Week to Thursday')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('The newest closes did not load. These are the last ones read. Daily closes: Yahoo Finance');
  });

  it('names where its closes are from on the card, and claims no source when nothing was read', () => {
    render(<SimpleThemes ranks={ranksOf()} now={NOW} />);
    expect(screen.getByText('Daily closes: Yahoo Finance').closest('[aria-hidden]')).toBeNull();
    cleanup();
    render(<SimpleThemes ranks={{ status: 'unavailable' }} />);
    // The line keeps its room so the card is one height, but it is not shown or read out.
    const kept = screen.getByText('Daily closes: Yahoo Finance').closest('p')!;
    expect(kept.getAttribute('aria-hidden')).toBe('true');
    expect(kept.className).toContain('invisible');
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
    expect(room(<SimpleThemes ranks={{ ...ranksOf(), old: true }} now={NOW} />).slice(0, 2)).toEqual(drawn.slice(0, 2));
    expect(room(<SimpleThemes ranks={{ status: 'unavailable' }} />)).toEqual(drawn);
  });

  it('is on Home from the start, across the width, after What moved', () => {
    expect(HOME_WIDGETS['themes-week']).toMatchObject({ label: 'Themes this week', on: true });
    expect(homeStacks(['book', 'needs-you', 'markets-tape', 'watching', 'setups', 'movers', 'themes-week', 'news-tape']).bottom).toEqual(['themes-week', 'news-tape']);
  });
});

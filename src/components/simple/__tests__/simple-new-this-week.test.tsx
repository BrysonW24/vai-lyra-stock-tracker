// @vitest-environment jsdom
/** Home's New this week, as drawn: three counts, each opening its page, and a figure not read said in words. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { newThemeLabel, SimpleNewThisWeek, themeInWords } from '@/components/simple/SimpleNewThisWeek';
import { getSmallCapCompanies, getThemes } from '@/lib/world-radar';
import { shortThemeLabel, WORLD_THEME_SHORT, WORLD_THEMES } from '@/lib/world/instruments';

afterEach(cleanup);
const tiles = () => screen.getAllByRole('link').map((link) => [link.querySelector('b')?.textContent, link.querySelector('[data-week-label]')?.textContent, link.getAttribute('href')]);
const names = () => screen.getAllByRole('link').map((link) => link.getAttribute('aria-label'));

it('draws the three counts in the drawn words, with the day they count from and their sources', () => {
  render(<SimpleNewThisWeek week={{ since: '2026-12-11', smallCaps: ['AAA', 'BBB', 'CCC'], contracts: 2, themes: ['Quantum'] }} />);
  expect(tiles()).toEqual([['3', 'Small caps turning up', '/small-caps'], ['2', 'Government contracts', '/awards'], ['1', 'New theme: quantum', '/themes/quantum-computing']]);
  expect(names()).toEqual(['3 small companies newly turning up: AAA, BBB, CCC', "2 new US government contracts to companies Lyra follows, among the week's largest", '1 theme new in the top five by price: quantum']);
  expect(screen.getByText('Since Fri 11 Dec')).toBeTruthy();
  expect(screen.getByText('Scan and themes: Lyra · Contracts: USAspending')).toBeTruthy();
});

it('names no theme when there are none or several, and says how many', () => {
  const { rerender } = render(<SimpleNewThisWeek week={{ since: '2026-12-11', smallCaps: [], contracts: 0, themes: [] }} />);
  expect(tiles().map(([figure, label]) => [figure, label])).toEqual([['0', 'Small caps turning up'], ['0', 'Government contracts'], ['0', 'New themes']]);
  rerender(<SimpleNewThisWeek week={{ since: '2026-12-11', smallCaps: ['A'], contracts: 1, themes: ['Chips', 'AI chain: power and cooling'] }} />);
  expect(tiles()[2]).toEqual(['2', 'New themes', '/themes']);
  expect(names()).toEqual(['1 small company newly turning up: A', "1 new US government contract to companies Lyra follows, among the week's largest", '2 themes new in the top five by price: chips, AI power and cooling']);
});

it('says a figure did not load, and never gives it as nought', () => {
  render(<SimpleNewThisWeek week={{ since: '2026-12-11', smallCaps: null, contracts: null, themes: null }} />);
  expect(tiles().map(([figure, label]) => [figure, label])).toEqual([['-', 'Small caps did not load'], ['-', 'Contracts did not load'], ['-', 'Themes did not load']]);
  // Shorter on the tile so it keeps one line at 320; a screen reader hears which contracts.
  expect(names()).toEqual(['Small caps did not load', 'Government contracts did not load', 'Themes did not load']);
});

it('offers Try again only when something did not load, or the themes are from an earlier read, said with their day', () => {
  const week = { since: '2026-12-11', smallCaps: [], contracts: 0, themes: ['Quantum'] };
  const { rerender } = render(<SimpleNewThisWeek week={week} />);
  const again = () => screen.queryByRole('button', { name: 'Try again' });
  expect(again()).toBeNull();
  rerender(<SimpleNewThisWeek week={{ ...week, contracts: null }} />);
  expect(again()).toBeTruthy();
  rerender(<SimpleNewThisWeek week={{ ...week, themesTo: '2026-12-17' }} />);
  expect(again()).toBeTruthy();
  expect(tiles()[2]).toEqual(['1', 'New themes to Thu 17 Dec', '/themes/quantum-computing']);
  expect(names()[2]).toBe('1 theme new in the top five by price, to Thu 17 Dec: quantum');
});

it('holds the same three tiles while it waits, with no figure', () => {
  const { container } = render(<SimpleNewThisWeek />);
  expect(tiles().map(([figure]) => figure)).toEqual([undefined, undefined, undefined]);
  expect(container.querySelector('[data-new-this-week]')?.getAttribute('aria-busy')).toBe('true');
});

it('keeps a short form in capitals', () => {
  expect(['AI', 'Quantum', 'AI chain: servers and networking'].map(themeInWords)).toEqual(['AI', 'quantum', 'AI servers and networking']);
});

it('names every theme Lyra has today on its tile, in words the tile can hold', () => {
  const labels = Object.values(WORLD_THEMES);
  expect(labels.length).toBeGreaterThan(10);
  for (const label of labels) {
    const drawn = newThemeLabel(label);
    expect(drawn, `${label} is left off its tile: give it a shorter name there, or choose another layout`).toMatch(/^New theme: \S/);
    for (const word of drawn.split(' ')) expect(word.length, `"${word}" is too long for the tile`).toBeLessThanOrEqual('Government'.length);
  }
  expect(newThemeLabel('Quantum')).toBe('New theme: quantum');
  expect(newThemeLabel('AI chain: power and cooling')).toBe('New theme: AI power');
  expect(newThemeLabel('Cybersecurity')).toBe('New theme: cyber');
  // Its shorter name is kept beside the themes' full names, and only a real theme has one.
  expect(Object.keys(WORLD_THEME_SHORT).filter((theme) => !WORLD_THEMES[theme])).toEqual([]);
  expect(shortThemeLabel('Cybersecurity')).toBe('Cyber');
  expect(shortThemeLabel('Quantum')).toBe('Quantum');
});

it('opens the page of the one small company turning up, and the list for none, several or a failed read', () => {
  const opens = (smallCaps: string[] | null) => {
    render(<SimpleNewThisWeek week={{ since: '2026-12-11', smallCaps, contracts: 0, themes: [] }} />);
    const page = tiles()[0]![2];
    cleanup();
    return page;
  };
  const [one, two] = getSmallCapCompanies().map((company) => company.symbol);
  expect(opens([one!])).toBe(`/small-caps/${one}`);
  expect([opens([]), opens([one!, two!]), opens(null)]).toEqual(['/small-caps', '/small-caps', '/small-caps']);
});

it('opens the page of the one new theme, for every theme Lyra ranks', () => {
  for (const label of Object.values(WORLD_THEMES)) {
    render(<SimpleNewThisWeek week={{ since: '2026-12-11', smallCaps: [], contracts: 0, themes: [label] }} />);
    const page = tiles()[2]![2]!;
    expect(getThemes().map((theme) => `/themes/${theme.slug}`), label).toContain(page);
    if (label.startsWith('AI')) expect(page).toBe('/themes/agi-infrastructure');
    cleanup();
  }
});

it('leaves a later theme with a word too long for the tile to the figure, and still says it', () => {
  expect(newThemeLabel('Semiconductors')).toBe('New theme');
  render(<SimpleNewThisWeek week={{ since: '2026-12-11', smallCaps: [], contracts: 0, themes: ['Semiconductors'] }} />);
  expect(screen.getByRole('link', { name: '1 theme new in the top five by price: semiconductors' }).getAttribute('href')).toBe('/themes');
  expect(screen.getByText('New theme')).toBeTruthy();
});

it('says the whole name of a theme the tile shortens', () => {
  render(<SimpleNewThisWeek week={{ since: '2026-12-11', smallCaps: [], contracts: 0, themes: ['Cybersecurity'] }} />);
  expect(screen.getByRole('link', { name: '1 theme new in the top five by price: cybersecurity' })).toBeTruthy();
  expect(screen.getByText('New theme: cyber')).toBeTruthy();
});

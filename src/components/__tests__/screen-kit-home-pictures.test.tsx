// @vitest-environment jsdom
/** Home's kit pictures (home-v3.html): the small line, market tiles, yours against the index, the theme map, and a row with its small line. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TickerRow } from '@/components/ScreenKit';
import { AgainstIndexChart, ChartOutline, MarketTiles, Spark, ThemeMap, TilesOutline } from '@/components/ScreenKitCharts';

afterEach(cleanup);

const classOf = (el: Element | null | undefined) => el?.getAttribute('class') ?? '';

describe('Spark', () => {
  it('is green when it ends at or above where it began and red when it ends below', () => {
    const up = render(<Spark values={[1, 0.5, 2]} />);
    expect(classOf(up.container.querySelector('path'))).toContain('stroke-positive');
    cleanup();
    const down = render(<Spark values={[2, 3, 1]} />);
    expect(classOf(down.container.querySelector('path'))).toContain('stroke-negative');
  });

  it('marks the level it started at with a dashed line, says nothing aloud, and draws nothing under two figures', () => {
    const drawn = render(<Spark values={[2, 4, 0]} />);
    const start = drawn.container.querySelector('line[data-start]');
    expect(start?.getAttribute('stroke-dasharray')).toBeTruthy();
    // 2 sits halfway between the low of 0 and the high of 4, so its line is drawn halfway down.
    expect(start?.getAttribute('y1')).toBe('50.0');
    expect(start?.getAttribute('y2')).toBe('50.0');
    expect(drawn.container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    cleanup();
    const none = render(<Spark values={[null, 4]} />);
    expect(none.container.firstChild).toBeNull();
  });
});

describe('TickerRow with a small line', () => {
  it('draws the line beside the price and the move, in a plain row and in a row that opens', () => {
    const { container } = render(
      <ul>
        <TickerRow symbol="PLTR" company="Palantir" value="US$84.10" sub="+3.2% today" subTone="up" spark={<Spark values={[0, 1, 3]} />} />
        <TickerRow symbol="WDS.AX" company="Woodside" value="A$27.45" sub="+1.8% today" subTone="up" spark={<Spark values={[0, 2, 1]} />} opened={<p>Score 82</p>} />
      </ul>,
    );
    const rows = container.querySelectorAll('li');
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.querySelector('svg path')).toBeTruthy();
      expect(row.textContent).toMatch(/\$\d+\.\d\d/);
      expect(row.textContent).toMatch(/% today/);
    }
  });

  it('leaves a row without one as it was, and draws none beside a score chip', () => {
    const { container } = render(
      <ul>
        <TickerRow symbol="NVDA" company="NVIDIA" value="$182.40" sub="+1.9% today" subTone="up" />
        <TickerRow symbol="AMD" company="AMD" score={68} word spark={<Spark values={[0, 1, 3]} />} />
      </ul>,
    );
    const rows = container.querySelectorAll('li');
    expect(rows[0]?.querySelector('svg path[class*="stroke-positive"]')).toBeNull();
    expect(rows[1]?.querySelector('svg path[class*="stroke-positive"]')).toBeNull();
  });
});

describe('MarketTiles', () => {
  const tiles = [
    { name: 'Australia', move: '+0.4%', tone: 'up' as const, values: [0, 0.2, 0.4], href: '/markets' },
    { name: 'Europe', move: '-0.1%', tone: 'down' as const, values: [0, 0.1, -0.1] },
  ];

  it('names each market over its move in green or red, with a small line that shows where it started', () => {
    render(<MarketTiles label="Markets" tiles={tiles} />);
    const items = within(screen.getByRole('list', { name: 'Markets' })).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['Australia+0.4%', 'Europe-0.1%']);
    expect(classOf(screen.getByText('+0.4%'))).toContain('text-positive');
    expect(classOf(screen.getByText('-0.1%'))).toContain('text-negative');
    for (const item of items) expect(item.querySelector('line[data-start]')).toBeTruthy();
  });

  it('says the day a figure is from only on the tile that is given one', () => {
    render(<MarketTiles label="Markets" tiles={[{ ...tiles[0]!, day: 'Fri' }, tiles[1]!]} />);
    const items = within(screen.getByRole('list', { name: 'Markets' })).getAllByRole('listitem');
    expect(items[0]?.querySelector('[data-tile-day]')?.textContent).toBe('Fri');
    expect(items[1]?.querySelector('[data-tile-day]')).toBeNull();
    // The region still leads the tile, and the day sits after it, before the move.
    expect(items[0]?.textContent).toBe('AustraliaFri+0.4%');
  });

  it('opens a market that has a page, and is plain where it has none', () => {
    render(<MarketTiles label="Markets" tiles={tiles} />);
    expect(screen.getByRole('link', { name: /Australia/ }).getAttribute('href')).toBe('/markets');
    expect(screen.queryByRole('link', { name: /Europe/ })).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a tile that opens something is heard by the words it is given, where the caller gives them', () => {
    render(<MarketTiles label="Markets" tiles={[{ ...tiles[0]!, said: 'Australia, +0.4%. Open Updates' }, { ...tiles[1]!, said: 'never heard: nothing to press' }]} />);
    expect(screen.getByRole('link', { name: 'Australia, +0.4%. Open Updates' }).getAttribute('href')).toBe('/markets');
    expect(document.querySelectorAll('[aria-label]')).toHaveLength(2);
  });

  it('names what the figure is under the region, and draws no line where there is no series', () => {
    render(<MarketTiles label="Markets" tiles={[{ name: 'Asia', sub: 'Nikkei 225', move: '+0.8%', tone: 'up' }]} />);
    const tile = within(screen.getByRole('list', { name: 'Markets' })).getByRole('listitem');
    expect(tile.textContent).toBe('AsiaNikkei 225+0.8%');
    expect(tile.querySelector('svg')).toBeNull();
  });

  it('is a button that says whether its region is open, where the caller opens the rest in place', () => {
    const onOpen = vi.fn();
    const { rerender } = render(<MarketTiles label="Markets" tiles={[{ name: 'Asia', sub: 'Nikkei 225', move: '+0.8%', tone: 'up', onOpen, open: false }]} />);
    const button = screen.getByRole('button', { name: /Asia/ });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalledTimes(1);
    rerender(<MarketTiles label="Markets" tiles={[{ name: 'Asia', sub: 'Nikkei 225', move: '+0.8%', tone: 'up', onOpen, open: true }]} />);
    expect(screen.getByRole('button', { name: /Asia/ }).getAttribute('aria-expanded')).toBe('true');
  });
});

describe('the loading outlines', () => {
  it('leave a chart-shaped block and one block a tile, and say nothing aloud', () => {
    const { container } = render(
      <div aria-busy="true">
        <ChartOutline />
        <TilesOutline count={4} />
        <p role="status">Loading your portfolio</p>
      </div>,
    );
    expect(container.querySelectorAll('[data-skeleton]')).toHaveLength(5);
    for (const outline of container.querySelectorAll('[data-skeleton]')) expect(outline.closest('[aria-hidden="true"]')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Loading your portfolio');
  });
});

describe('AgainstIndexChart', () => {
  it('draws your line solid, the index dashed, and a wash for ahead and one for behind', () => {
    const { container } = render(<AgainstIndexChart label="Yours up 4.2% against the S&P 500 up 2.1%" own={[0, -1, 2, 4.2]} index={[0, 0.5, 1.5, 2.1]} days={['24 Nov', '23 Dec']} />);
    expect(screen.getByRole('img', { name: 'Yours up 4.2% against the S&P 500 up 2.1%' })).toBeTruthy();
    expect(container.querySelector('[data-line="own"]')?.getAttribute('stroke-dasharray')).toBeNull();
    expect(container.querySelector('[data-line="index"]')?.getAttribute('stroke-dasharray')).toBeTruthy();
    const ahead = container.querySelector('[data-wash="ahead"]');
    const behind = container.querySelector('[data-wash="behind"]');
    expect(classOf(ahead)).toContain('fill-positive');
    expect(classOf(behind)).toContain('fill-negative');
    expect(ahead?.getAttribute('clip-path')).not.toBe(behind?.getAttribute('clip-path'));
    expect(screen.getByText('24 Nov')).toBeTruthy();
  });

  it('breaks the wash at a day with no figure, as the lines break there', () => {
    const whole = render(<AgainstIndexChart label="Yours" own={[0, 1, 2, 3, 4]} index={[0, 0.5, 1, 1.5, 2]} />);
    expect(whole.container.querySelector('[data-wash="ahead"]')?.getAttribute('d')?.match(/M/g)).toHaveLength(1);
    cleanup();
    // The third day has no figure of yours: two washes, one each side, and none across it.
    const gap = render(<AgainstIndexChart label="Yours" own={[0, 1, null, 3, 4]} index={[0, 0.5, 1, 1.5, 2]} />);
    const wash = gap.container.querySelector('[data-wash="ahead"]')?.getAttribute('d') ?? '';
    expect(wash.match(/M/g)).toHaveLength(2);
    expect(wash.match(/Z/g)).toHaveLength(2);
    // No point of the wash sits on the missing day (half way across).
    expect(wash).not.toMatch(/[ML]50\.0 /);
    expect(wash).toMatch(/[ML]25\.0 /);
    expect(wash).toMatch(/[ML]75\.0 /);
    cleanup();
    // A day with figures either side of two gaps is one day alone: it has no width to wash.
    const lone = render(<AgainstIndexChart label="Yours" own={[0, null, 2, null, 4]} index={[0, 0.5, 1, 1.5, 2]} />);
    expect(lone.container.querySelector('[data-wash]')).toBeNull();
  });

  it('is your line alone with no index, and nothing at all until you have two figures', () => {
    const alone = render(<AgainstIndexChart label="Yours" own={[0, 1, 2]} />);
    expect(alone.container.querySelector('[data-line="own"]')).toBeTruthy();
    expect(alone.container.querySelector('[data-line="index"]')).toBeNull();
    expect(alone.container.querySelector('[data-wash]')).toBeNull();
    cleanup();
    const none = render(<AgainstIndexChart label="Yours" own={[null, 1]} index={[0, 1, 2]} />);
    expect(none.container.firstChild).toBeNull();
  });
});

describe('ThemeMap', () => {
  const blocks = [
    { name: 'Energy', weight: 5, move: 0.6, text: '+0.6%' },
    { name: 'AI', weight: 10, move: 3.1, text: '+3.1%', href: '/themes/ai' },
    { name: 'Quantum', weight: 5, move: -2.4, text: '-2.4%' },
    { name: 'Commodities', weight: 0, move: -0.3, text: '-0.3%' },
  ];
  const area = (el: Element | null) => parseFloat((el as HTMLElement).style.width) * parseFloat((el as HTMLElement).style.height);

  it('gives each theme an area by its weight, the heaviest first, and leaves out one with no weight', () => {
    const { container } = render(<ThemeMap label="Themes this week" blocks={blocks} />);
    const items = within(screen.getByRole('list', { name: 'Themes this week' })).getAllByRole('listitem');
    expect(items.map((item) => item.getAttribute('data-theme-block'))).toEqual(['AI', 'Energy', 'Quantum']);
    const ai = area(container.querySelector('[data-theme-block="AI"]'));
    expect(ai / area(container.querySelector('[data-theme-block="Energy"]'))).toBeCloseTo(2, 5);
    expect(ai / area(container.querySelector('[data-theme-block="Quantum"]'))).toBeCloseTo(2, 5);
  });

  /** A tall map's blocks in px on a phone, where the map is the screen less 66px of edges, with each block's weight. */
  const drawn = (weights: number[], screenWidth: number) => {
    const { container } = render(<ThemeMap tall label="Themes" blocks={weights.map((weight, place) => ({ name: `T${place}`, weight, move: 1, text: '+1.0%' }))} />);
    const found = [...container.querySelectorAll<HTMLElement>('[data-theme-block]')].map((el) => ({
      weight: weights[Number(el.dataset.themeBlock!.slice(1))]!,
      width: (parseFloat(el.style.width) / 100) * (screenWidth - 66),
      height: (parseFloat(el.style.height) / 100) * 288,
    }));
    cleanup();
    return found;
  };

  it.each([320, 375, 430])('at %ipx keeps every block wide enough for its name and high enough to press, and a bigger one always holds more', (screenWidth) => {
    // The same made-up counts every run: 3 to 77 names in two to six themes.
    let seed = 7;
    const count = () => {
      seed = (seed * 16807) % 2147483647;
      return 3 + (seed % 75);
    };
    const faults: string[] = [];
    for (let themes = 2; themes <= 6; themes += 1) {
      for (let round = 0; round < 60; round += 1) {
        const weights = Array.from({ length: themes }, count);
        const map = drawn(weights, screenWidth);
        if (map.length !== themes) faults.push(`${weights}: ${map.length} blocks`);
        if (map.some((one) => one.width < 79.9)) faults.push(`${weights}: too narrow`);
        if (map.some((one) => one.height < 45.9)) faults.push(`${weights}: too low`);
        if (map.some((one) => map.some((other) => one.weight > other.weight && one.width * one.height <= other.width * other.height))) faults.push(`${weights}: a lighter theme is as big`);
      }
    }
    expect(faults).toEqual([]);
  });

  it('leaves a map that already reads right as it was: near its true shares', () => {
    // Home's five on 25 Dec 2026.
    const weights = [75, 68, 28, 15, 10];
    const map = drawn(weights, 320);
    const whole = 254 * 288;
    for (const one of map) expect(Math.abs((one.width * one.height) / whole / (one.weight / 196) - 1)).toBeLessThan(0.1);
  });

  it('prints each name with its move, solid from 1% and pale under it, green up and red down', () => {
    render(<ThemeMap label="Themes" blocks={blocks} />);
    expect(classOf(screen.getByText('AI').parentElement)).toMatch(/bg-positive(\s|$)/);
    expect(classOf(screen.getByText('Energy').parentElement)).toContain('bg-positive-tint');
    expect(classOf(screen.getByText('Quantum').parentElement)).toMatch(/bg-negative(\s|$)/);
    expect(screen.getByText('+3.1%')).toBeTruthy();
    expect(screen.getByText('-2.4%')).toBeTruthy();
  });

  it('opens a theme that has a page, saying its name and move, and draws nothing with no themes', () => {
    render(<ThemeMap label="Themes" blocks={blocks} />);
    expect(screen.getByRole('link', { name: 'AI +3.1%' }).getAttribute('href')).toBe('/themes/ai');
    cleanup();
    const none = render(<ThemeMap label="Themes" blocks={[]} />);
    expect(none.container.firstChild).toBeNull();
  });
});

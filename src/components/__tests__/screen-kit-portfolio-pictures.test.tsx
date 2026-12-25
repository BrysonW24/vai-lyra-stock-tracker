// @vitest-environment jsdom
/** Portfolio's kit pictures (portfolio-v3.html): marks on your line, their legend, a tile a holding, dates along a line, and a dot a check. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgainstIndexChart, CheckDots, DatesLine, HoldingTiles, NumberDot, PinKeys, Spark, ThemeMap, type ChartPin } from '@/components/ScreenKitCharts';

afterEach(cleanup);

const classOf = (el: Element | null | undefined) => el?.getAttribute('class') ?? '';
const own = [0, 2, 1, 4, 6];
const pins: ChartPin[] = [
  { at: 0, kind: 'buy', title: 'Bought · 3 Nov 2024', detail: '20 NVDA at US$141.20' },
  { at: 2, kind: 'dividend', title: 'Dividend · 19 Feb 2025' },
  { at: 4, kind: 'sell', title: 'Sold · 4 Mar 2026', detail: '10 CSL.AX at A$262.40' },
];

describe('marks on your line', () => {
  it('puts each mark on its own day and at the height of your line that day', () => {
    const { container } = render(<AgainstIndexChart label="You" own={own} pins={pins} />);
    const drawn = [...container.querySelectorAll<HTMLElement>('[data-pin]')];
    expect(drawn.map((pin) => pin.getAttribute('data-pin'))).toEqual(['buy', 'dividend', 'sell']);
    expect(drawn.map((pin) => pin.style.left)).toEqual(['0%', '50%', '100%']);
    // The scale runs from 6 at the top to 0 at the foot, so 0 sits at the foot, 1 a sixth up and 6 at the top.
    expect(drawn.map((pin) => pin.style.top)).toEqual(['100%', '83.3%', '0%']);
  });

  it('tells the kinds apart by shape, all in ink', () => {
    const every: ChartPin[] = (['buy', 'sell', 'dividend', 'results', 'insider'] as const).map((kind, at) => ({ at, kind, title: kind }));
    const { container } = render(<AgainstIndexChart label="You" own={own} pins={every} />);
    const shapes = [...container.querySelectorAll('[data-pin] svg')].map((shape) => shape.innerHTML);
    expect(new Set(shapes).size).toBe(5);
    for (const shape of container.querySelectorAll('[data-pin] svg > *')) expect(classOf(shape)).toMatch(/fill-ink|stroke-ink/);
  });

  it('leaves out a mark on a day with no figure', () => {
    const { container } = render(<AgainstIndexChart label="You" own={[null, 1, 3]} pins={[{ at: 0, kind: 'buy', title: 'Bought' }, { at: 7, kind: 'sell', title: 'Sold' }, { at: 2, kind: 'results', title: 'Results' }]} />);
    expect([...container.querySelectorAll('[data-pin]')].map((pin) => pin.getAttribute('data-pin'))).toEqual(['results']);
  });

  it('is a button named by its words that asks to open, and to close when it is the open one', () => {
    const onPin = vi.fn();
    const { rerender } = render(<AgainstIndexChart label="You" own={own} pins={pins} onPin={onPin} />);
    const buy = screen.getByRole('button', { name: 'Bought · 3 Nov 2024, 20 NVDA at US$141.20' });
    expect(buy.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(buy);
    expect(onPin).toHaveBeenLastCalledWith(0);
    rerender(<AgainstIndexChart label="You" own={own} pins={pins} onPin={onPin} openPin={0} />);
    expect(screen.getByRole('button', { name: /Bought/ }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /Bought/ }));
    expect(onPin).toHaveBeenLastCalledWith(null);
    fireEvent.click(screen.getByRole('button', { name: 'Dividend · 19 Feb 2025' }));
    expect(onPin).toHaveBeenLastCalledWith(1);
  });

  it('shows the open mark\'s words above it and no other mark\'s', () => {
    const { container, rerender } = render(<AgainstIndexChart label="You" own={own} pins={pins} onPin={() => undefined} />);
    expect(container.querySelector('[data-pin-label]')).toBeNull();
    rerender(<AgainstIndexChart label="You" own={own} pins={pins} onPin={() => undefined} openPin={2} />);
    const labels = container.querySelectorAll('[data-pin-label]');
    expect(labels).toHaveLength(1);
    expect(labels[0]!.textContent).toBe('Sold · 4 Mar 2026' + '10 CSL.AX at A$262.40');
    // The words sit in the plot beside their mark, not inside it, so the plot's width can hold them.
    expect(labels[0]!.previousElementSibling?.getAttribute('data-pin')).toBe('sell');
  });

  it('keeps the open words over their mark and inside the plot, so a long line wraps inside the card', () => {
    const long: ChartPin[] = [
      { at: 0, kind: 'buy', title: 'Bought · 3 Nov 2024', detail: 'A long line of words that would run off a narrow card if it could not wrap' },
      { at: 1, kind: 'results', title: 'Results day · 12 Feb 2026' },
      { at: 4, kind: 'sell', title: 'Sold · 4 Mar 2026' },
    ];
    // The room left in the plot is shared either side of the words in the mark's own proportion along it.
    const room = (place: number) => {
      const { container } = render(<AgainstIndexChart label="You" own={own} pins={long} onPin={() => undefined} openPin={place} />);
      const label = container.querySelector<HTMLElement>('[data-pin-label]')!;
      const shares = ['before', 'after'].map((side) => Number(label.querySelector<HTMLElement>(`[data-pin-room="${side}"]`)!.style.flexGrow));
      const nowrap = /whitespace-nowrap/.test(label.innerHTML);
      cleanup();
      return { shares, nowrap };
    };
    // At the left edge they start at the plot's edge, a quarter along they sit a quarter in, at the right edge they end at it.
    expect(room(0).shares).toEqual([0, 100]);
    expect(room(1).shares).toEqual([25, 75]);
    expect(room(2).shares).toEqual([100, 0]);
    // Nothing forces them onto one line.
    expect(room(0).nowrap).toBe(false);
  });

  it('opens the words under a mark near the top of the plot, so they never cover what is above the chart', () => {
    // The last mark sits at the top of the scale and the first at its foot.
    const { container, rerender } = render(<AgainstIndexChart label="You" own={own} pins={pins} onPin={() => undefined} openPin={2} />);
    expect(container.querySelector('[data-pin-label]')?.getAttribute('data-pin-label')).toBe('under');
    rerender(<AgainstIndexChart label="You" own={own} pins={pins} onPin={() => undefined} openPin={0} />);
    expect(container.querySelector('[data-pin-label]')?.getAttribute('data-pin-label')).toBe('over');
    // The side with more room: a mark a sixth of the way up the scale is in the lower half, so its words open over it.
    rerender(<AgainstIndexChart label="You" own={own} pins={pins} onPin={() => undefined} openPin={1} />);
    expect(container.querySelector('[data-pin-label]')?.getAttribute('data-pin-label')).toBe('over');
  });

  it('draws silent shapes, not buttons, when nothing can open them', () => {
    render(<AgainstIndexChart label="You, with three marks" own={own} pins={pins} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('img', { name: 'You, with three marks' })).toBeTruthy();
  });
});

describe('numbered marks', () => {
  const numbered: ChartPin[] = [
    { at: 1, number: 1, title: 'Results · 21 May 2025' },
    { at: 3, number: 2, title: 'Contract · 2 Sep 2025', detail: 'US$48m' },
  ];

  it('draws the number on the line, and names the button by its number and its words', () => {
    const onPin = vi.fn();
    const { container } = render(<AgainstIndexChart label="You" own={own} pins={numbered} onPin={onPin} />);
    expect([...container.querySelectorAll('[data-pin="number"]')].map((pin) => pin.textContent)).toEqual(['1', '2']);
    fireEvent.click(screen.getByRole('button', { name: '2. Contract · 2 Sep 2025, US$48m' }));
    expect(onPin).toHaveBeenLastCalledWith(1);
  });

  it('is the same dot a row can lead with, and says nothing aloud itself', () => {
    const { container } = render(<p><NumberDot number={2} />Contract</p>);
    const dot = container.querySelector('[data-number-dot="2"]');
    expect(dot?.textContent).toBe('2');
    expect(dot?.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('PinKeys', () => {
  it('names only the kinds this chart shows, in one fixed order', () => {
    render(<PinKeys label="Marks on the line" kinds={['sell', 'buy', 'buy', 'insider']} />);
    const list = screen.getByRole('list', { name: 'Marks on the line' });
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Bought', 'Sold', 'Insider buying']);
    for (const item of within(list).getAllByRole('listitem')) expect(item.querySelector('svg')).toBeTruthy();
  });

  it('draws nothing with no kinds', () => {
    const { container } = render(<PinKeys label="Marks" kinds={[]} />);
    expect(container.firstChild).toBeNull();
  });
});

describe('Spark in a holding\'s colour', () => {
  it('takes the colour of its name, whichever way it ends', () => {
    const { container } = render(<Spark values={[3, 2, 1]} slot={1} />);
    const line = container.querySelector('path');
    expect(classOf(line)).toContain('stroke-series-2');
    expect(classOf(line)).not.toContain('stroke-negative');
    expect(container.querySelector('line[data-start]')).toBeTruthy();
  });
});

describe('HoldingTiles', () => {
  const tiles = [
    { symbol: 'CBA.AX', company: 'Commonwealth Bank', since: '+22.0%', sinceTone: 'up' as const, price: 'A$158.20', day: '+0.8% today', dayTone: 'up' as const, values: [0, 2, 5], slot: 0, href: '/tickers/CBA.AX' },
    { symbol: 'BHP.AX', since: '-4.1%', sinceTone: 'down' as const, price: 'A$41.10', day: '-0.9% today', dayTone: 'down' as const, values: [0, -2, -4], slot: 3 },
    { symbol: 'NEW', since: 'Bought today', sinceTone: 'flat' as const, price: 'US$12.00', slot: 'other' as const },
  ];

  it('gives each holding its return, its price and today\'s move, with its line in its own colour', () => {
    render(<HoldingTiles label="Your holdings" tiles={tiles} />);
    const items = within(screen.getByRole('list', { name: 'Your holdings' })).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]!.textContent).toContain('CBA.AX');
    expect(classOf(within(items[0]!).getByText('+22.0%'))).toContain('text-positive');
    expect(within(items[0]!).getByText('A$158.20')).toBeTruthy();
    expect(classOf(within(items[0]!).getByText('+0.8% today'))).toContain('text-positive');
    expect(classOf(items[0]!.querySelector('path[data-line="named"]'))).toContain('stroke-series-1');
    expect(classOf(within(items[1]!).getByText('-4.1%'))).toContain('text-negative');
    expect(classOf(items[1]!.querySelector('path[data-line="named"]'))).toContain('stroke-series-4');
  });

  it('opens a holding that has a page, and draws no line where there is no series', () => {
    render(<HoldingTiles label="Your holdings" tiles={tiles} />);
    expect(screen.getByRole('link', { name: /CBA\.AX/ }).getAttribute('href')).toBe('/tickers/CBA.AX');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    const last = within(screen.getByRole('list')).getAllByRole('listitem')[2]!;
    expect(last.querySelector('path[data-line]')).toBeNull();
    expect(last.textContent).toContain('Bought today');
  });

  it('names the first and last day of a line under it, and no days where no line is drawn', () => {
    const days = { from: '2026-02-09', to: '2026-12-23' };
    render(<HoldingTiles label="Your holdings" tiles={[{ ...tiles[0]!, days }, { ...tiles[1]!, values: [0, null], days }, { ...tiles[2]!, days }, tiles[1]!]} />);
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(within(items[0]!).getByText('9 Feb 2026')).toBeTruthy();
    expect(within(items[0]!).getByText('23 Dec')).toBeTruthy();
    expect(items.map((item) => item.querySelectorAll('[data-line-days]').length)).toEqual([1, 0, 0, 0]);
  });

  it('draws nothing with no holdings', () => {
    const { container } = render(<HoldingTiles label="Your holdings" tiles={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('draws a tile for each of two holdings of one symbol, with no complaint from React', () => {
    const complaint = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <HoldingTiles
        label="Your holdings"
        tiles={[
          { symbol: 'CBA.AX', since: '+22.0%', sinceTone: 'up', price: 'A$158.20', slot: 0 },
          { symbol: 'CBA.AX', since: '+4.1%', sinceTone: 'up', price: 'A$158.20', slot: 0 },
        ]}
      />,
    );
    const tiles = within(screen.getByRole('list', { name: 'Your holdings' })).getAllByRole('listitem');
    expect(tiles.map((tile) => tile.textContent)).toEqual([expect.stringContaining('+22.0%'), expect.stringContaining('+4.1%')]);
    expect(complaint).not.toHaveBeenCalled();
    complaint.mockRestore();
  });
});

describe('DatesLine', () => {
  it('puts each date on its true place along the line in its holding\'s colour, with the months under it', () => {
    const { container } = render(
      <DatesLine
        label="Three dividends from January to April"
        dots={[{ name: 'CBA.AX', at: 0.27, slot: 0 }, { name: 'BHP.AX', at: 0.46, slot: 3 }, { name: 'CSL.AX', at: 0.71, slot: 2 }]}
        ticks={[{ text: 'Jan', at: 0 }, { text: 'Feb', at: 1 / 3 }, { text: 'Apr', at: 1 }]}
      />,
    );
    expect(screen.getByRole('img', { name: 'Three dividends from January to April' })).toBeTruthy();
    const dots = [...container.querySelectorAll<HTMLElement>('[data-date-dot]')];
    expect(dots.map((dot) => dot.style.left)).toEqual(['27%', '46%', '71%']);
    expect(dots.map((dot) => classOf(dot).match(/bg-series-\d/)?.[0])).toEqual(['bg-series-1', 'bg-series-4', 'bg-series-3']);
    expect(screen.getByText('Jan').style.left).toBe('0%');
    expect(screen.getByText('Feb').style.left).toBe('33.3%');
    expect(screen.getByText('Apr').style.left).toBe('100%');
  });

  it('leaves out a date that falls outside the line, and draws nothing with none inside it', () => {
    const { container, rerender } = render(<DatesLine label="Dates" dots={[{ name: 'A', at: -0.1, slot: 0 }, { name: 'B', at: 0.5, slot: 1 }, { name: 'C', at: 1.2, slot: 2 }]} ticks={[]} />);
    expect([...container.querySelectorAll('[data-date-dot]')].map((dot) => dot.getAttribute('data-date-dot'))).toEqual(['B']);
    rerender(<DatesLine label="Dates" dots={[{ name: 'A', at: Number.NaN, slot: 0 }]} ticks={[{ text: 'Jan', at: 0 }]} />);
    expect(container.firstChild).toBeNull();
  });

  it('steps a second date on the same day up, so the two do not sit on one spot', () => {
    const { container } = render(
      <DatesLine
        label="Three dividends"
        ticks={[{ text: 'Jan', at: 0 }]}
        dots={[{ name: 'CBA.AX', at: 0.5, slot: 0 }, { name: 'BHP.AX', at: 0.5, slot: 1 }, { name: 'WES.AX', at: 0.51, slot: 2 }, { name: 'CSL.AX', at: 0.9, slot: 3 }]}
      />,
    );
    const dots = [...container.querySelectorAll<HTMLElement>('[data-date-dot]')];
    expect(dots.map((dot) => dot.getAttribute('data-level'))).toEqual(['0', '1', '2', '0']);
    // Every dot is on its own day across, and no two that share a spot share a height.
    expect(dots.map((dot) => Number.parseFloat(dot.style.left))).toEqual([50, 50, 51, 90]);
    expect(new Set(dots.slice(0, 3).map((dot) => dot.style.top)).size).toBe(3);
    expect(dots[0]!.style.top).toBe(dots[3]!.style.top);
  });

  it('keeps every date on the line when none are close together', () => {
    const { container } = render(<DatesLine label="Two dividends" ticks={[]} dots={[{ name: 'CBA.AX', at: 0.2, slot: 0 }, { name: 'BHP.AX', at: 0.6, slot: 1 }]} />);
    expect([...container.querySelectorAll('[data-date-dot]')].map((dot) => dot.getAttribute('data-level'))).toEqual(['0', '0']);
  });
});

describe('CheckDots', () => {
  it('fills a dot for each check passed, leaves the rest hollow, and says the count', () => {
    const { container } = render(<CheckDots passed={5} total={6} />);
    expect(screen.getByRole('img', { name: '5 of 6 checks pass' })).toBeTruthy();
    const dots = [...container.querySelectorAll('[data-check]')];
    expect(dots.map((dot) => dot.getAttribute('data-check'))).toEqual(['pass', 'pass', 'pass', 'pass', 'pass', 'not']);
    // A check that did not pass differs by shape, never by red.
    expect(classOf(dots[5])).not.toMatch(/negative|red/);
  });

  it('is silent when the row already says the count, and never fills more dots than there are checks', () => {
    const { container, rerender } = render(<CheckDots passed={2} total={3} quiet />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelectorAll('[data-check="pass"]')).toHaveLength(2);
    rerender(<CheckDots passed={9} total={4} />);
    expect(screen.getByRole('img', { name: '4 of 4 checks pass' })).toBeTruthy();
    rerender(<CheckDots passed={-2} total={3} />);
    expect(screen.getByRole('img', { name: '0 of 3 checks pass' })).toBeTruthy();
    rerender(<CheckDots passed={1} total={0} />);
    expect(container.firstChild).toBeNull();
  });

  it('draws nothing, and says nothing, for a count that is not a number', () => {
    for (const [passed, total] of [[Number.NaN, 6], [5, Number.NaN], [Number.NaN, Number.NaN], [5, Number.POSITIVE_INFINITY]] as const) {
      const { container } = render(<CheckDots passed={passed} total={total} />);
      expect(container.textContent).toBe('');
      expect(container.querySelector('[data-check]')).toBeNull();
      expect(container.innerHTML).not.toContain('NaN');
      cleanup();
    }
  });
});

describe('the money map', () => {
  it('is the theme map with a block a holding, sized by the money held', () => {
    render(<ThemeMap label="Your money by holding" blocks={[{ name: 'BHP.AX', weight: 9000, move: -0.9, text: '-0.9%' }, { name: 'CBA.AX', weight: 32000, move: 0.8, text: '+0.8%' }]} />);
    const blocks = within(screen.getByRole('list', { name: 'Your money by holding' })).getAllByRole('listitem');
    expect(blocks.map((block) => block.textContent)).toEqual(['CBA.AX+0.8%', 'BHP.AX-0.9%']);
    const size = (block: HTMLElement) => parseFloat(block.style.width) * parseFloat(block.style.height);
    expect(size(blocks[0]!)).toBeGreaterThan(size(blocks[1]!) * 3);
  });
});

// @vitest-environment jsdom
/** The numbered dots of ticker-v3.html: a row that starts with its dot, the legend's dot, and the dots' press areas on the line. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeadlineRow } from '@/components/ScreenKit';
import { AgainstIndexChart, ChartKeys, type ChartPin } from '@/components/ScreenKitCharts';

afterEach(cleanup);

describe('a row that starts with its dot', () => {
  const row = (number?: number | null) => render(<ul><HeadlineRow title="US Army, robots" meta="Contract · 11 Sep" href="https://example.com/a" external number={number} /></ul>);

  it('shows the number and says it with the row', () => {
    const { container } = row(2);
    expect(container.querySelector('[data-number-dot]')!.textContent).toBe('2');
    expect(screen.getByRole('link').getAttribute('aria-label')).toBeNull();
    expect(screen.getByRole('link', { name: /^Dot 2 on the chart\. ?US Army, robots/ })).toBeTruthy();
  });

  it('keeps the dot\'s width empty for a row with none', () => {
    const { container } = row(null);
    expect(container.querySelector('[data-number-dot]')).toBeNull();
    expect(container.querySelector('[data-no-dot]')!.className).toContain('w-[20px]');
    expect(container.textContent).not.toContain('Dot');
  });

  it('draws as before when a screen passes nothing', () => {
    const { container } = row();
    expect(container.querySelector('[data-number-dot], [data-no-dot], .sr-only')).toBeNull();
    expect(screen.getByRole('link').firstElementChild!.textContent).toBe('US Army, robotsContract · 11 Sep');
  });
});

describe('the legend\'s numbered dot', () => {
  it('draws the number and what it stands for, after the lines', () => {
    const { container } = render(<ChartKeys label="Lines" keys={[{ name: 'NWR', slot: 'own' }, { name: 'S&P 500', slot: 'index' }, { name: 'Its row under What is new', slot: 'number', number: 1 }]} />);
    const rows = [...container.querySelectorAll('li')];
    expect(rows.map((row) => row.textContent)).toEqual(['NWR', 'S&P 500', '1Its row under What is new']);
    expect(rows[2]!.querySelector('[data-number-dot="1"]')).toBeTruthy();
  });

  it('draws no number for a chart that has none', () => {
    const { container } = render(<ChartKeys label="Lines" keys={[{ name: 'NWR', slot: 'own' }, { name: 'S&P 500', slot: 'index' }]} />);
    expect(container.querySelector('[data-number-dot]')).toBeNull();
    expect(container.querySelectorAll('li')).toHaveLength(2);
  });
});

describe('numbered dots that sit close together', () => {
  // A year of 101 days: a place in the list is a percent along the line. The line climbs, so each day has its own height.
  const own = Array.from({ length: 101 }, (_, day) => day);
  // Newest first, as a caller's list may come.
  const pins: ChartPin[] = [
    { at: 90, number: 3, title: 'An officer bought shares', detail: '10 Dec · US$1.0m' },
    { at: 82, number: 2, title: 'US Army contract', detail: '11 Sep · US$48m so far' },
    { at: 40, number: 1, title: 'A director bought shares', detail: '2 May' },
  ];
  const draw = (onPin = vi.fn(), openPin: number | null = null) => ({ onPin, ...render(<AgainstIndexChart label="NWR" own={own} pins={pins} onPin={onPin} openPin={openPin} />) });
  /** The plot as it is on a 375px phone, so a press has a place. */
  const onAPhone = (container: HTMLElement) => {
    const plot = container.querySelector('svg')!.parentElement!;
    plot.getBoundingClientRect = () => ({ left: 0, top: 0, width: 263, height: 112, right: 263, bottom: 112, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  };

  it('reaches every dot by keyboard in date order, each saying its number, its event and its day', () => {
    draw();
    expect(screen.getAllByRole('button').map((dot) => dot.getAttribute('aria-label'))).toEqual([
      '1. A director bought shares, 2 May',
      '2. US Army contract, 11 Sep · US$48m so far',
      '3. An officer bought shares, 10 Dec · US$1.0m',
    ]);
  });

  it('draws every dot, and each press area is 44px tall and stops halfway to the next', () => {
    const { container } = draw();
    expect(container.querySelectorAll('[data-pin="number"] [data-number-dot]')).toHaveLength(3);
    const [first, second, third] = screen.getAllByRole('button');
    for (const area of [first, second, third]) expect(area!.className).toContain('h-[44px]');
    const end = (area: HTMLElement, name: string) => area.style.getPropertyValue(name);
    // 82 and 90 meet at 86, and 40 and 82 at 61. Nothing is past the first or the last.
    expect([end(first!, '--at'), end(first!, '--from'), end(first!, '--to')]).toEqual(['40.00%', '-100%', '61.00%']);
    expect([end(second!, '--at'), end(second!, '--from'), end(second!, '--to')]).toEqual(['82.00%', '61.00%', '86.00%']);
    expect([end(third!, '--at'), end(third!, '--from'), end(third!, '--to')]).toEqual(['90.00%', '86.00%', '200%']);
  });

  it('opens the dot whose centre is nearest the press, whichever area took it', () => {
    const { container, onPin } = draw();
    onAPhone(container);
    const third = screen.getByRole('button', { name: /^3\./ });
    // 82% of 263 is 216, and 90% is 237.
    fireEvent.click(third, { detail: 1, clientX: 218, clientY: 20 });
    expect(onPin).toHaveBeenLastCalledWith(1);
    fireEvent.click(third, { detail: 1, clientX: 236, clientY: 12 });
    expect(onPin).toHaveBeenLastCalledWith(0);
  });

  it('opens its own dot from the keyboard, and closes the one that is open', () => {
    const { container, onPin } = draw(vi.fn(), 1);
    onAPhone(container);
    fireEvent.click(screen.getByRole('button', { name: /^3\./ }), { detail: 0 });
    expect(onPin).toHaveBeenLastCalledWith(0);
    fireEvent.click(screen.getByRole('button', { name: /^2\./ }), { detail: 0 });
    expect(onPin).toHaveBeenLastCalledWith(null);
  });

  it('leaves a chart with no numbered marks as it was', () => {
    const plain = render(<AgainstIndexChart label="NWR" own={own} />);
    expect(plain.container.querySelector('[data-pin], [data-pin-press], button')).toBeNull();
    cleanup();
    // Marks told by shape keep their own 44px button, in the caller's order.
    render(<AgainstIndexChart label="You" own={own} onPin={() => undefined} pins={[{ at: 60, kind: 'sell', title: 'Sold' }, { at: 10, kind: 'buy', title: 'Bought' }]} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual(['Sold', 'Bought']);
    for (const button of buttons) expect(button.className).toContain('h-[44px] w-[44px]');
  });
});

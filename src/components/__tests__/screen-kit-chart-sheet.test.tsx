// @vitest-environment jsdom
/** The kit's parts for the charts and the pane. How they measure is the browser's to say: tests/e2e/chart-sheet.e2e.ts. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CompareTable, ListCard, PlainRow, TickerRow } from '@/components/ScreenKit';
import { Trail } from '@/components/ScreenKitForms';
import { PixelChart } from '@/components/ScreenKitPixels';
import { PriceChart } from '@/components/ScreenKitPrice';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('a picked row', () => {
  it.each([
    ['a button row', <TickerRow key="r" symbol="EXA" value="$1.00" onOpen={() => undefined} picked />, 'button'],
    ['a link row', <TickerRow key="r" symbol="EXA" value="$1.00" href="/tickers/EXA" picked />, 'link'],
    ['a row with a bell', <TickerRow key="r" symbol="EXA" value="$1.00" onOpen={() => undefined} bell={<span />} picked />, 'button'],
    ['a row with a second line', <TickerRow key="r" symbol="EXA" onOpen={() => undefined} facts={[{ text: '$1.00' }]} picked />, 'button'],
    ['a plain row that runs something', <PlainRow key="r" name="Example theme" onClick={() => undefined} picked />, 'button'],
    ['a plain row that opens a page', <PlainRow key="r" name="Example theme" href="/themes" picked />, 'link'],
  ] as const)('%s is tinted, and says it is current on what the reader presses', (_, row, role) => {
    render(<ListCard label="Example list">{row}</ListCard>);
    const item = screen.getByRole('listitem');
    expect(item.hasAttribute('data-picked')).toBe(true);
    expect(item.className).toContain('bg-blue-tint');
    expect(within(item).getByRole(role).getAttribute('aria-current')).toBe('true');
  });

  it('leaves every other row as it was', () => {
    render(<ListCard label="Example list"><TickerRow symbol="EXB" value="$1.00" onOpen={() => undefined} /><PlainRow name="Example theme" onClick={() => undefined} /></ListCard>);
    for (const item of screen.getAllByRole('listitem')) {
      expect(item.hasAttribute('data-picked')).toBe(false);
      expect(item.className).not.toContain('bg-blue-tint');
      expect(within(item).getByRole('button').hasAttribute('aria-current')).toBe(false);
    }
  });
});

describe('CompareTable tight', () => {
  const rows = [{ measure: 'Example one', values: [{ text: '+3.0%' }, { text: '+6.1%' }] }];
  it('drops the least column width only when asked', () => {
    const { rerender } = render(<CompareTable caption="Example spans" names={['1D', '1W']} rows={rows} />);
    expect(screen.getByRole('columnheader', { name: '1D' }).className).toContain('min-w-[72px]');
    rerender(<CompareTable tight caption="Example spans" names={['1D', '1W']} rows={rows} />);
    expect(screen.getByRole('columnheader', { name: '1D' }).className).not.toContain('min-w-[72px]');
  });

  it('fills a cell that rose or fell and prints its figure in ink, and leaves the rest without a fill', () => {
    const moves = [{ measure: 'Example one', values: [{ text: '+3.0%', tone: 'up' as const }, { text: '-2.1%', tone: 'down' as const }, { text: '0.0%' }] }];
    const { rerender } = render(<CompareTable tinted caption="Example spans" names={['1D', '1W', '1M']} rows={moves} />);
    const look = (figure: string) => screen.getByRole('cell', { name: figure }).className.split(' ');
    expect(look('+3.0%')).toEqual(expect.arrayContaining(['bg-positive-tint', 'text-ink']));
    expect(look('-2.1%')).toEqual(expect.arrayContaining(['bg-negative-tint', 'text-ink']));
    expect(look('0.0%').filter((name) => name.startsWith('bg-'))).toEqual([]);
    rerender(<CompareTable caption="Example spans" names={['1D', '1W', '1M']} rows={moves} />);
    expect(look('+3.0%').filter((name) => name.startsWith('bg-') || name.startsWith('shadow'))).toEqual([]);
  });
});

describe('Trail', () => {
  it('goes back to each earlier name, and marks the last as where the reader is', () => {
    const back = vi.fn();
    const close = vi.fn();
    render(<Trail steps={[{ name: 'Radar', onOpen: back }, { name: 'EXA', onOpen: back }, { name: 'EXB', onOpen: back }]} onClose={close} />);
    const trail = screen.getByRole('navigation', { name: 'How you got here' });
    expect(within(trail).getAllByRole('listitem').flatMap((step) => within(step).queryAllByRole('button')).map((button) => button.textContent)).toEqual(['Radar', 'EXA']);
    expect(within(trail).getByText('EXB').getAttribute('aria-current')).toBe('true');
    fireEvent.click(within(trail).getByRole('button', { name: 'Radar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(back).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('starts with an arrow one step back from three names, and has none at two', () => {
    const [radar, first] = [vi.fn(), vi.fn()];
    const steps = [{ name: 'Radar', onOpen: radar }, { name: 'EXA', onOpen: first }, { name: 'EXB' }];
    const { rerender } = render(<Trail steps={steps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Back to EXA' }));
    expect(first).toHaveBeenCalledTimes(1);
    expect(radar).not.toHaveBeenCalled();
    rerender(<Trail steps={steps.slice(0, 2)} />);
    expect(screen.queryByRole('button', { name: /^Back to/ })).toBeNull();
  });
});

describe('PriceChart', () => {
  const chart = { marks: [26, 24, 22, 20], markWords: (mark: number) => `$${mark}`, label: 'Example price' };
  it('draws each level at its own price, and none that is off the scale', () => {
    const { container } = render(<PriceChart {...chart} points={[21, 23, 24]} levels={[25, 23, 40]} />);
    expect([...container.querySelectorAll('[data-level]')].map((line) => [line.getAttribute('data-level'), line.getAttribute('y1')])).toEqual([['25', '16.67'], ['23', '50.00']]);
    expect(screen.getByText('$20')).toBeTruthy();
  });

  it.each([['up', [21, 24], 'stroke-positive'], ['down', [24, 21], 'stroke-negative']])('is coloured by how the line ended: %s', (_, points, colour) => {
    const { container } = render(<PriceChart {...chart} points={points} />);
    expect(container.querySelector('[data-line]')!.getAttribute('class')).toContain(colour);
  });

  it('prints a level by its name in the margin, and the price it would sit on makes way', () => {
    const { container } = render(<PriceChart {...chart} points={[21, 23, 24]} levels={[{ price: 24.1, name: '+5%' }, { price: 40, name: 'Off' }]} />);
    expect([...container.querySelectorAll('[data-level-name]')].map((name) => name.textContent)).toEqual(['+5%']);
    expect(screen.queryByText('$24')).toBeNull();
    for (const kept of ['$26', '$22', '$20']) expect(screen.getByText(kept)).toBeTruthy();
  });

  it('keeps two close names apart, in order and on the chart', () => {
    const { container } = render(<PriceChart {...chart} points={[21, 24]} levels={[{ price: 20, name: 'Stop' }, { price: 20.1, name: 'Added' }]} />);
    const names = [...container.querySelectorAll<HTMLElement>('[data-level-name]')];
    expect(names.map((name) => name.textContent)).toEqual(['Added', 'Stop']);
    const [added, stop] = names.map((name) => parseFloat(name.style.top)) as [number, number];
    // A line of words is 16px of the chart's 200.
    expect(stop - added).toBeGreaterThanOrEqual(8);
    expect(stop).toBeLessThanOrEqual(100);
  });

  it('shades only where an alert fires, and drops the wash under the line there', () => {
    const area = (container: HTMLElement) => [...container.querySelectorAll('[data-alert-area]')].map((node) => [node.getAttribute('data-alert-area'), node.getAttribute('y'), node.getAttribute('height')]);
    const { container, rerender } = render(<PriceChart {...chart} points={[21, 24]} alerts={[{ side: 'above', price: 24.5 }, { side: 'below', price: 21.5 }]} />);
    expect(area(container)).toEqual([['above', '0.00', '25.00'], ['below', '75.00', '25.00']]);
    expect(container.querySelector('[data-wash]')).toBeNull();
    // An alert past the prices drawn has nowhere to be shaded.
    rerender(<PriceChart {...chart} points={[21, 24]} alerts={[{ side: 'above', price: 30 }, { side: 'below', price: 10 }]} />);
    expect(area(container)).toEqual([]);
    expect(container.querySelector('[data-wash]')).toBeTruthy();
  });

  it('draws nothing from one price', () => {
    const { container } = render(<PriceChart {...chart} points={[21, Number.NaN]} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('PixelChart', () => {
  it('keeps its height before it has a width, then draws at the width it has', () => {
    const draw = vi.fn((width: number) => <text x={width}>Example</text>);
    const { container, unmount } = render(<PixelChart height={64} label="Example strip">{draw}</PixelChart>);
    expect((container.firstElementChild as HTMLElement).style.height).toBe('64px');
    expect(draw).not.toHaveBeenCalled();
    unmount();
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 256.6 } as DOMRect);
    render(<PixelChart height={64} label="Example strip">{draw}</PixelChart>);
    expect(draw).toHaveBeenLastCalledWith(256);
    expect(screen.getByRole('img', { name: 'Example strip' }).getAttribute('viewBox')).toBe('0 0 256 64');
  });
});

// @vitest-environment jsdom
/** The kit's pictures for visual standard v3: named lines against an index, their legend, up and down bars, a split bar. */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ChartKeys, LinesChart, MoveBars, SplitBar, seriesSlots } from '@/components/ScreenKitCharts';

afterEach(cleanup);

const classOf = (el: Element | null | undefined) => el?.getAttribute('class') ?? '';

describe('seriesSlots', () => {
  it('gives the first six names a colour each in order and calls the rest Other', () => {
    const slots = seriesSlots(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    expect(['A', 'B', 'C', 'D', 'E', 'F'].map((name) => slots.get(name))).toEqual([0, 1, 2, 3, 4, 5]);
    expect([slots.get('G'), slots.get('H')]).toEqual(['other', 'other']);
  });

  it('never hands out more than the eight colours the kit has, and counts a repeated name once', () => {
    const names = ['A', 'B', 'A', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
    const slots = seriesSlots(names, 20);
    expect(slots.size).toBe(10);
    expect(slots.get('C')).toBe(2);
    expect(slots.get('H')).toBe(7);
    expect([slots.get('I'), slots.get('J')]).toEqual(['other', 'other']);
  });
});

describe('LinesChart', () => {
  const lines = [
    { name: 'NVDA', slot: 0, points: [0, 10, 25, 38] },
    { name: 'CSL.AX', slot: 2, points: [0, -3, -6, -9] },
  ];

  it('draws one line a name in its own colour, the index dashed, and says the label aloud', () => {
    const { container } = render(<LinesChart label="Two holdings against the S&P 500" lines={lines} index={[0, 4, 8, 11]} days={['Jul', 'Dec']} />);
    expect(screen.getByRole('img', { name: 'Two holdings against the S&P 500' })).toBeTruthy();
    expect(classOf(container.querySelector('[data-line="NVDA"]'))).toContain('stroke-series-1');
    expect(classOf(container.querySelector('[data-line="CSL.AX"]'))).toContain('stroke-series-3');
    const index = container.querySelector('[data-line="index"]');
    expect(index?.getAttribute('stroke-dasharray')).toBeTruthy();
    expect(classOf(index)).not.toMatch(/stroke-series/);
    expect(screen.getByText('Jul')).toBeTruthy();
    expect(screen.getByText('Dec')).toBeTruthy();
  });

  it('draws a shorter line up against the right edge, as one that started later', () => {
    // Bought two days in: three figures against the index's five. It must end on the last day, not the third.
    const { container } = render(<LinesChart label="Chart" lines={[{ name: 'NEW', slot: 0, points: [0, 5, 10] }]} index={[0, 1, 2, 3, 4]} />);
    const line = container.querySelector('[data-line="NEW"]')?.getAttribute('d') ?? '';
    expect(line.startsWith('M50.0 ')).toBe(true);
    expect(line).toContain('L100.0 ');
    expect(line).not.toContain('M0.0 ');
    // A shorter index ends on the last day too.
    cleanup();
    const short = render(<LinesChart label="Chart" lines={[{ name: 'OLD', slot: 0, points: [0, 1, 2, 3, 4] }]} index={[0, 2, 4]} />);
    expect(short.container.querySelector('[data-line="index"]')?.getAttribute('d')?.startsWith('M50.0 ')).toBe(true);
  });

  it('puts every line on one scale of round figures that includes nought', () => {
    render(<LinesChart label="Chart" lines={lines} index={[0, 4, 8, 11]} />);
    for (const figure of ['+40%', '+20%', '0%', '-20%']) expect(screen.getByText(figure)).toBeTruthy();
    expect(screen.queryByText('+60%')).toBeNull();
  });

  it('lets a line a little past the last gridline stretch the plot, and draws the next gridline when it is well past', () => {
    render(<LinesChart label="Chart" lines={[{ name: 'A', slot: 0, points: [0, 41] }, { name: 'B', slot: 1, points: [0, -9] }]} />);
    expect(screen.getByText('+40%')).toBeTruthy();
    expect(screen.queryByText('+60%')).toBeNull();
    cleanup();
    render(<LinesChart label="Chart" lines={[{ name: 'A', slot: 0, points: [0, 47] }, { name: 'B', slot: 1, points: [0, -9] }]} />);
    expect(screen.getByText('+60%')).toBeTruthy();
  });

  it('starts a line at its first figure, so a share bought part-way starts part-way along', () => {
    const { container } = render(<LinesChart label="Chart" lines={[{ name: 'LATE', slot: 1, points: [null, null, 0, 5, 10] }, { name: 'FULL', slot: 0, points: [0, 1, 2, 3, 4] }]} />);
    expect(container.querySelector('[data-line="LATE"]')?.getAttribute('d')).toMatch(/^M50\.0 /);
    expect(container.querySelector('[data-line="FULL"]')?.getAttribute('d')).toMatch(/^M0\.0 /);
  });

  it('draws a name past the colours in the grey of Other, not a made-up colour', () => {
    const { container } = render(<LinesChart label="Chart" lines={[{ name: 'Other', slot: 'other', points: [0, 2, 4] }]} />);
    expect(classOf(container.querySelector('[data-line="Other"]'))).toContain('stroke-ink-3');
  });

  it('draws nothing until one line has two figures, and leaves out a line with fewer', () => {
    const empty = render(<LinesChart label="Chart" lines={[{ name: 'NEW', slot: 0, points: [null, 4] }]} index={[0, 1, 2]} />);
    expect(empty.container.firstChild).toBeNull();
    cleanup();
    const { container } = render(<LinesChart label="Chart" lines={[{ name: 'NEW', slot: 0, points: [null, 4] }, { name: 'OLD', slot: 1, points: [0, 4] }]} />);
    expect(container.querySelector('[data-line="NEW"]')).toBeNull();
    expect(container.querySelector('[data-line="OLD"]')).toBeTruthy();
  });

  it('prints its figures in the format the caller gives', () => {
    render(<LinesChart label="Chart" lines={[{ name: 'A', slot: 0, points: [0, 150] }]} format={(value) => `$${value}`} />);
    expect(screen.getByText('$150')).toBeTruthy();
    expect(screen.getByText('$50')).toBeTruthy();
    expect(screen.getByText('$0')).toBeTruthy();
  });
});

describe('ChartKeys', () => {
  it('names each line beside its colour, with its figure, and draws the index as a dashed line', () => {
    render(<ChartKeys label="Holdings in the chart" keys={[{ name: 'NVDA', value: '+38%', slot: 0 }, { name: 'S&P 500', value: '+11%', slot: 'index' }]} />);
    const items = within(screen.getByRole('list', { name: 'Holdings in the chart' })).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['NVDA+38%', 'S&P 500+11%']);
    expect(classOf(items[0]?.firstElementChild)).toContain('bg-series-1');
    expect(classOf(items[1]?.firstElementChild)).toContain('border-dashed');
    expect(classOf(screen.getByText('NVDA'))).toContain('text-ink');
  });

  it('draws nothing with no names', () => {
    const { container } = render(<ChartKeys label="None" keys={[]} />);
    expect(container.firstChild).toBeNull();
  });
});

describe('MoveBars', () => {
  const rows = [
    { name: 'NVDA', value: 300, text: '+A$300', slot: 1 },
    { name: 'CBA.AX', value: 150, text: '+A$150', slot: 0 },
    { name: 'BHP.AX', value: -100, text: '-A$100', slot: 3 },
  ];

  it('keeps the full words of a name too long for its 84px', () => {
    render(<MoveBars label="Moves" rows={[{ name: 'Northwind Robotics Holdings', value: 2, text: '+2%' }]} />);
    expect(screen.getByText('Northwind Robotics Holdings').getAttribute('title')).toBe('Northwind Robotics Holdings');
  });

  it('runs a rise right in green and a fall left in red, with the figure at the end in the same colour', () => {
    render(<MoveBars label="What moved your portfolio today" rows={rows} />);
    const items = within(screen.getByRole('list', { name: 'What moved your portfolio today' })).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['NVDA+A$300', 'CBA.AX+A$150', 'BHP.AX-A$100']);
    expect(classOf(items[0]?.querySelector('[data-bar]'))).toContain('bg-positive');
    expect(items[0]?.querySelector('[data-bar]')?.getAttribute('data-bar')).toBe('up');
    expect(items[2]?.querySelector('[data-bar]')?.getAttribute('data-bar')).toBe('down');
    expect(classOf(items[2]?.querySelector('[data-bar]'))).toContain('bg-negative');
    expect(classOf(screen.getByText('+A$300'))).toContain('text-positive');
    expect(classOf(screen.getByText('-A$100'))).toContain('text-negative');
  });

  it('keeps every bar on one scale, so a bar half the size is half as long', () => {
    render(<MoveBars label="Moves" rows={rows} />);
    const width = (name: string) => parseFloat((screen.getByText(name).closest('li')?.querySelector('[data-bar]') as HTMLElement).style.width);
    expect(width('NVDA')).toBeCloseTo(75, 5);
    expect(width('CBA.AX')).toBeCloseTo(37.5, 5);
    expect(width('BHP.AX')).toBeCloseTo(25, 5);
  });

  it('puts the name\'s own colour before it when it has one, and none when it has not', () => {
    render(<MoveBars label="Moves" rows={[{ name: 'NVDA', value: 1, text: '+1.0%', slot: 1 }, { name: 'SMCI', value: 6.4, text: '+6.4%' }]} />);
    expect(classOf(screen.getByText('NVDA').previousElementSibling)).toContain('bg-series-2');
    expect(screen.getByText('SMCI').previousElementSibling).toBeNull();
  });

  it('draws no bar for a move of nought, and nothing at all with no rows', () => {
    render(<MoveBars label="Moves" rows={[{ name: 'FLAT', value: 0, text: '0.0%' }, { name: 'UP', value: 2, text: '+2.0%' }]} />);
    expect(screen.getByText('FLAT').closest('li')?.querySelector('[data-bar]')).toBeNull();
    expect(classOf(screen.getByText('0.0%'))).toContain('text-ink');
    cleanup();
    const { container } = render(<MoveBars label="Moves" rows={[{ name: 'BAD', value: Number.NaN, text: '' }]} />);
    expect(container.firstChild).toBeNull();
  });
});

describe('SplitBar', () => {
  it('gives each named part its own colour and a width by its share, and says the label aloud', () => {
    const { container } = render(<SplitBar label="NVDA 60%, CSL.AX 40%" parts={[{ name: 'NVDA', share: 60, tone: 0 }, { name: 'CSL.AX', share: 40, tone: 2 }]} />);
    expect(screen.getByRole('img', { name: 'NVDA 60%, CSL.AX 40%' })).toBeTruthy();
    const nvda = container.querySelector('[data-part="NVDA"]') as HTMLElement;
    const csl = container.querySelector('[data-part="CSL.AX"]') as HTMLElement;
    expect(classOf(nvda)).toContain('bg-series-1');
    expect(classOf(csl)).toContain('bg-series-3');
    expect(Number(nvda.style.flexGrow) / Number(csl.style.flexGrow)).toBeCloseTo(1.5, 5);
  });

  it('draws a check that did not pass as a hollow part, never a red one', () => {
    const { container } = render(<SplitBar label="Passes 1 of 2 checks" parts={[{ name: 'Debt', share: 1, tone: 'positive' }, { name: 'Cash', share: 1, tone: 'off' }]} />);
    expect(classOf(container.querySelector('[data-part="Debt"]'))).toContain('bg-positive');
    const off = classOf(container.querySelector('[data-part="Cash"]'));
    expect(off).toContain('border-line-strong');
    expect(off).not.toMatch(/bg-|negative/);
  });

  it('leaves out a part with no share, and draws nothing with none left', () => {
    const { container } = render(<SplitBar label="One" parts={[{ name: 'A', share: 1, tone: 0 }, { name: 'B', share: 0, tone: 1 }]} />);
    expect(container.querySelectorAll('[data-part]')).toHaveLength(1);
    cleanup();
    const none = render(<SplitBar label="None" parts={[{ name: 'B', share: 0, tone: 1 }]} />);
    expect(none.container.firstChild).toBeNull();
  });

  it('is the 8px bar with no size given, and only its box changes with one', () => {
    const parts = [{ name: 'A', share: 3, tone: 0 }, { name: 'B', share: 1, tone: 1 }];
    const box = (size?: 'tall' | 'upright') => {
      cleanup();
      const { container } = render(<SplitBar label="A 75%, B 25%" parts={parts} size={size} />);
      expect(screen.getByRole('img', { name: 'A 75%, B 25%' })).toBe(container.firstChild);
      expect([...container.querySelectorAll<HTMLElement>('[data-part]')].map((part) => [part.dataset.part, part.style.flexGrow])).toEqual([['A', '3'], ['B', '1']]);
      return { box: classOf(container.firstChild as Element), part: classOf(container.querySelector('[data-part="A"]')) };
    };
    const plain = box();
    expect(plain.box).toBe('flex h-[8px] gap-[2px] overflow-hidden rounded-full');
    expect(plain.part).toBe('block min-w-[2px] basis-0 bg-series-1');
    expect(box('tall')).toEqual({ box: 'flex h-[32px] gap-[2px] overflow-hidden rounded-control', part: plain.part });
    const upright = box('upright');
    expect(upright.box).toContain('h-full w-[72px]');
    expect(upright.box).toContain('flex-col');
    expect(upright.part).toBe('block min-h-[2px] basis-0 bg-series-1');
  });
});

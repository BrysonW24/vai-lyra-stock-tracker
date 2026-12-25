// @vitest-environment jsdom
/** The kit's upright columns (goal-teach-b-v3.html): which way each stands, its colour, its words, and what is not known. */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ColumnKeys, ColumnsChart, columnScale, type Column } from '@/components/ScreenKitColumns';

afterEach(cleanup);

const px = (node: Element | null, side: 'top' | 'height') => parseFloat((node as HTMLElement).style[side]);
const bars = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>('[data-tone]')];
const says = (box: HTMLElement, mark: string) => [...box.querySelectorAll(`[${mark}]`)].map((node) => node.textContent);

describe('columnScale', () => {
  it('keeps the lines round for thousands, as it does for percents', () => {
    expect(columnScale(0, 15_400).marks).toEqual([15_000, 10_000, 5_000, 0]);
    expect(columnScale(0, 15_400).top).toBe(15_400);
    expect(columnScale(-36.6, 32.4).marks).toEqual([40, 20, 0, -20, -40]);
  });
});

describe('ColumnsChart', () => {
  it('stands a gain on nought and hangs a fall from it, to one scale', () => {
    const { container } = render(<ColumnsChart label="Two years" columns={[{ name: '2007', value: 20, tone: 'positive' }, { name: '2008', value: -40, tone: 'negative' }]} />);
    const [up, down] = bars(container) as [HTMLElement, HTMLElement];
    expect(px(up, 'top') + px(up, 'height')).toBeCloseTo(px(down, 'top'), 5);
    expect(px(down, 'height')).toBeCloseTo(px(up, 'height') * 2, 5);
    expect([up.dataset.tone, down.dataset.tone]).toEqual(['positive', 'negative']);
  });

  it('is one picture to a screen reader', () => {
    render(<ColumnsChart label="Year 1 adds 8, year 2 adds 9" columns={[{ name: 'Year 1', value: 8 }, { name: 'Year 2', value: 9 }]} />);
    expect(screen.getByRole('img', { name: 'Year 1 adds 8, year 2 adds 9' })).toBeTruthy();
  });

  it('leaves a gap for a figure it does not know, and draws nothing when it knows none', () => {
    const { container, rerender } = render(<ColumnsChart label="Gap" columns={[{ name: 'A', value: 5 }, { name: 'B', value: null, text: '?' }, { name: 'C', value: 0, text: '0%' }]} />);
    expect(says(container, 'data-column-text')).toEqual(['0%']);
    expect(bars(container)).toHaveLength(1);
    expect(says(container, 'data-foot-word')).toEqual(['A', 'B', 'C']);
    rerender(<ColumnsChart label="None" columns={[{ name: 'A', value: null }]} />);
    expect(container.innerHTML).toBe('');
  });

  it('keeps nought at the foot when every figure is nought', () => {
    const { container } = render(<ColumnsChart label="Noughts" columns={[{ name: 'A', value: 0 }, { name: 'B', value: 0 }]} />);
    expect(px(container.querySelector('[data-gridline]'), 'top')).toBe(176);
  });

  it('stands what is gone on what is still there, on lines the caller names', () => {
    const names: Record<number, string> = { 100: 'All', 50: 'Half', 0: 'None' };
    const { container } = render(<ColumnsChart label="One of four halves" marks={[100, 50, 0]} format={(value) => names[value]!} columns={[{ name: 'In 1', value: 50, over: { value: 50, tone: 'negative' }, text: '-50%' }, { name: 'In 10', value: 95, over: { value: 5, tone: 'negative' }, text: '-5%' }]} />);
    expect(says(container, 'data-scale')).toEqual(['All', 'Half', 'None']);
    const [left, gone] = bars(container) as [HTMLElement, HTMLElement];
    expect(px(gone, 'top') + px(gone, 'height')).toBeCloseTo(px(left, 'top'), 5);
    expect(px(gone, 'top')).toBeCloseTo(0, 5);
    // The figure over a full column has room of its own.
    expect(parseFloat(screen.getByRole('img').style.paddingTop)).toBe(18);
  });

  const held: Column[] = [{ name: 'AAA', value: 38, text: '38%' }, { name: 'BBB', value: 27, text: '27%' }, { name: 'CCC', value: 20 }, { name: 'DDD', value: 15 }];

  it('colours only what is over the level, and names the level where no column comes through', () => {
    const { container } = render(<ColumnsChart label="Four holdings, two past the limit" level={{ value: 20, name: 'Your limit' }} columns={held} />);
    expect(bars(container).map((bar) => bar.dataset.tone)).toEqual(['past', 'past', 'plain', 'plain']);
    const name = container.querySelector<HTMLElement>('[data-column-tip]')!;
    expect(name.textContent).toBe('Your limit');
    expect(name.style.left).toBe('75%');
    expect(container.querySelector('[data-column-level-name]')).toBeNull();
  });

  it('names the level under the chart when the columns leave it no room', () => {
    const { container } = render(<ColumnsChart label="All past the limit" level={{ value: 10, name: 'Your limit' }} columns={held} />);
    expect(container.querySelector('[data-column-tip]')).toBeNull();
    expect(container.querySelector('[data-column-level-name]')?.textContent).toBe('Your limit');
  });

  it('puts dark words over the tallest column near them, and under a column that hangs', () => {
    const { container, rerender } = render(<ColumnsChart label="Spread" foot="ends" columns={[{ name: 'a', value: 9 }, { name: 'b', value: 4, tip: 'Average 10.0%' }, { name: 'c', value: 2 }]} />);
    const tip = () => px(container.querySelector('[data-column-tip]'), 'top');
    const [tall] = bars(container) as [HTMLElement];
    expect(tip() + 24).toBeLessThan(px(tall, 'top'));
    rerender(<ColumnsChart label="Years" foot="ends" columns={[{ name: '2007', value: 5 }, { name: '2008', value: -37, tip: '2008, -37%' }, { name: '2009', value: 26 }]} />);
    const fall = bars(container)[1]!;
    expect(tip()).toBeGreaterThan(px(fall, 'top') + px(fall, 'height'));
    // The words along the foot move down to stay clear of it.
    expect(px(container.querySelector('[data-foot-word]'), 'top')).toBeGreaterThanOrEqual(tip() + 24);
  });

  it('prints only the first and last names, or words between columns, along the foot', () => {
    const years = Array.from({ length: 20 }, (_, at) => ({ name: String(2006 + at), value: at + 1 }));
    const { container, rerender } = render(<ColumnsChart label="Twenty years" foot="ends" columns={years} />);
    expect(says(container, 'data-foot-word')).toEqual(['2006', '2025']);
    rerender(<ColumnsChart label="Twenty years" unit="Years" foot={[{ says: '-50%', edge: 0 }, { says: '0%', edge: 5 }, { says: '+60%', edge: 20 }]} columns={years} />);
    expect(says(container, 'data-foot-word')).toEqual(['-50%', '0%', '+60%']);
    expect(container.querySelectorAll<HTMLElement>('[data-foot-word]')[1]!.style.left).toBe('25%');
    expect(screen.getByText('Years')).toBeTruthy();
  });
});

describe('ColumnKeys', () => {
  it('says what each colour means, with its count', () => {
    render(<ColumnKeys label="What the colours mean" keys={[{ tone: 'negative', figure: '26', says: 'years fell' }, { tone: 'positive', figure: '72', says: 'years rose' }]} />);
    expect(within(screen.getByRole('list', { name: 'What the colours mean' })).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['26 years fell', '72 years rose']);
  });
});

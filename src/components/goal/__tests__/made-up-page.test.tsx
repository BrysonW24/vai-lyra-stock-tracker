/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoalPlan } from '@/lib/goal';
import { madeUpFor } from '@/lib/goal-made-up';
import type { PriceHistory } from '@/lib/goal-range';
import { goalRoad } from '@/lib/goal-road';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/goal' }));
const { MadeUpPage } = await import('../MadeUpPage');
const { RoadPage } = await import('../RoadPage');

const history = { firstMonth: '1926-07', moves: Array.from({ length: 1204 }, (_, i) => 1.008 + 0.05 * Math.sin(i * 1.7)) };
const prices: PriceHistory = { firstMonth: '1926-06', levels: Array.from({ length: 1205 }, (_, i) => 17 * 1.0025 ** i), readOn: '2026-12-24' };
const plan = (over: Partial<GoalPlan> = {}): GoalPlan => ({ kind: 'amount', targetValue: 160_000, targetDate: '2038-12-01', startAmount: 30_000, startDate: '2026-12-01', monthlyAddition: 400, currency: 'AUD', ...over });
function range({ over = {}, yearlyFeePct = 0, levels = prices as PriceHistory | null }: { over?: Partial<GoalPlan>; yearlyFeePct?: number; levels?: PriceHistory | null } = {}) {
  const made = madeUpFor({ plan: plan(over), amountNow: 30_000, today: '2026-12-26', yearlyFeePct }, history, levels);
  if (made.status === 'unreadable') throw new Error('no range');
  return made;
}
const text = () => document.body.textContent ?? '';
beforeEach(() => replace.mockReset());
afterEach(cleanup);

describe('the Made-up view', () => {
  it('gives a range first, says what it is not, and names who made its figures', () => {
    render(<MadeUpPage range={range()} names={4} />);
    expect(document.querySelector('[data-range]')!.textContent).toMatch(/^A\$[\d,]+ and A\$[\d,]+$/);
    for (const words of ['8 in 10 ended between', '2,000 made-up markets: real years in new orders', 'Adding A$400 a month.', "In today's money.", 'Not a promise.', 'US shares since 1926', 'Your own 4 names', 'Tax and the dollar', 'Prices read 24 Dec 2026', "Lyra's sums, 26 Dec 2026 · US shares to Oct 2026"]) expect(text()).toContain(words);
    expect(text()).toMatch(/\d+ in 100 years were this close/);
    for (const name of [/French/, /Labor Statistics/]) expect(screen.getByRole('link', { name }).getAttribute('target')).toBe('_blank');
  });
  it('puts the bad run first, and draws it the same size as the good one', () => {
    render(<MadeUpPage range={range()} names={4} />);
    expect(text().indexOf('1 in 10 ended lower')).toBeLessThan(text().indexOf('1 in 10 ended higher'));
    const runs = [...document.querySelectorAll('[data-run]')];
    expect(runs.map((run) => run.getAttribute('data-run'))).toEqual(['Bad run', 'Good run']);
    // One scale: the goal is drawn at one height in both.
    const [bad, good] = runs.map((run) => run.querySelector('line[stroke-dasharray]')!.getAttribute('y1'));
    expect(bad).toBe(good);
    for (const run of runs) expect(within(run as HTMLElement).getByText('Worst fall')).toBeTruthy();
  });
  it('counts every market once, short of the goal or at it', () => {
    render(<MadeUpPage range={range()} names={4} />);
    const counts = [...text().matchAll(/([\d,]+) of 2,000/g)].map(([, each]) => Number(each!.replace(/,/g, '')));
    expect(counts).toHaveLength(2);
    expect(counts[0]! + counts[1]!).toBe(2000);
  });
  it('never says chance, likely, probable, forecast or on track', () => {
    render(<MadeUpPage range={range({ yearlyFeePct: 1 })} names={1} />);
    expect(text()).not.toMatch(/\b(?:chance|likely|probab|forecast|expect|on track)/i);
  });
  it("words one name, no names, plain dollars and nothing added", () => {
    render(<MadeUpPage range={range({ levels: null, over: { monthlyAddition: 0 } })} names={1} />);
    for (const words of ['Your own 1 name', 'Not adjusted for rising prices.', 'Adding nothing more.']) expect(text()).toContain(words);
    expect(text()).not.toMatch(/Prices rose|Prices read|today's money/);
    cleanup();
    render(<MadeUpPage range={range()} names={0} />);
    expect(text()).toContain('A few names of your own');
  });
  it('with no range to draw, says why with one way on, and keeps the way back to the past', () => {
    render(<MadeUpPage range={range({ over: { targetDate: null } })} names={4} />);
    expect(text()).toContain('Add a date to see a range.');
    expect(screen.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([['Add a date', '/goal/set']]);
    fireEvent.click(screen.getByRole('radio', { name: 'The past' }));
    expect(replace).toHaveBeenLastCalledWith('/goal', { scroll: false });
  });
});

describe('the yearly fee', () => {
  const openFee = (name: string) => {
    fireEvent.click(screen.getByRole('button', { name }));
    return screen.getByLabelText('Yearly fee, if any') as HTMLInputElement;
  };
  it('starts empty, and shows the range with the fee typed', () => {
    render(<MadeUpPage range={range()} names={4} />);
    expect(text()).toContain('Unless you add yours');
    expect(text()).not.toContain('The past takes no fee off.');
    const box = openFee('Add your fee');
    expect(box.value).toBe('');
    fireEvent.change(box, { target: { value: '0.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show this range' }));
    expect(replace).toHaveBeenCalledWith('/goal?view=made-up&fee=0.5', { scroll: false });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('says what is wrong with a figure that is not a fee, and goes nowhere', () => {
    render(<MadeUpPage range={range()} names={4} />);
    fireEvent.change(openFee('Add your fee'), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show this range' }));
    expect(text()).toContain('Type a figure from 0 to 10, such as 0.5');
    expect(replace).not.toHaveBeenCalled();
  });
  it('once taken off is said beside the range, is not among what is left out, and can be taken away', () => {
    render(<MadeUpPage range={range({ yearlyFeePct: 1 })} names={4} />);
    expect(text()).toContain('Your 1% yearly fee is taken off.');
    expect(text()).toContain('Yours, off growth each year');
    expect(text()).toContain('The past takes no fee off.');
    expect(text()).not.toContain('Unless you add yours');
    expect(openFee('Change your fee').value).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Take no fee' }));
    expect(replace).toHaveBeenCalledWith('/goal?view=made-up', { scroll: false });
  });
});

describe('the switch', () => {
  const road = (targetDate: string, firstYears = false) => goalRoad({ plan: plan({ targetDate }), amountNow: 30_000, today: '2026-12-26', firstYears }, history, prices);
  it('goes from the past to made-up and back, and both say why the counts differ', () => {
    render(<RoadPage road={road('2038-12-01')} names={4} />);
    expect(screen.getByRole('radio', { name: 'The past' }).getAttribute('aria-checked')).toBe('true');
    for (const words of ['Why the past gives another count', '8 separate', 'Both rest on the same 100 years.']) expect(text()).toContain(words);
    fireEvent.click(screen.getByRole('radio', { name: 'Made-up' }));
    expect(replace).toHaveBeenLastCalledWith('/goal?view=made-up', { scroll: false });
    cleanup();
    render(<MadeUpPage range={range()} names={4} />);
    for (const words of ['Why the past gives another count', '8 separate', 'Both rest on the same 100 years.']) expect(text()).toContain(words);
    fireEvent.click(screen.getByRole('radio', { name: 'The past' }));
    expect(replace).toHaveBeenLastCalledWith('/goal', { scroll: false });
  });
  it('is not offered where made-up markets cannot be drawn', () => {
    render(<><RoadPage road={road('2070-12-31')} names={4} /><RoadPage road={road('2070-12-31', true)} names={4} /></>);
    expect(screen.queryByRole('radio')).toBeNull();
  });
});

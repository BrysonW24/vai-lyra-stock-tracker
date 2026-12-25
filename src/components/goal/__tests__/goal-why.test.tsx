/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DepositMonth } from '@/lib/goal-deposits';
import type { SavedGoal } from '@/lib/goal-input';
import { firstLookOf, goalWhy, pathNow, type SharesSince } from '@/lib/goal-why';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/goal/why' }));
const { GoalWhyFirstDay, GoalWhyView } = await import('@/components/goal/GoalWhy');
const { PathBar } = await import('@/components/goal/PathBar');

const TODAY = '2026-12-24';
const goal: SavedGoal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-23', monthlyAddition: 500, additionDay: 23, currency: 'AUD' };
const month = (at: string): DepositMonth => ({ month: `2026-${at}-01`, agreedAmount: 500, currency: 'AUD', dueOn: `2026-${at}-23`, askedOn: `2026-${at}-24`, answer: 'added', reason: null, answeredOn: `2026-${at}-24` });
const toNovember = ['07', '08', '09', '10', '11'].map(month);
const shares: SharesSince = { moved: 2_600, pct: 3.3, shares: [{ symbol: 'NVDA', change: 4_300, soldOn: null }, { symbol: 'BHP.AX', change: -1_700, soldOn: null }] };
const indexes = [{ name: 'ASX 200', pct: 4.1 }, { name: 'S&P 500', pct: 6.2 }];
const rows = { NVDA: { price: 'US$182.40', move: '+1.8% today', tone: 'up' as const }, 'BHP.AX': { price: 'A$39.85', move: '-0.9% today', tone: 'down' as const } };
const draw = (over: Partial<Parameters<typeof goalWhy>[0]> & { total?: number } = {}) => {
  const { total = 87_100, ...rest } = over;
  return render(<GoalWhyView why={goalWhy({ goal, path: pathNow(goal, TODAY, total)!, months: toNovember, shares, indexes, today: TODAY, ...rest })} rows={rows} />);
};
const text = () => document.body.textContent ?? '';
const fill = (label: RegExp) => screen.getByRole('img', { name: label }).querySelector<HTMLElement>('[data-range-fill]');
const mark = (label: RegExp) => screen.getByRole('img', { name: label }).querySelector<HTMLElement>('[data-range-mark]');
afterEach(cleanup);

describe('why you are behind or ahead', () => {
  it('sets what was added and what the shares did against the path, on one scale', () => {
    draw();
    expect(text()).toContain('Behind the path');
    expect(text()).toContain('A$87,100 now');
    expect(text()).toContain('A$2,500 of A$3,000');
    expect(text()).toMatch(/A\$2,600 of A\$[\d,]+/);
    expect(parseFloat(fill(/^You added/)!.style.width)).toBeLessThan(parseFloat(mark(/^You added/)!.style.left));
    // The two add up to the gap here, so nothing else is claimed.
    expect(text()).not.toContain('Everything else');
  });

  it('colours neither bar nor gap for being behind: green and red are for what each share did', () => {
    draw();
    const gap = document.querySelector('[data-why="gap"]')!;
    expect(gap.innerHTML).not.toMatch(/bg-(negative|positive|accent)|text-(negative|positive)/);
    expect(fill(/^NVDA \+/)!.className).toContain('bg-positive');
    expect(fill(/^BHP\.AX -/)!.className).toContain('bg-negative');
    expect(fill(/^NVDA \+/)!.style.width).toBe('100%');
  });

  it('offers the way to answer a month that is not answered', () => {
    draw();
    expect(text()).toContain('December is not answered');
    expect(text()).toContain('Did you add your A$500?');
    expect(screen.getByRole('link', { name: /December is not answered/ }).getAttribute('href')).toBe('/goal');
    cleanup();
    draw({ months: [...toNovember, { ...month('12'), answer: null, answeredOn: null }] });
    expect(screen.getByRole('link', { name: /December is not answered/ }).getAttribute('href')).toBe('/goal#months');
    cleanup();
    draw({ months: [...toNovember, month('12')] });
    expect(text()).not.toContain('not answered');
  });

  it('says which months are not counted, and never that one was missed', () => {
    const [first, second] = [month('07'), { ...month('08'), answer: null, answeredOn: null }];
    draw({ months: [first, second] });
    // August kept with no answer and December asked about now. September to November were never asked about.
    const several = screen.getByText('2 months are not answered').closest('li')!;
    expect(several.textContent).toContain('Not counted until you answer');
    expect(within(several).getByRole('link').getAttribute('href')).toBe('/goal');
    const never = screen.getByText('Lyra did not ask about 3 months').closest('li')!;
    expect(never.textContent).toContain('Not counted in what you added');
    expect(within(never).queryByRole('link')).toBeNull();
    expect(text()).not.toMatch(/missed|nothing added/i);
    cleanup();
    draw({ months: toNovember.slice(1) });
    expect(text()).toContain('Lyra did not ask about 1 month');
  });

  it('says as its own line what neither part explains', () => {
    draw({ total: 87_250 });
    const line = screen.getByText('Everything else').closest('li')!;
    expect(line.textContent).toContain('+A$150');
    // It is only what is left over, so no cause is named for it.
    expect(line.textContent).toContain('The part not explained above');
  });

  it('puts the market beside the shares without blaming it', () => {
    draw();
    const market = within(screen.getByRole('list', { name: 'The same six months' }));
    expect(market.getAllByRole('listitem').map((row) => row.textContent)).toEqual([expect.stringMatching(/^Path\+/), 'Yours+3.3%', 'ASX 200+4.1%', 'S&P 500+6.2%']);
    expect(text()).toContain('The market rose more than your shares did.');
    cleanup();
    draw({ indexes: [indexes[0]!, { name: 'S&P 500', pct: null }] });
    expect(text()).toContain('S&P 500 did not load.');
    expect(text()).not.toContain('The market rose');
  });

  it('dates a share that was sold, and shows a loss with an empty bar and its mark', () => {
    draw({ total: 80_000, shares: { moved: -800, pct: -1, shares: [{ symbol: 'NVDA', change: -800, soldOn: '2026-11-12' }] } });
    expect(text()).toContain('Sold');
    expect(text()).toContain('12 Nov');
    expect(fill(/^Your shares -A\$800/)).toBeNull();
    expect(mark(/^Your shares -A\$800/)).toBeTruthy();
  });
});

describe('a part that did not load', () => {
  it('names the share, gives no half answer, and leaves the loaded part drawn', () => {
    draw({ shares: { unread: { symbol: 'BHP.AX', missing: 'first price' } } });
    expect(screen.getByRole('alert').textContent).toMatch(/BHP\.AX has no price for 23 Jun\..*So the reason cannot be worked out today\./);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(text()).toContain('This part did load');
    expect(text()).toContain('A$2,500 of A$3,000');
    for (const words of ['Your shares grew', 'The same six months', 'Your shares since']) expect(text()).not.toContain(words);
  });

  it('says nothing of the months to someone who adds nothing each month', () => {
    const plan = { ...goal, monthlyAddition: 0 };
    draw({ goal: plan, path: pathNow(plan, TODAY, 87_100)!, months: null });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(text()).toContain('Your shares grew');
    expect(text()).not.toContain('You added');
  });

  it('keeps the shares and the market when the months did not load, and says the reason is not whole', () => {
    draw({ months: null });
    expect(screen.getByRole('alert').textContent).toMatch(/Your months did not load\..*So the reason is not whole\./);
    expect(text()).toContain('Your shares grew');
    expect(text()).not.toMatch(/You added|Everything else|not answered/);
  });
});

describe('the first day', () => {
  const first = { ...goal, startDate: TODAY, additionDay: 24 };
  const path = pathNow(first, TODAY, 82_000)!;
  it('is two empty bars with their marks, the day of the first look and the way back', () => {
    render(<GoalWhyFirstDay path={path} assumes={firstLookOf(first, path)} today={TODAY} />);
    expect(text()).toContain('24 Jan 2027');
    expect(text()).toContain('Nothing to compare yet');
    expect(text()).toContain('A$0 of A$500');
    for (const bar of [/^You added/, /^Your shares grew/]) {
      expect(fill(bar)).toBeNull();
      expect(mark(bar)).toBeTruthy();
    }
    expect(screen.getByRole('link', { name: 'Back to your goal' }).getAttribute('href')).toBe('/goal');
  });
});

describe("the bar on Home's goal card", () => {
  const money = (value: number) => `A$${Math.round(value)}`;
  const bar = (total: number, plan = goal) => render(<PathBar path={pathNow(plan, TODAY, total)!} words="Where you are on your path" money={money} />);
  const name = /^Where you are/;
  it('fills to what they gained since, marks the path, and opens why with the gap', () => {
    bar(87_100);
    expect(text()).toContain('Since 23 Jun');
    expect(text()).toContain('A$5100');
    expect(text()).toContain('Your path');
    expect(parseFloat(fill(name)!.style.width)).toBeLessThan(parseFloat(mark(name)!.style.left));
    const row = screen.getByRole('link', { name: /Why you are behind/ });
    expect(row.getAttribute('href')).toBe('/goal/why');
    expect(row.textContent).toMatch(/A\$\d+/);
    cleanup();
    bar(95_000);
    expect(parseFloat(fill(name)!.style.width)).toBeGreaterThan(parseFloat(mark(name)!.style.left));
    expect(screen.getByRole('link', { name: /Why you are ahead/ })).toBeTruthy();
  });
  it('is one blue whether ahead or behind', () => {
    bar(87_100);
    const behind = fill(name)!.className;
    cleanup();
    bar(95_000);
    expect(fill(name)!.className).toBe(behind);
    expect(document.body.innerHTML).not.toMatch(/bg-(negative|positive|accent)|text-(negative|positive)/);
  });
  it('keeps the mark on an empty bar when they have less than they started with', () => {
    bar(80_800);
    expect(fill(name)).toBeNull();
    expect(mark(name)).toBeTruthy();
    expect(text()).toContain('A$-1200');
  });
  it('draws no bar on the first day, only the way in', () => {
    bar(82_000, { ...goal, startDate: TODAY });
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('link', { name: /Why you are ahead or behind/ })).toBeTruthy();
  });
});

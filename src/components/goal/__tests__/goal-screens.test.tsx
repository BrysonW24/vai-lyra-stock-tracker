/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoalPlan } from '@/lib/goal';
import type { PriceHistory } from '@/lib/goal-range';
import { goalRoad } from '@/lib/goal-road';
import { besideRoom } from '@/components/goal/plot-parts';
import { bareDollars } from '../../../../tests/setup/bare-dollars';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/' }));
const { RoadPage } = await import('../RoadPage');
const { HomeRoad } = await import('../HomeRoad');
const { GoalSetup } = await import('../GoalSetup');

const history = { firstMonth: '1930-01', moves: Array.from({ length: 1163 }, (_, i) => 1.006 + 0.04 * Math.sin(i * 1.7) + 0.02 * Math.sin(i / 37)) };
const plan = (over: Partial<GoalPlan> = {}): GoalPlan => ({ kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-24', monthlyAddition: 500, currency: 'AUD', ...over });
const road = (over: Partial<GoalPlan> = {}, firstYears = false) => goalRoad({ plan: plan(over), amountNow: 91_400, today: '2026-12-25', firstYears }, history, null);
const prices: PriceHistory = { firstMonth: '1929-12', levels: Array.from({ length: 1164 }, (_, i) => 17 * 1.0025 ** i), readOn: '2026-12-24' };
const text = () => document.body.textContent ?? '';

const answer = vi.fn();
beforeEach(() => {
  push.mockReset();
  answer.mockReset();
  vi.stubGlobal('fetch', answer);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Your goal', () => {
  it('shows the picture, where the stretches ended, adding more, and what it is drawn from', () => {
    render(<RoadPage road={road()} names={4} />);
    expect(screen.getAllByRole('img')[0]!.getAttribute('aria-label')).toMatch(/^From A\$91,400 now to Jun 2034: 1 in 10 past stretches ended above A\$/);
    for (const words of ['Good run', 'Half above, half below', 'Bad run', 'Adding more each month', 'A$800 a month', '1,074 stretches of 7 years 6 months', 'They overlap', 'not your 4 names', 'Tax, fees and the dollar are left out', 'The past replayed.', 'Not a promise.']) expect(text()).toContain(words);
    expect(screen.getByRole('link', { name: /French/ }).getAttribute('target')).toBe('_blank');
  });
  it('never says chance, odds or likely', () => {
    render(<><RoadPage road={road()} names={1} /><RoadPage road={road({ targetDate: '2070-12-31' })} names={0} /><RoadPage road={road({ targetDate: '2070-12-31' }, true)} names={0} /></>);
    expect(text()).not.toMatch(/\b(?:chance|odds|likely|probab|forecast|expect)/i);
  });
  it('draws no range when there is too little history, and opens the first ten years', () => {
    render(<RoadPage road={road({ targetDate: '2070-12-31' })} names={4} />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(text()).toContain('Too few to draw a range');
    expect(text()).toContain('close to 2 tries');
    expect(screen.getByRole('link', { name: /See the first 10 years/ }).getAttribute('href')).toBe('/goal?first=10');
  });
  it('says what to add when there is no date or no monthly amount, with one button to it', () => {
    render(<RoadPage road={road({ targetDate: null })} names={4} />);
    expect(text()).toContain('Add a date to see the road to it.');
    expect(screen.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([['Add a date', '/goal/set']]);
    cleanup();
    render(<RoadPage road={road({ monthlyAddition: 0 })} names={4} />);
    expect(screen.getAllByRole('img').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Add a monthly amount' })[0]!.getAttribute('href')).toBe('/goal/set');
  });
  it('credits the market history where there is no range to draw, and the price index with the day it was read', () => {
    render(<RoadPage road={road({ targetDate: '2070-12-31' })} names={4} />);
    expect(screen.getByRole('link', { name: /French/ })).toBeTruthy();
    cleanup();
    render(<RoadPage road={goalRoad({ plan: plan({ targetDate: '2044-06-30' }), amountNow: 91_400, today: '2026-12-25', firstYears: false }, history, prices)} names={4} />);
    expect(text()).toContain("In today's money.");
    expect(text()).toContain('Prices: US Bureau of Labor Statistics, read 24 Dec 2026');
    expect(text()).toContain('BLS.gov cannot vouch');
  });
  it('gives no count for the first ten years of a longer goal', () => {
    render(<RoadPage road={road({ targetDate: '2070-12-31' }, true)} names={4} />);
    expect(text()).toContain('The first 10 years');
    expect(text()).not.toContain('Would have reached');
  });
});

describe("Home's second half", () => {
  it('reads the road and leads with the count', async () => {
    answer.mockResolvedValue({ ok: true, json: async () => ({ ok: true, road: road() }) });
    render(<HomeRoad amountNow={91_400} currency="AUD" />);
    expect(screen.getByRole('status').textContent).toContain('Loading');
    await waitFor(() => expect(text()).toContain('Would have reached A$250,000'));
    expect(text()).toMatch(/\d+ of 1,074past stretches this long, adding A\$500 a month/);
    expect(answer.mock.calls[0]![0]).toBe('/api/account/goal/road');
    expect(JSON.parse(answer.mock.calls[0]![1].body)).toEqual({ amountNow: 91_400, currency: 'AUD' });
    // The range is worked out from someone else's figures, so Home says whose, as Your goal does.
    expect(screen.getByRole('link', { name: /French/ }).getAttribute('href')).toContain('ken.french');
    expect(text()).not.toContain('Bureau');
  });
  it('credits the price index too when the road is in today\'s money', async () => {
    const long = goalRoad({ plan: plan({ targetDate: '2044-06-30' }), amountNow: 91_400, today: '2026-12-25', firstYears: false }, history, prices);
    answer.mockResolvedValue({ ok: true, json: async () => ({ ok: true, road: long }) });
    render(<HomeRoad amountNow={91_400} currency="AUD" />);
    await waitFor(() => expect(text()).toContain('Prices: US Bureau of Labor Statistics, read 24 Dec 2026'));
    expect(text()).toContain('BLS.gov cannot vouch');
    expect(screen.getByRole('link', { name: /French/ })).toBeTruthy();
  });
  it('shows nothing in its place when it fails, and tries again', async () => {
    answer.mockResolvedValueOnce({ ok: false, status: 502 }).mockResolvedValue({ ok: true, json: async () => ({ ok: true, road: road() }) });
    render(<HomeRoad amountNow={91_400} currency="AUD" />);
    await waitFor(() => expect(text()).toContain('The market history did not load.'));
    expect(screen.queryByRole('img')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByRole('img')).toBeTruthy());
  });
});

describe('Set a goal', () => {
  const blank = { kind: 'amount' as const, target: '', by: '', haveNow: '82,000', addMonthly: '' };
  const show = (initial = blank, saved = false) => render(<GoalSetup initial={initial} currency="AUD" today="2026-06-24" additionDay={null} saved={saved} />);
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it('answers as the boxes are filled, and saves the four answers', async () => {
    show();
    expect(text()).toContain('Type a target and a date to see what it needs');
    type('Target', '250,000');
    type('By', 'Jun 2034');
    type('Add each month', '500');
    expect(text()).toContain('10.1% a year');
    expect(text()).toContain('Growth has to add A$120,000');
    // The six pictures count from the day the goal was set, so the two rates can differ: each says which it is.
    expect(text()).toContain("This target needs, from today's money");
    answer.mockResolvedValue({ json: async () => ({ ok: true }) });
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/?goal=1#goal'));
    const [url, init] = answer.mock.calls[0]!;
    expect([url, init.method]).toEqual(['/api/account/goal', 'PUT']);
    expect(JSON.parse(init.body)).toMatchObject({ kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, monthlyAddition: 500, startDate: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
  });
  it('says a rate as what it would come to', () => {
    show();
    fireEvent.click(screen.getByRole('radio', { name: 'A growth rate' }));
    type('Growth a year', '8%');
    type('By', 'Jun 2034');
    type('Add each month', '500');
    expect(text()).toContain('8% a year would come to');
    expect(text()).toContain('By Jun 2034, if every year matched it');
  });
  it('says a very high rate calmly and fills the boxes from a way to lower it', () => {
    show({ ...blank, target: '1,000,000', by: 'Jun 2031', addMonthly: '500' });
    expect(text()).toContain('a year is very high.');
    fireEvent.click(screen.getByRole('button', { name: /Same date/ }));
    expect((screen.getByLabelText('Target') as HTMLInputElement).value).not.toBe('1,000,000');
    expect(text()).not.toContain('very high');
  });
  it('keeps the answers when a save fails', async () => {
    show({ ...blank, target: '250,000', by: 'Jun 2034' });
    answer.mockRejectedValue(new Error('offline'));
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('No answer came back'));
    expect((screen.getByLabelText('Target') as HTMLInputElement).value).toBe('250,000');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });
  it('sends nothing it cannot read, and names the box once it is left', () => {
    show({ ...blank, target: '250,000' });
    type('By', 'soon');
    expect(text()).not.toContain('Enter a month and year');
    fireEvent.blur(screen.getByLabelText('By'));
    expect(text()).toContain('Enter a month and year, like Jun 2034.');
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }));
    expect(answer).not.toHaveBeenCalled();
  });
  it('clears a saved goal', async () => {
    show({ ...blank, target: '250,000' }, true);
    answer.mockResolvedValue({ json: async () => ({ ok: true }) });
    fireEvent.click(screen.getByRole('button', { name: 'Clear goal' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/?goal=1#goal'));
    expect(answer.mock.calls[0]![1]).toEqual({ method: 'DELETE' });
  });
});

describe('a goal in US dollars', () => {
  it('says US$ on every figure of the road, its scale and its spoken name', () => {
    const dollars = goalRoad({ plan: plan({ currency: 'USD' }), amountNow: 91_400, today: '2026-12-25', firstYears: false }, history, null);
    render(<RoadPage road={dollars} names={4} />);
    expect(screen.getAllByRole('img')[0]!.getAttribute('aria-label')).toMatch(/^From US\$91,400 now/);
    expect(text()).toContain('US$800 a month');
    expect(document.querySelector('[data-road-fan]')!.textContent).toMatch(/US\$\d+k/);
    expect(bareDollars(document.body)).toEqual([]);
  });
  it('says US$ in setup, reads back what it wrote in a box, and keeps its answer', () => {
    render(<GoalSetup initial={{ kind: 'amount', target: '250,000', by: 'Jun 2034', haveNow: '82,000', addMonthly: '500' }} currency="USD" today="2026-06-24" additionDay={null} saved={false} />);
    expect(text()).toContain('Growth has to add US$120,000');
    fireEvent.blur(screen.getByLabelText('Target'));
    expect((screen.getByLabelText('Target') as HTMLInputElement).value).toBe('US$250,000');
    expect(text()).toContain('Growth has to add US$120,000');
    expect(bareDollars(document.body)).toEqual([]);
  });
  it('gives the scale more room as its widest mark grows', () => {
    expect(besideRoom(['0', 'A$500k'])).toBe('mr-[60px]');
    expect(besideRoom(['0', 'US$500k', 'US$1M'])).toBe('mr-[72px]');
    expect(besideRoom(['0', 'US$500k', 'US$1.25M'])).toBe('mr-[80px]');
  });
});

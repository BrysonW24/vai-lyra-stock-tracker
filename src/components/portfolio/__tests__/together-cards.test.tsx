// @vitest-environment jsdom
/** How your holdings move together, on the page: what it reads, what a press opens, and that every figure has its day. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DAYS, made, STATES } from '@/app/visual-library/moves-together/sample';
import { TogetherCards, TogetherView } from '@/components/portfolio/TogetherCards';
import { FellGrid } from '@/components/TogetherPictures';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { forgetPortfolioFrame, requestPortfolioFrame } from '@/lib/request-portfolio-frame';
import type { WorstDay } from '@/lib/together-card';

vi.mock('@/lib/request-portfolio-frame', () => ({ requestPortfolioFrame: vi.fn(), forgetPortfolioFrame: vi.fn() }));
vi.mock('@/lib/request-holding-closes', () => ({ requestHoldingCloses: vi.fn() }));

const DAY = /Yahoo Finance, Wed 23 Dec close/;
const stateOf = (name: string) => STATES.find((one) => one.name === name)!;
const show = (name: string, limitPct: number | null = null) => {
  const { names, index } = stateOf(name);
  const { holdings, read } = made(names, index);
  return render(<TogetherView holdings={holdings} read={read} limitPct={limitPct} onAgain={() => {}} />);
};
const sheet = () => screen.getByRole('dialog');

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, limitPct: null }) })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('what it shows', () => {
  it('fills a square for a fall and leaves it hollow for none', () => {
    const day = { day: '2026-07-14', pct: -2, fell: 1, place: 'The worst of 90 days', moves: [{ symbol: 'NWRQ', pct: -5 }, { symbol: 'HLA.AX', pct: 1 }] } as unknown as WorstDay;
    render(<FellGrid days={[day]} names={['NWRQ', 'HLA.AX']} deepest={0} onDay={() => {}} />);
    expect(screen.getByRole('img', { name: 'NWRQ, 14 Jul, fell 5.0%' }).getAttribute('data-square')).toBe('fell');
    expect(screen.getByRole('img', { name: 'HLA.AX, 14 Jul, did not fall' }).getAttribute('data-square')).toBe('not');
  });

  it('draws a square for each name on each day, and says each in words', () => {
    const { container } = show('drawn');
    expect(container.querySelectorAll('[data-square]')).toHaveLength(40);
    expect(screen.getByRole('img', { name: /^NWRQ, 14 Jul, fell \d+\.\d%$/ }).getAttribute('data-square')).toBe('fell');
    expect(screen.getByText('4 of 4 fell')).toBeTruthy();
    expect(screen.getByText('Not a forecast.')).toBeTruthy();
  });

  it('draws the limit only when one is saved', () => {
    expect(show('drawn').container.querySelector('[data-line="limit"]')).toBeNull();
    cleanup();
    expect(show('drawn', 20).container.querySelector('[data-line="limit"]')).not.toBeNull();
  });

  it.each(STATES.filter(({ read }) => !read).map(({ name }) => [name]))('has the day of its prices: %s', (name) => {
    show(name);
    // In two states some shares end on other days, and the line names each.
    expect(screen.getAllByText(/^Prices: Yahoo Finance, .*Wed 23 Dec/).length).toBeGreaterThan(0);
  });

  it('has its source line once when the first card is alone, and under that card too when another follows', () => {
    const { names } = stateOf('one');
    // The index's days are known and its closes are not, so there is no card of its falls.
    const { holdings, read } = made(names, { dates: DAYS, closes: DAYS.map(() => Number.NaN) });
    render(<TogetherView holdings={holdings} read={read} limitPct={null} onAgain={() => {}} />);
    expect(screen.getByText('One holding, nothing to compare')).toBeTruthy();
    expect(screen.getAllByText(DAY)).toHaveLength(1);
    cleanup();
    show('one');
    expect(screen.getAllByText(DAY)).toHaveLength(2);
  });

  it('draws nine names, then all of them', () => {
    const { container } = show('thirty');
    expect(container.querySelectorAll('[data-grid-name]')).toHaveLength(9);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 30' }));
    expect(container.querySelectorAll('[data-grid-name]')).toHaveLength(30);
  });

  it('has no figure and no sample while it reads, and none when the read failed', () => {
    const { holdings } = made(stateOf('drawn').names);
    const again = vi.fn();
    const { rerender, container } = render(<TogetherView holdings={holdings} read={undefined} limitPct={null} onAgain={again} />);
    expect(container.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(0);
    expect(container.textContent).not.toMatch(/\d/);
    rerender(<TogetherView holdings={holdings} read={null} limitPct={null} onAgain={again} />);
    expect(screen.getByText('Prices could not be read just now')).toBeTruthy();
    expect(container.textContent).not.toMatch(/\d/);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(again).toHaveBeenCalledOnce();
  });
});

describe('what a press opens', () => {
  it('opens a day from the list, steps to the next one, and has the day of its prices on each', () => {
    show('drawn');
    fireEvent.click(screen.getByRole('button', { name: /^See each day/ }));
    expect(within(sheet()).getByText(DAY)).toBeTruthy();
    fireEvent.click(within(sheet()).getByRole('button', { name: /14 Jul 2026/ }));
    expect(within(sheet()).getByText('The worst of 261 days')).toBeTruthy();
    expect(within(sheet()).getByText('All four fell')).toBeTruthy();
    expect(within(sheet()).getByText('closed 6am')).toBeTruthy();
    expect(within(sheet()).getByText(/Yahoo Finance, ASX Tue 14 Jul close, US Mon 13 Jul close/)).toBeTruthy();
    fireEvent.click(within(sheet()).getByRole('button', { name: /18 Aug/ }));
    expect(within(sheet()).getByText(/Yahoo Finance, ASX Tue 18 Aug close, US Mon 17 Aug close/)).toBeTruthy();
  });

  it('opens the day under the press', () => {
    const { container } = show('drawn');
    const press = container.querySelector<HTMLButtonElement>('[data-grid-press]')!;
    press.getBoundingClientRect = () => ({ left: 100, width: 200, right: 300, top: 0, bottom: 0, height: 0, x: 100, y: 0, toJSON: () => ({}) });
    // The seventh of ten days runs from 220 to 240.
    fireEvent.click(press, { clientX: 230 });
    expect(within(sheet()).getByText('The worst of 261 days')).toBeTruthy();
  });

  it('opens a fall, and how it is counted, each with the day of its prices', () => {
    show('drawn');
    fireEvent.click(screen.getByRole('button', { name: /^2022/ }));
    expect(within(sheet()).getByText('NWRQ made 57% of the fall')).toBeTruthy();
    // Today's money moves with the page's own prices during the day, so the last close is not given as its day.
    expect(within(sheet()).getByText('Past prices: Yahoo Finance, Wed 23 Dec close')).toBeTruthy();
    expect(within(sheet()).getByText("Today's money: as at the top of this page")).toBeTruthy();
    cleanup();
    show('drawn');
    fireEvent.click(screen.getAllByRole('button', { name: 'How it is counted' })[0]!);
    expect(within(sheet()).getByText('You: 261')).toBeTruthy();
    expect(within(sheet()).getByText(DAY)).toBeTruthy();
  });

  it('says on the sheets too that the money is only what Lyra can value, when a share has no worth today', () => {
    const [first, ...rest] = stateOf('drawn').names;
    const { holdings, read } = made([...rest, { ...first!, worth: null }]);
    const { container } = render(<TogetherView holdings={holdings} read={read} limitPct={null} onAgain={() => {}} />);
    expect(container.textContent).not.toMatch(/of today's money/);
    fireEvent.click(screen.getByRole('button', { name: /^2022/ }));
    expect(within(sheet()).getAllByText(/% of the money Lyra can value today$/).length).toBeGreaterThan(0);
    expect(sheet().textContent).not.toMatch(/of your money/);
    cleanup();
    render(<TogetherView holdings={holdings} read={read} limitPct={null} onAgain={() => {}} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'How it is counted' })[0]!);
    expect(within(sheet()).getByText(/^At least half of the money Lyra can value today/)).toBeTruthy();
  });

  it('never puts what is open in the page\'s address', () => {
    const [address, entries] = [window.location.href, window.history.length];
    show('drawn');
    fireEvent.click(screen.getByRole('button', { name: /^See each day/ }));
    fireEvent.click(within(sheet()).getByRole('button', { name: /14 Jul 2026/ }));
    expect([window.location.href, window.history.length]).toEqual([address, entries]);
  });
});

describe('what it reads', () => {
  const { holdings, read } = made(stateOf('drawn').names);
  const market = { ...read.market, rateSession: null };

  it('reads again from the start when asked to', async () => {
    vi.mocked(requestHoldingCloses).mockResolvedValue(read.closes);
    vi.mocked(requestPortfolioFrame).mockResolvedValueOnce(null).mockResolvedValue(market);
    render(<TogetherCards holdings={holdings} account={false} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(forgetPortfolioFrame).toHaveBeenCalledOnce();
    expect(await screen.findByText('4 of 4 fell')).toBeTruthy();
  });

  it('draws nothing from an ASX share when the days the ASX was open are not known', async () => {
    vi.mocked(requestHoldingCloses).mockResolvedValue(read.closes);
    vi.mocked(requestPortfolioFrame).mockResolvedValue({ ...market, indices: { ...market.indices, AUD: null } });
    render(<TogetherCards holdings={holdings} account={false} />);
    expect(await screen.findByText('Prices could not be read just now')).toBeTruthy();
  });

  it('asks for nothing when nothing is held', async () => {
    const { container } = render(<TogetherCards holdings={[]} account={false} />);
    await waitFor(() => expect(container.innerHTML).toBe(''));
    expect(requestHoldingCloses).not.toHaveBeenCalled();
  });
});

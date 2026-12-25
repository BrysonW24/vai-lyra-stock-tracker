// @vitest-environment jsdom
/**
 * The Practice: Strategy Lab mockup: the seven rule sets as a list with how many names match now; one
 * rule set opens to its rules, its matches and "How it has done"; the RSI range is edited in a sheet.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean }) => <a href={href} {...rest}>{children}</a>,
}));
const address = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/strategy-lab', useSearchParams: () => address.params }));

import { StrategyLab } from '@/components/strategy/StrategyLab';
import { demoDashboardData } from '@/lib/demo-data';
import { matchStrategy, PRESET_STRATEGIES } from '@/lib/strategy';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  address.params = new URLSearchParams();
  window.history.replaceState(null, '', '/');
});
const signals = demoDashboardData.signals;
const recovery = PRESET_STRATEGIES[0];
const bounce = PRESET_STRATEGIES.find((strategy) => strategy.id === 'oversold-bounce')!;
/** The names listed under Matches now, in the phone's rows. */
const matchedNames = () => within(screen.getByRole('region', { name: 'Matches now' })).queryAllByRole('listitem').map((row) => within(row).getByRole('link').getAttribute('href')!.replace('/tickers/', ''));
const symbolsOf = (strategy: (typeof PRESET_STRATEGIES)[number]) => matchStrategy(strategy, signals).map((signal) => signal.symbol);
/** A rule set's rules as [what it checks, what it needs]. */
const rulesOf = (name: string) =>
  within(screen.getByRole('region', { name: `${name} rules` })).getAllByRole('listitem').map((row) => [...row.children].map((part) => part.textContent));

describe('Strategy Lab uplift', () => {
  it('lists all seven rule sets, each with how many names match now', () => {
    render(<StrategyLab signals={signals} />);
    const list = screen.getByRole('list', { name: 'Rule sets' });
    const rows = within(list).getAllByRole('button');
    expect(rows).toHaveLength(7);
    expect(screen.getByText(/^Seven rule sets\. Matches from the /)).toBeTruthy();
    PRESET_STRATEGIES.forEach((strategy, index) => {
      expect(rows[index].textContent).toContain(strategy.name);
      expect(rows[index].textContent).toContain(`${matchStrategy(strategy, signals).length} now`);
      expect(rows[index].textContent).toContain(strategy.short);
    });
  });

  it('says what High Hype, Low Confirmation measures, in the same words as the setup picker (ruling, 21 Dec)', () => {
    render(<StrategyLab signals={signals} />);
    const rows = within(screen.getByRole('list', { name: 'Rule sets' })).getAllByRole('button');
    const row = rows.find((button) => button.textContent?.includes('High Hype, Low Confirmation'))!;
    expect(row.textContent).toContain('High score, but trend and volume do not back it yet.');
    expect(row.textContent).not.toMatch(/buzz|rhythm/i);
  });

  it('says High score, flat momentum in the same words as setup, with the figures in its rules (ruling, 21 Dec)', () => {
    render(<StrategyLab signals={signals} />);
    const rows = within(screen.getByRole('list', { name: 'Rule sets' })).getAllByRole('button');
    const row = rows.find((button) => button.textContent?.includes('High score, flat momentum'))!;
    expect(row.textContent).toContain('Scores well, but momentum is flat.');
    expect(row.textContent).not.toMatch(/RSI moving|barely|gone flat/);
    fireEvent.click(row);
    expect(rulesOf('High score, flat momentum')).toEqual([
      ['Score', '70 or more'],
      ['Setup', 'Watchlist Setup'],
      ['RSI change between', '-5 and 5'],
    ]);
  });

  it('opens a rule set to its own address and shows its rules and its matches', () => {
    const pushState = vi.spyOn(window.history, 'pushState');
    render(<StrategyLab signals={signals} />);
    fireEvent.click(within(screen.getByRole('list', { name: 'Rule sets' })).getByRole('button', { name: new RegExp(bounce.name) }));
    expect(pushState).toHaveBeenLastCalledWith(expect.objectContaining({ labStrategy: 'oversold-bounce' }), '', '?strategy=oversold-bounce');
    expect(screen.getAllByText('Extreme oversold names.').length).toBeGreaterThan(0);
    expect(rulesOf(bounce.name)).toEqual([
      ['RSI below', '30'],
      ['Volume', 'At least 1.2x usual'],
      ['Price', 'More than 8% below its 20-day average'],
    ]);
    expect(matchedNames()).toEqual(symbolsOf(bounce));
    pushState.mockRestore();
  });

  it('shows a match as one row: ticker, company and what it does, score, RSI and volume', () => {
    const [first] = matchStrategy(recovery, signals);
    render(<StrategyLab signals={signals} industries={{ [first.symbol]: 'Software' }} />);
    const row = within(screen.getByRole('region', { name: 'Matches now' })).getAllByRole('listitem')[0];
    expect(row.textContent).toContain(`${first.companyName} · Software`);
    expect(row.textContent).toContain(`RSI ${Math.round(first.rsi)}`);
    expect(row.textContent).toContain(`volume ${first.volumeRatio.toFixed(1)}x usual`);
    expect(row.textContent).toContain(`Score ${first.score}`);
  });

  it('says so in place of the matches when no name passes, and when they are checked again', () => {
    // Every name overbought: none passes Oversold Recovery.
    render(<StrategyLab signals={signals.map((signal) => ({ ...signal, rsi: 90 }))} />);
    const box = screen.getByRole('region', { name: 'Matches now' });
    expect(box.textContent).toBe('No names match now.Lyra checks again at the next scan.');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('labels a sample match "Sample" in the phone row and the table, as Radar does, and a read one not', () => {
    const matched = matchStrategy(PRESET_STRATEGIES[0], signals);
    expect(matched.length).toBeGreaterThan(1);
    const [sampled, read] = matched;
    const mixed = signals.map((signal) => (signal.symbol === sampled.symbol ? { ...signal, sample: true } : { ...signal, sample: false }));
    const { container } = render(<StrategyLab signals={mixed} />);
    const row = (symbol: string) => [...container.querySelectorAll('ul.md\\:hidden > li')].find((li) => li.querySelector(`a[href="/tickers/${symbol}"]`))!;
    const cell = (symbol: string) => container.querySelector(`tbody a[href="/tickers/${symbol}"]`)!.closest('td')!;
    for (const place of [row(sampled.symbol), cell(sampled.symbol)]) {
      expect(place.querySelector('[data-mark="sample"]')?.textContent).toBe('Sample');
    }
    for (const place of [row(read.symbol), cell(read.symbol)]) {
      expect(place.querySelector('[data-mark="sample"]')).toBeNull();
    }
  });

  it('says "Not measured yet" and draws no illustrative figure', () => {
    const { container } = render(<StrategyLab signals={signals} />);
    expect(screen.getByText('Not measured yet')).toBeTruthy();
    expect(container.textContent).not.toMatch(/illustrative|pending/i);
  });

  /** Oversold Recovery with another RSI range. */
  const ranged = (low: number, high: number) => ({ ...recovery, rules: recovery.rules.map((rule) => (rule.field === 'rsi' ? { ...rule, value: [low, high] } : rule)) });
  const counted = (count: number, low: number, high: number) => `${count} ${count === 1 ? 'name matches' : 'names match'} at ${low} to ${high}.`;

  it('adjusts the RSI range in a sheet: it counts the names first, Show matches applies, Reset returns', () => {
    render(<StrategyLab signals={signals} />);
    const before = symbolsOf(recovery);
    fireEvent.click(screen.getByRole('button', { name: 'Adjust RSI range' }));
    const sheet = screen.getByRole('dialog', { name: 'RSI range' });
    expect(within(sheet).getByRole('status').textContent).toBe(counted(before.length, 30, 50));
    const after = symbolsOf(ranged(45, 50));
    expect(after.length, 'the new range must change the list, or this proves nothing').toBeLessThan(before.length);
    expect(after.length).toBeGreaterThan(0);
    const low = within(sheet).getByLabelText('RSI low');
    fireEvent.change(low, { target: { value: '45' } });
    fireEvent.blur(low);
    expect(within(sheet).getByRole('status').textContent).toBe(counted(after.length, 45, 50));
    // Not applied until Show matches.
    expect(matchedNames()).toEqual(before);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Show matches' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(matchedNames()).toEqual(after);
    expect(rulesOf(recovery.name)[0]).toEqual(['RSI between', '45 and 50']);
    fireEvent.click(screen.getByRole('button', { name: 'Adjust RSI range' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reset' }));
    expect(matchedNames()).toEqual(before);
    expect(rulesOf(recovery.name)[0]).toEqual(['RSI between', '30 and 50']);
  });

  it('moves the range by its two handles, which cannot pass each other', () => {
    render(<StrategyLab signals={signals} />);
    fireEvent.click(screen.getByRole('button', { name: 'Adjust RSI range' }));
    const sheet = within(screen.getByRole('dialog', { name: 'RSI range' }));
    const box = (name: string) => (sheet.getByLabelText(name) as HTMLInputElement).value;
    fireEvent.change(sheet.getByRole('slider', { name: 'Slide RSI low' }), { target: { value: '45' } });
    fireEvent.change(sheet.getByRole('slider', { name: 'Slide RSI high' }), { target: { value: '60' } });
    expect([box('RSI low'), box('RSI high')]).toEqual(['45', '60']);
    expect(sheet.getByRole('status').textContent).toBe(counted(symbolsOf(ranged(45, 60)).length, 45, 60));
    expect(symbolsOf(ranged(45, 60)).length).not.toBe(symbolsOf(recovery).length);
    fireEvent.change(sheet.getByRole('slider', { name: 'Slide RSI low' }), { target: { value: '80' } });
    expect(box('RSI low')).toBe('59');
    fireEvent.change(sheet.getByRole('slider', { name: 'Slide RSI high' }), { target: { value: '10' } });
    expect(box('RSI high')).toBe('60');
  });

  it('adjusts any rule set with an RSI rule, as the drawing shows on Oversold Bounce, and no other', () => {
    render(<StrategyLab signals={signals} />);
    const list = screen.getByRole('list', { name: 'Rule sets' });
    for (const strategy of PRESET_STRATEGIES) {
      fireEvent.click(within(list).getByRole('button', { name: new RegExp(strategy.name) }));
      const offered = screen.queryByRole('button', { name: 'Adjust RSI range' }) !== null;
      expect(offered, strategy.name).toBe(strategy.rules.some((rule) => rule.field === 'rsi'));
    }
    fireEvent.click(within(list).getByRole('button', { name: new RegExp(bounce.name) }));
    fireEvent.click(screen.getByRole('button', { name: 'Adjust RSI range' }));
    // "RSI below 30" opens as 0 to 30, and is left as written until it is changed.
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Show matches' }));
    expect(rulesOf(bounce.name)[0]).toEqual(['RSI below', '30']);
  });

  it('drops a changed range when another rule set is opened', () => {
    render(<StrategyLab signals={signals} />);
    fireEvent.click(screen.getByRole('button', { name: 'Adjust RSI range' }));
    fireEvent.change(screen.getByRole('slider', { name: 'Slide RSI low' }), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show matches' }));
    const list = screen.getByRole('list', { name: 'Rule sets' });
    fireEvent.click(within(list).getByRole('button', { name: new RegExp(bounce.name) }));
    expect(rulesOf(bounce.name)[0]).toEqual(['RSI below', '30']);
    fireEvent.click(within(list).getByRole('button', { name: new RegExp(recovery.name) }));
    expect(rulesOf(recovery.name)[0]).toEqual(['RSI between', '30 and 50']);
  });

  describe('Back from an open rule set', () => {
    const openBounce = () => fireEvent.click(within(screen.getByRole('list', { name: 'Rule sets' })).getByRole('button', { name: new RegExp(bounce.name) }));

    it('goes back one entry when this page opened the rule set, so the phone\'s Back does not return to it', () => {
      const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
      const pushState = vi.spyOn(window.history, 'pushState');
      render(<StrategyLab signals={signals} />);
      openBounce();
      fireEvent.click(screen.getByRole('button', { name: 'Back to Test a rule' }));
      expect(back).toHaveBeenCalledTimes(1);
      // No second entry is pushed for the list.
      expect(pushState).toHaveBeenCalledTimes(1);
    });

    it('gives Next only its own mark, never a copy of Next\'s state, so Next follows the address and Back shows the list', () => {
      // Next's patched pushState and replaceState skip an entry that carries its own __NA key.
      window.history.replaceState({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: ['tree'] }, '', '/strategy-lab');
      const pushState = vi.spyOn(window.history, 'pushState');
      render(<StrategyLab signals={signals} />);
      openBounce();
      expect(pushState.mock.lastCall?.[0]).toEqual({ labStrategy: 'oversold-bounce' });
      cleanup();
      // A link opened directly: its entry becomes the list, again without Next's keys.
      window.history.replaceState({ __NA: true }, '', '/strategy-lab?strategy=oversold-bounce');
      address.params = new URLSearchParams('strategy=oversold-bounce');
      const replaceState = vi.spyOn(window.history, 'replaceState');
      render(<StrategyLab signals={signals} />);
      fireEvent.click(screen.getByRole('button', { name: 'Back to Test a rule' }));
      expect(replaceState.mock.lastCall?.[0]).toEqual({});
    });

    it('turns a ?strategy link opened directly into the list in place, and stays on the page', () => {
      const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
      const replaceState = vi.spyOn(window.history, 'replaceState');
      window.history.replaceState(null, '', '/strategy-lab?strategy=oversold-bounce');
      address.params = new URLSearchParams('strategy=oversold-bounce');
      const { container } = render(<StrategyLab signals={signals} />);
      expect(container.querySelector('aside')!.className).toContain('max-lg:hidden');
      fireEvent.click(screen.getByRole('button', { name: 'Back to Test a rule' }));
      expect(back).not.toHaveBeenCalled();
      expect(replaceState).toHaveBeenLastCalledWith(expect.anything(), '', '/strategy-lab');
      expect(container.querySelector('aside')!.className).not.toContain('max-lg:hidden');
    });

    it('after a reload of a rule set it opened, still goes back to the list entry behind it', () => {
      const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
      window.history.replaceState({ labStrategy: 'oversold-bounce' }, '', '/strategy-lab?strategy=oversold-bounce');
      address.params = new URLSearchParams('strategy=oversold-bounce');
      render(<StrategyLab signals={signals} />);
      fireEvent.click(screen.getByRole('button', { name: 'Back to Test a rule' }));
      expect(back).toHaveBeenCalledTimes(1);
    });

    it('a page restored from the back/forward cache shows what its address names', () => {
      address.params = new URLSearchParams('strategy=oversold-bounce');
      const { container } = render(<StrategyLab signals={signals} />);
      expect(container.querySelector('aside')!.className).toContain('max-lg:hidden');
      window.history.replaceState(null, '', '/strategy-lab');
      const shown = new Event('pageshow');
      Object.defineProperty(shown, 'persisted', { value: true });
      act(() => { window.dispatchEvent(shown); });
      expect(container.querySelector('aside')!.className).not.toContain('max-lg:hidden');
    });
  });

  describe('with no scan', () => {
    it('an opened rule set says nothing was checked, not that no names match', () => {
      render(<StrategyLab signals={[]} />);
      fireEvent.click(within(screen.getByRole('list', { name: 'Rule sets' })).getAllByRole('button')[0]);
      expect(screen.getByRole('region', { name: 'Matches now' }).textContent).toBe('No scan yet, so nothing was checked.Matches show here after the first scan.');
      expect(screen.queryByText('No names match now.')).toBeNull();
      expect(screen.queryByText(/checks again at the next scan/)).toBeNull();
      expect(screen.getAllByText('No scan')).toHaveLength(7);
    });
  });

  it('names the scan day in the source line when every match shares one close', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T02:00:00Z'));
    try {
      const dated = signals.map((signal) => ({ ...signal, priceDay: '2026-12-11', priceFinal: true }));
      const { container } = render(<StrategyLab signals={dated} />);
      expect(container.textContent).toMatch(/Seven rule sets\. Matches from the last scan, Fri 11 Dec, on Yahoo Finance prices\./);
      cleanup();
      // Samples are nobody's prices, so no source is named for them.
      expect(render(<StrategyLab signals={dated.map((signal) => ({ ...signal, sample: true }))} />).container.textContent).not.toContain('Yahoo');
    } finally {
      vi.useRealTimers();
    }
  });
});

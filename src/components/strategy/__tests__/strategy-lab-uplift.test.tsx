// @vitest-environment jsdom
/**
 * The Practice: Strategy Lab mockup: the seven rule sets as a list with how many names match now; one
 * rule set opens to its rules, its matches and "How it has done"; the RSI range is edited in a sheet.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/strategy-lab', useSearchParams: () => new URLSearchParams() }));

import { StrategyLab } from '@/components/strategy/StrategyLab';
import { demoDashboardData } from '@/lib/demo-data';
import { getStrategyList, matchStrategy, PRESET_STRATEGIES } from '@/lib/strategy';

afterEach(cleanup);
const signals = demoDashboardData.signals;

describe('Strategy Lab uplift', () => {
  it('lists all seven rule sets, each with how many names match now', () => {
    render(<StrategyLab signals={signals} />);
    const list = screen.getByRole('list', { name: 'Rule sets' });
    const rows = within(list).getAllByRole('button');
    expect(rows).toHaveLength(getStrategyList().length);
    PRESET_STRATEGIES.forEach((strategy, index) => {
      expect(rows[index].textContent).toContain(strategy.name);
      expect(rows[index].textContent).toContain(`${matchStrategy(strategy, signals).length} now`);
      expect(rows[index].textContent).toContain(strategy.description);
    });
  });

  it('opens a rule set to its own address and shows its rules and its matches', () => {
    const pushState = vi.spyOn(window.history, 'pushState');
    render(<StrategyLab signals={signals} />);
    const bounce = PRESET_STRATEGIES.find((strategy) => strategy.id === 'oversold-bounce')!;
    fireEvent.click(within(screen.getByRole('list', { name: 'Rule sets' })).getByRole('button', { name: new RegExp(bounce.name) }));
    expect(pushState).toHaveBeenLastCalledWith(null, '', '?strategy=oversold-bounce');
    const rules = screen.getByRole('region', { name: `${bounce.name} rules` });
    expect(rules.textContent).toContain(bounce.description);
    expect(within(rules).getAllByRole('listitem')).toHaveLength(bounce.rules.length);
    // Only Oversold Recovery's RSI range can be adjusted.
    expect(screen.queryByRole('button', { name: 'Adjust RSI range' })).toBeNull();
    expect(screen.getByText(`Matches now (${matchStrategy(bounce, signals).length})`)).toBeTruthy();
    pushState.mockRestore();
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

  it('adjusts the RSI range in a sheet: it counts the names first, Show matches applies, Reset returns', () => {
    const recovery = PRESET_STRATEGIES[0];
    render(<StrategyLab signals={signals} />);
    const before = matchStrategy(recovery, signals).length;
    fireEvent.click(screen.getByRole('button', { name: 'Adjust RSI range' }));
    const sheet = screen.getByRole('dialog', { name: 'RSI range' });
    expect(within(sheet).getByRole('status').textContent).toBe(`${before} ${before === 1 ? 'name matches' : 'names match'} at 30 to 50.`);
    const wide = { ...recovery, rules: recovery.rules.map((rule) => (rule.field === 'rsi' ? { ...rule, value: [0, 50] } : rule)) };
    const after = matchStrategy(wide, signals).length;
    const low = within(sheet).getByLabelText('RSI low');
    fireEvent.change(low, { target: { value: '0' } });
    fireEvent.blur(low);
    expect(within(sheet).getByRole('status').textContent).toBe(`${after} ${after === 1 ? 'name matches' : 'names match'} at 0 to 50.`);
    // Not applied until Show matches.
    expect(screen.getByText(`Matches now (${before})`)).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Show matches' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(`Matches now (${after})`)).toBeTruthy();
    expect(screen.getByText('RSI between 0 and 50')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Adjust RSI range' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reset' }));
    expect(screen.getByText(`Matches now (${before})`)).toBeTruthy();
    expect(screen.getByText('RSI between 30 and 50')).toBeTruthy();
  });
});

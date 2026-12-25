/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/practice/PretendTradeSheet', () => ({ PretendTradeSheet: ({ symbol, cameFrom }: { symbol: string; cameFrom: string }) => <div role="dialog" aria-label="Try it with pretend money">{symbol} from {cameFrom}</div> }));
import { GoalNextIdea } from '@/components/goal/GoalNextIdea';
import { demoDashboardData } from '@/lib/demo-data';
import { GOAL_CARD_TRADES_KEPT, type GoalIdea } from '@/lib/goal-next-idea';

const signal = { ...demoDashboardData.signals[0]!, symbol: 'TOP', sample: false, close: 118.4, priceChange1d: 1.8 };
const idea = (extra: Partial<GoalIdea> = {}): GoalIdea => ({ signal, reasons: [{ short: 'Army contract, US$48m', long: 'Army contract worth US$48m' }], count: '41 of 58 rose in 20 days', results: 'Results 27 Jan 2027', ...extra });
const part = () => screen.getByRole('region', { name: 'Next for your goal' });
afterEach(cleanup);

describe('the goal card’s one idea', () => {
  it('shows the name with its price, its reason, its count and its results day', () => {
    render(<GoalNextIdea idea={idea()} company="Top Co" price="US$118.40" twoTaps />);
    const text = part().textContent ?? '';
    expect(text).toContain('TOP');
    expect(text).toContain('US$118.40');
    expect(text).toContain('+1.8%');
    expect(text).toContain('Army contract, US$48m');
    expect(text).toContain('41 of 58 rose in 20 days · Results 27 Jan 2027');
    expect(text).toMatch(/No order is placed\.\s+Past results do not predict the next one\./);
    expect(within(part()).getByRole('link').getAttribute('href')).toBe('/tickers/TOP');
  });

  it('leaves out the line of facts when there is none, and writes only the facts it has', () => {
    render(<GoalNextIdea idea={idea({ count: null, results: null })} company="Top Co" price="US$118.40" twoTaps />);
    expect(part().querySelector('[data-goal-next-facts]')).toBeNull();
    expect(part().textContent).not.toMatch(/rose|Results \d/);
    cleanup();
    render(<GoalNextIdea idea={idea({ count: null })} company="Top Co" price="US$118.40" twoTaps />);
    expect(part().querySelector('[data-goal-next-facts]')?.textContent).toBe('Results 27 Jan 2027');
  });

  it('until a trade started here can be kept, the one action opens the stock page and no trade is offered here', () => {
    render(<GoalNextIdea idea={idea()} company="Top Co" price="US$118.40" twoTaps={false} />);
    expect(within(part()).queryByRole('button')).toBeNull();
    const open = within(part()).getByRole('link', { name: 'Open TOP to try it with pretend money' });
    expect(open.getAttribute('href')).toBe('/tickers/TOP');
    expect(part().textContent).toMatch(/No order is placed\./);
  });

  it('the switch is off until migration 151 is applied', () => {
    expect(GOAL_CARD_TRADES_KEPT).toBe(false);
  });

  it('one button: the first tap opens the pretend trade for that name, kept as started from the goal card', () => {
    render(<GoalNextIdea idea={idea()} company="Top Co" price="US$118.40" twoTaps />);
    expect(within(part()).getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(within(part()).getByRole('button', { name: 'Try it with pretend money' }));
    expect(screen.getByRole('dialog').textContent).toBe('TOP from goal_card');
  });
});

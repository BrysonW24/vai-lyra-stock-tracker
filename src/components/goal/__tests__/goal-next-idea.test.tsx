/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/practice/PretendTradeSheet', () => ({ PretendTradeSheet: ({ symbol, cameFrom }: { symbol: string; cameFrom: string }) => <div role="dialog" aria-label="Try it with pretend money">{symbol} from {cameFrom}</div> }));
vi.mock('@/components/track-record/ScoreLabel', () => ({ ScoreLabel: () => <p data-testid="score-label">What the score is worth</p> }));
import { GoalNextIdea } from '@/components/goal/GoalNextIdea';
import { demoDashboardData } from '@/lib/demo-data';
import { GOAL_CARD_TRADES_KEPT, type GoalIdea } from '@/lib/goal-next-idea';

const signal = { ...demoDashboardData.signals[0]!, symbol: 'TOP', sample: false, close: 118.4, priceChange1d: 1.8 };
const idea = (extra: Partial<GoalIdea> = {}): GoalIdea => ({ signal, reasons: [{ short: 'Army contract, US$48m', long: 'Army contract worth US$48m' }], count: '41 of 58 strong setups rose above costs in 20 trading days', results: 'Results 27 Jan 2027', ...extra });
const risk = { fact: 'Its biggest fall in the past year was 23%, July to October.', from: 'US$96.40 on 14 July to US$74.20 on 9 Oct (Yahoo).' };
const part = () => screen.getByRole('region', { name: 'Next for your goal' });
afterEach(cleanup);

describe('the goal card’s one idea', () => {
  it('says what its count was made on and to which day, and nothing without a count', () => {
    const countFrom = 'Counted on Yahoo Finance prices, newest setup 1 Dec 2026';
    render(<GoalNextIdea idea={idea({ countFrom })} company="Top Co" price="US$118.40" risk={risk} twoTaps />);
    expect(part().textContent).toContain(countFrom);
    cleanup();
    render(<GoalNextIdea idea={idea({ count: null, countFrom })} company="Top Co" price="US$118.40" risk={risk} twoTaps />);
    expect(part().textContent).not.toContain('Yahoo Finance');
  });

  it('shows the name with its price, its reason, its count and its results day', () => {
    render(<GoalNextIdea idea={idea()} company="Top Co" price="US$118.40" risk={risk} twoTaps />);
    const text = part().textContent ?? '';
    expect(text).toContain('TOP');
    expect(text).toContain('US$118.40');
    expect(text).toContain('+1.8%');
    expect(text).toContain('Army contract, US$48m');
    expect([...part().querySelectorAll('[data-goal-next-facts] > span')].map((line) => line.textContent)).toEqual(['41 of 58 strong setups rose above costs in 20 trading days', 'Results 27 Jan 2027']);
    // The one line on what the score is worth is here too: a reader can hide Ones to watch, which has its own.
    expect(within(part()).getByTestId('score-label')).toBeTruthy();
    expect(text).toMatch(/No order is placed\.\s+Past results do not predict the next one\./);
    expect(within(part()).getByRole('link').getAttribute('href')).toBe('/tickers/TOP');
  });

  it('says what could go wrong, with its source, above the button', () => {
    render(<GoalNextIdea idea={idea()} company="Top Co" price="US$118.40" risk={risk} twoTaps />);
    const said = part().querySelector('[data-goal-next-risk]')!;
    expect(said.textContent).toBe(`What could go wrong${risk.fact}${risk.from}`);
    expect(said.compareDocumentPosition(within(part()).getByRole('button')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('is only one to watch once the goal is met', () => {
    render(<GoalNextIdea idea={idea()} company="Top Co" price="US$118.40" risk={risk} reached twoTaps />);
    expect(screen.getByRole('region', { name: 'One to watch' })).toBeTruthy();
    expect(screen.queryByText('Next for your goal')).toBeNull();
  });

  it('leaves out the line of facts when there is none, and writes only the facts it has', () => {
    render(<GoalNextIdea idea={idea({ count: null, results: null })} company="Top Co" price="US$118.40" risk={risk} twoTaps />);
    expect(part().querySelector('[data-goal-next-facts]')).toBeNull();
    expect(part().textContent).not.toMatch(/rose|Results \d/);
    cleanup();
    render(<GoalNextIdea idea={idea({ count: null })} company="Top Co" price="US$118.40" risk={risk} twoTaps />);
    expect(part().querySelector('[data-goal-next-facts]')?.textContent).toBe('Results 27 Jan 2027');
  });

  it('were a trade started here not able to be kept, the one action opens the stock page and no trade is offered here', () => {
    render(<GoalNextIdea idea={idea()} company="Top Co" price="US$118.40" risk={risk} twoTaps={false} />);
    expect(within(part()).queryByRole('button')).toBeNull();
    const open = within(part()).getByRole('link', { name: 'Open TOP to try it with pretend money' });
    expect(open.getAttribute('href')).toBe('/tickers/TOP');
    expect(part().textContent).toMatch(/No order is placed\./);
  });

  it('the switch is on now that migration 151 is applied: Home offers the trade in two taps', () => {
    expect(GOAL_CARD_TRADES_KEPT).toBe(true);
  });

  it('one button: the first tap opens the pretend trade for that name, kept as started from the goal card', () => {
    render(<GoalNextIdea idea={idea()} company="Top Co" price="US$118.40" risk={risk} twoTaps />);
    expect(within(part()).getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(within(part()).getByRole('button', { name: 'Try it with pretend money' }));
    expect(screen.getByRole('dialog').textContent).toBe('TOP from goal_card');
  });
});

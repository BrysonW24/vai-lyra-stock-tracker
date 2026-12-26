/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/practice/PretendTradeSheet', () => ({ PretendTradeSheet: ({ symbol, cameFrom }: { symbol: string; cameFrom: string }) => <div role="dialog" aria-label="Try it with pretend money">{symbol} from {cameFrom}</div> }));
vi.mock('@/components/track-record/ScoreLabel', () => ({ ScoreLabel: () => <p data-testid="score-label">What the score is worth</p> }));
import { GoalNextIdea } from '@/components/goal/GoalNextIdea';
import { GOAL_CARD_TRADES_KEPT } from '@/lib/goal-next-idea';
import type { LoopIdea } from '@/lib/loop/idea';
import type { CardIdea } from '@/lib/loop/read-idea';

const idea = (extra: Partial<LoopIdea> = {}): CardIdea => ({
  state: 'idea',
  idea: {
    symbol: 'TOP', company: 'Top Co', price: { value: 118.4, change: 1.8, currency: 'USD' }, priced: { source: 'Yahoo Finance', on: '2026-12-23' }, cost: 0.3,
    record: { rose: 41, of: 58, days: 20, moves: null, mark: 'too_early' }, reasons: ['3 insiders bought US$2.6M'], risks: ['Up 11% in 30 days'], cautions: ['Latest sales not checked'],
    sources: [{ about: 'Price', source: 'Yahoo Finance', on: '2026-12-23', close: true }, { about: 'Insiders', source: 'SEC Form 4', on: '2026-12-21' }], ...extra,
  },
});
const draw = (read: CardIdea, more: Partial<Parameters<typeof GoalNextIdea>[0]> = {}) => render(<GoalNextIdea read={read} trying={false} cannotTry={null} twoTaps {...more} />);
const part = () => screen.getByRole('region', { name: 'Next for your goal' });
afterEach(cleanup);

describe('the goal card’s one idea', () => {
  it('shows the name with its price and that price’s day, its reason and its count', () => {
    draw(idea());
    const text = part().textContent ?? '';
    for (const said of ['TOP', 'US$118.40', '+1.8% on 23 Dec', '3 insiders bought US$2.6M']) expect(text).toContain(said);
    expect([...part().querySelectorAll('[data-goal-next-facts] > span')].map((line) => line.textContent)).toEqual(['41 of 58 setups like this rose after costs in 20 trading days', 'Not yet shown to beat holding']);
    // The one line on what the score is worth is here too: a reader can hide Ones to watch, which has its own.
    expect(within(part()).getByTestId('score-label')).toBeTruthy();
    expect(text).toMatch(/No order is placed\.\s+Past results do not predict the next one\./);
    expect(within(part()).getByRole('link').getAttribute('href')).toBe('/tickers/TOP');
  });

  it('gives every figure its source and its day', () => {
    draw(idea());
    expect([...part().querySelectorAll('[data-goal-next-sources] > li')].map((line) => line.textContent)).toEqual(['Price: Yahoo Finance, 23 Dec close', 'Insiders: SEC Form 4, 21 Dec']);
  });

  it('says what could go wrong above the button', () => {
    draw(idea());
    const said = part().querySelector('[data-goal-next-risk]')!;
    expect(said.textContent).toBe('What could go wrongUp 11% in 30 daysLatest sales not checked');
    expect(said.compareDocumentPosition(within(part()).getByRole('button')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('leaves out the limit line for a record that held up, since the last line says it', () => {
    const read = idea();
    if (read.state !== 'idea' || !read.idea.record) throw new Error('the sample idea has a count');
    draw({ ...read, idea: { ...read.idea, record: { ...read.idea.record, mark: 'passed' } } });
    expect([...part().querySelectorAll('[data-goal-next-facts] > span')].map((line) => line.textContent)).toEqual(['41 of 58 setups like this rose after costs in 20 trading days']);
    expect(part().textContent!.match(/Past results do not predict/g)).toHaveLength(1);
  });

  it('is called Today\'s idea once the goal is met, as Test an idea calls it', () => {
    draw(idea(), { reached: true });
    expect(screen.getByRole('region', { name: "Today's idea" })).toBeTruthy();
    expect(screen.queryByText('Next for your goal')).toBeNull();
  });

  it('leaves out the count when there is none', () => {
    draw(idea({ record: null }));
    expect(part().querySelector('[data-goal-next-facts]')).toBeNull();
    expect(part().textContent).not.toMatch(/rose/);
  });

  it('were a trade started here not able to be kept, the one action opens the stock page and no trade is offered here', () => {
    draw(idea(), { twoTaps: false });
    expect(within(part()).queryByRole('button')).toBeNull();
    expect(within(part()).getByRole('link', { name: 'Open TOP to try it with pretend money' }).getAttribute('href')).toBe('/tickers/TOP');
  });

  it('the switch is on now that migration 151 is applied: Home offers the trade in two taps', () => {
    expect(GOAL_CARD_TRADES_KEPT).toBe(true);
  });

  it('one button: the first tap opens the pretend trade for that name, kept as started from the goal card', () => {
    draw(idea());
    expect(within(part()).getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(within(part()).getByRole('button', { name: 'Try it with pretend money' }));
    expect(screen.getByRole('dialog').textContent).toBe('TOP from goal_card');
  });

  it('keeps the same company once it is being tried, and leads to that trade', () => {
    draw(idea(), { trying: true });
    expect(part().textContent).toContain('TOP');
    expect(within(part()).queryByRole('button')).toBeNull();
    expect(within(part()).getByRole('link', { name: 'See your pretend trade in it' }).getAttribute('href')).toBe('/paper-bot');
  });

  it('offers no trade when the practice account could not be read, since it may be one already being tried', () => {
    draw(idea(), { trying: null });
    expect(part().textContent).toContain('Lyra could not check whether you are trying it already.');
    expect(within(part()).queryByRole('button', { name: 'Try it with pretend money' })).toBeNull();
    expect(within(part()).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('says why in place of the button when the order could only be refused', () => {
    draw(idea(), { cannotTry: { because: 'its price is old' } as Parameters<typeof GoalNextIdea>[0]['cannotTry'] });
    expect(within(part()).queryByRole('button')).toBeNull();
    expect(part().textContent).toContain('because its price is old');
  });
});

describe('a day without an idea', () => {
  const radar = () => within(part()).getByRole('link', { name: 'Open radar' }).getAttribute('href');

  it('says how many companies were checked, on which day’s prices, and the one way on', () => {
    draw({ state: 'none', lookedAt: 62, unchecked: 3, pricesOn: '2026-12-23' });
    for (const said of ['Nothing new worth a look today', '62 companies checked on prices from 23 Dec', '3 more could not be checked']) expect(part().textContent).toContain(said);
    expect(radar()).toBe('/radar');
  });

  it('says it is the weekend, not that nothing was found', () => {
    draw({ state: 'weekend' });
    expect(part().textContent).toContain('No new idea at the weekend');
    expect(part().textContent).not.toContain('Nothing new');
    expect(radar()).toBe('/radar');
  });

  it('says the idea could not be read, and offers to try again', () => {
    draw({ state: 'failed' });
    expect(part().textContent).toContain("Today's idea could not be read just now");
    expect(within(part()).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

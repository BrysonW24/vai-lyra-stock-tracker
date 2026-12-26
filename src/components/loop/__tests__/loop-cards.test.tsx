// @vitest-environment jsdom
/** The four cards of the Test an idea page, as goal-test-loop-b-v3.html draws them, in every honest state. */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LoopGoalCard, LoopIdeaCard, LoopPaidCard, LoopSteps, LoopTryingCard } from '@/components/loop/LoopCards';
import { LOOP_EXAMPLE_GOAL, LOOP_EXAMPLE_IDEA, LOOP_EXAMPLE_PAID, LOOP_EXAMPLE_TRYING } from '@/lib/loop/example';
import type { TodaysIdea } from '@/lib/loop/idea';

afterEach(cleanup);

const card = (name: string) => document.querySelector(`[data-loop-card="${name}"]`) as HTMLElement;
const words = (element: Element | null) => element?.textContent?.replace(/\u00a0/g, ' ') ?? '';
const tryIt = (symbol: string) => <button type="button">Try it with pretend money: {symbol}</button>;
/** What a card is made of, without its figures: each part under its head, by tag and look. A chart counts as one part. */
const shape = (element: Element) => [...element.querySelectorAll(':scope > div > *')].map((each) => `${each.tagName}.${each.getAttribute('class') ?? ''}`).join(' | ');

it('gives every row at a card\'s edge the same side margin as the figures under it', () => {
  render(<><LoopGoalCard goal={LOOP_EXAMPLE_GOAL.ahead} /><LoopIdeaCard read={LOOP_EXAMPLE_IDEA} trying={false} action={tryIt} /></>);
  const parts = [...document.querySelectorAll('[data-loop-card] > *')];
  expect(parts.length).toBeGreaterThan(4);
  for (const part of parts) expect(part.className.split(' '), part.className).toContain('px-[16px]');
});

describe('your goal', () => {
  it('is marked Real, with the gap, the day it was set and one bar against the path', () => {
    render(<LoopGoalCard goal={LOOP_EXAMPLE_GOAL.ahead} />);
    const goal = card('goal');
    expect(words(goal)).toContain('Real');
    expect(words(goal)).toContain('Ahead of your path');
    expect(words(goal)).toContain('A$2,300');
    expect(words(goal)).toContain('Since 23 Jun');
    expect(within(goal).getByRole('img', { name: /You have A\$41,800: your path says A\$39,500 by now/ })).toBeTruthy();
    expect(within(goal).getByRole('link').getAttribute('href')).toBe('/goal');
  });

  it("fills the bar in the goal page's blue, ahead or behind", () => {
    for (const goal of [LOOP_EXAMPLE_GOAL.ahead, LOOP_EXAMPLE_GOAL.behind]) {
      render(<LoopGoalCard goal={goal} />);
      expect(card('goal').querySelector('[data-range-fill="What you have"]')!.className).toContain('bg-blue');
      cleanup();
    }
  });

  it('draws behind exactly as it draws ahead', () => {
    const ahead = render(<LoopGoalCard goal={LOOP_EXAMPLE_GOAL.ahead} />);
    const aheadShape = shape(card('goal'));
    ahead.unmount();
    render(<LoopGoalCard goal={LOOP_EXAMPLE_GOAL.behind} />);
    expect(words(card('goal'))).toContain('Behind your path');
    expect(shape(card('goal'))).toBe(aheadShape);
  });

  it('offers to set a goal when there is none, and says so when it could not be read', () => {
    const none = render(<LoopGoalCard goal={{ state: 'none' }} />);
    expect(within(card('goal')).getByRole('link', { name: 'Set a goal' }).getAttribute('href')).toBe('/goal/set');
    none.unmount();
    render(<LoopGoalCard goal={{ state: 'unread' }} />);
    expect(within(card('goal')).getByRole('alert').textContent).toContain('Your goal could not be read just now.');
    expect(words(card('goal'))).not.toContain('Set a goal');
  });

  it('draws nothing for a visitor', () => {
    const { container } = render(<LoopGoalCard goal={{ state: 'signed_out' }} />);
    expect(container.innerHTML).toBe('');
  });
});

describe("today's idea", () => {
  it('shows the company, the count, all nine past setups worst to best, the reason, the risk and the one button', () => {
    render(<LoopIdeaCard read={LOOP_EXAMPLE_IDEA} trying={false} action={tryIt} />);
    const idea = card('idea');
    expect(words(idea)).toContain('VRT');
    expect(words(idea)).toContain('Vertiv');
    expect(words(idea)).toContain('US$118.40');
    // The move is the last session's, so it carries that session's day and never the word today.
    expect(words(idea)).toContain('+1.8% on 22 Dec');
    expect(words(idea)).not.toContain('today');
    expect(words(idea)).toContain('6 of 9 rose');
    expect(words(idea)).toContain('In 20 trading days');
    expect(within(idea).getByRole('img', { name: /The 9 past setups, worst to best: -18\.0%, .*\+20\.0%$/ })).toBeTruthy();
    expect(words(idea)).toContain('Not yet shown to beat holding');
    expect(words(idea)).toContain('3 insiders bought US$2.6M');
    expect(words(idea)).toContain('Up 11% in 30 days');
    expect(within(idea).getAllByRole('button')).toHaveLength(1);
    expect(within(idea).getByRole('button').textContent).toContain('VRT');
  });

  it('stands a setup that rose in green and hangs one that fell in red, as many green as the count says', () => {
    render(<LoopIdeaCard read={LOOP_EXAMPLE_IDEA} trying={false} action={tryIt} />);
    const columns = [...card('idea').querySelectorAll<HTMLElement>('[data-tone]')];
    expect(columns.map((column) => column.dataset.tone)).toEqual([...Array(3).fill('negative'), ...Array(6).fill('positive')]);
    // Never by colour alone: every fall starts at the line where every gain ends.
    const line = parseFloat(columns[0]!.style.top);
    for (const column of columns.slice(0, 3)) expect(parseFloat(column.style.top)).toBeCloseTo(line, 5);
    for (const column of columns.slice(3)) expect(parseFloat(column.style.top) + parseFloat(column.style.height)).toBeCloseTo(line, 5);
    expect(words(card('idea'))).not.toContain('Up, but not past its costs');
  });

  it('draws a setup that went up by less than its costs in grey, and says what grey means', () => {
    const { idea } = LOOP_EXAMPLE_IDEA as Extract<TodaysIdea, { state: 'idea' }>;
    render(<LoopIdeaCard read={{ state: 'idea', idea: { ...idea, cost: 0.3, record: { ...idea.record!, rose: 1, of: 3, moves: [-2, 0.2, 5] } } }} trying={false} action={tryIt} />);
    expect(words(card('idea'))).toContain('1 of 3 rose');
    expect([...card('idea').querySelectorAll<HTMLElement>('[data-tone]')].map((column) => column.dataset.tone)).toEqual(['negative', 'quiet', 'positive']);
    expect(words(card('idea'))).toContain('Up, but not past its costs');
  });

  it('has no line that tells the reader to buy', () => {
    render(<LoopIdeaCard read={LOOP_EXAMPLE_IDEA} trying={false} action={() => null} />);
    expect(words(card('idea'))).not.toMatch(/\b(buy now|you should|we recommend|worth buying|sell)\b/i);
  });

  it('adds a caution when the latest sales could not be checked', () => {
    const read: TodaysIdea = { state: 'idea', idea: { ...(LOOP_EXAMPLE_IDEA as Extract<TodaysIdea, { state: 'idea' }>).idea, cautions: ['Latest sales not checked'] } };
    render(<LoopIdeaCard read={read} trying={false} action={tryIt} />);
    expect(words(card('idea'))).toContain('Latest sales not checked');
  });

  it('says the count with no picture when the nine were not kept', () => {
    const read: TodaysIdea = { state: 'idea', idea: { ...(LOOP_EXAMPLE_IDEA as Extract<TodaysIdea, { state: 'idea' }>).idea, record: { rose: 6, of: 9, days: 20, moves: null, mark: 'not_passed' } } };
    render(<LoopIdeaCard read={read} trying={false} action={tryIt} />);
    expect(words(card('idea'))).toContain('6 of 9 rose');
    expect(words(card('idea'))).toContain('The score has not passed its market test');
    expect(within(card('idea')).queryByRole('img', { name: /past setups/ })).toBeNull();
  });

  it('says they are trying it once they have, and takes the button away', () => {
    render(<LoopIdeaCard read={LOOP_EXAMPLE_IDEA} trying action={tryIt} />);
    expect(words(card('idea'))).toContain('You are trying it');
    expect(within(card('idea')).queryByRole('button')).toBeNull();
  });

  it('says there is nothing new today, with a way on and no company', () => {
    render(<LoopIdeaCard read={{ state: 'none' }} trying={false} action={tryIt} />);
    expect(words(card('idea'))).toContain('Nothing new worth a look today');
    expect(within(card('idea')).getByRole('link', { name: 'Open radar' }).getAttribute('href')).toBe('/radar');
    expect(within(card('idea')).queryByRole('button')).toBeNull();
  });

  it('says so when it could not be read, and never shows a company then', () => {
    render(<LoopIdeaCard read={{ state: 'failed' }} trying={false} action={tryIt} />);
    expect(within(card('idea')).getByRole('alert').textContent).toContain("Today's idea could not be read just now.");
    expect(words(card('idea'))).not.toContain('Try it with pretend money');
  });
});

describe('trying now', () => {
  it('is marked Pretend, with a bar and the next check for each trade', () => {
    render(<LoopTryingCard state="ready" rows={LOOP_EXAMPLE_TRYING} />);
    const trying = card('trying');
    expect(words(trying)).toContain('Pretend');
    expect(words(trying)).toContain('AAPL');
    expect(words(trying)).toContain('Next 29 Dec');
    expect(words(trying)).toContain('MSFT');
    // A bar for each trade, each with its two marks, and one key for all of them.
    expect(within(trying).getAllByRole('img', { name: /of the way through its 60 trading days/ })).toHaveLength(2);
    expect(trying.querySelectorAll('[data-progress-tick]')).toHaveLength(4);
    expect(trying.querySelectorAll('[data-track-key]')).toHaveLength(1);
    expect(words(trying)).toContain('Days 5, 20');
    expect(within(trying).getAllByRole('link')[0].getAttribute('href')).toBe('/paper-bot');
  });

  it('leaves the key out when no row has a bar', () => {
    render(<LoopTryingCard state="ready" rows={[{ id: 'one', symbol: 'AAPL', nextOn: null, nextDays: 5, gone: null }]} />);
    expect(words(card('trying'))).toContain('Next check not dated');
    expect(card('trying').querySelector('[data-track-key]')).toBeNull();
  });

  it('says nothing yet with no trades, and says so when they could not be read', () => {
    const empty = render(<LoopTryingCard state="none" rows={[]} />);
    expect(words(card('trying'))).toContain('Nothing yet');
    empty.unmount();
    render(<LoopTryingCard state="failed" rows={[]} />);
    expect(within(card('trying')).getByRole('alert').textContent).toContain('Your pretend trades could not be read just now.');
    expect(words(card('trying'))).not.toContain('Nothing yet');
  });
});

describe('did it pay', () => {
  it('answers yes with what the pretend money became, the share against its fund, and the counts', () => {
    render(<LoopPaidCard state="ready" result={LOOP_EXAMPLE_PAID.yes} counts="2 ahead, 1 behind" />);
    const paid = card('paid');
    expect(words(paid)).toContain('Pretend');
    expect(words(paid)).toContain('Yes. TXN, US$1,900 became');
    expect(words(paid)).toContain('US$2,082');
    expect(words(paid)).toContain('TXN +9.6%');
    expect(words(paid)).toContain('Nasdaq-100 fund +6.3%');
    expect(words(paid)).toContain('2 ahead, 1 behind');
    expect(words(paid)).not.toMatch(/\d+% of (your )?trades/);
  });

  it('answers no at the same size, with every part a yes has', () => {
    const yes = render(<LoopPaidCard state="ready" result={LOOP_EXAMPLE_PAID.yes} counts="2 ahead, 1 behind" />);
    const yesShape = shape(card('paid'));
    yes.unmount();
    render(<LoopPaidCard state="ready" result={LOOP_EXAMPLE_PAID.no} counts="1 ahead, 2 behind" />);
    const paid = card('paid');
    expect(words(paid)).toContain('No. MSFT, US$2,000 became');
    expect(words(paid)).toContain('US$1,984');
    expect(words(paid)).toContain('MSFT -0.8%');
    expect(shape(paid)).toBe(yesShape);
  });

  it('answers a sold trade by its sale, with no amount the money never became', () => {
    render(<LoopPaidCard state="ready" result={LOOP_EXAMPLE_PAID.soldAtLoss} counts="2 ahead, 1 behind" />);
    const paid = card('paid');
    expect(words(paid)).toContain('No. TXN, sold 2 Oct');
    expect(words(paid)).toContain('-10.0%');
    expect(words(paid)).toContain('The share since you bought: +9.6% after 60 trading days');
    expect(words(paid)).not.toContain('became');
    expect(words(paid)).not.toContain('US$2,082');
    expect(words(paid)).not.toContain('Yes.');
  });

  it('says when the first answer comes before there is one, and is not drawn when the trades could not be read', () => {
    const first = render(<LoopPaidCard state="none" result={null} counts={null} />);
    expect(words(card('paid'))).toContain('First answer 5 trading days after you try');
    first.unmount();
    const { container } = render(<LoopPaidCard state="failed" result={null} counts={null} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('the four steps', () => {
  it('names all four and which have something in them, and draws an empty step faint', () => {
    render(<LoopSteps on={[true, true, false, false]} />);
    expect(screen.getByRole('img', { name: "Four steps: Your goal, Today's idea, Trying now, Did it pay?. With something in: Your goal, Today's idea" })).toBeTruthy();
    expect([...document.querySelectorAll('[data-loop-step]')].map((step) => step.getAttribute('data-loop-step'))).toEqual(['on', 'on', 'off', 'off']);
  });
});

it('a part that failed never hides the other three', () => {
  render(
    <>
      <LoopGoalCard goal={LOOP_EXAMPLE_GOAL.ahead} />
      <LoopIdeaCard read={{ state: 'failed' }} trying={false} action={tryIt} />
      <LoopTryingCard state="ready" rows={LOOP_EXAMPLE_TRYING} />
      <LoopPaidCard state="ready" result={LOOP_EXAMPLE_PAID.yes} counts="2 ahead, 1 behind" />
    </>,
  );
  expect(words(card('goal'))).toContain('A$2,300');
  expect(words(card('trying'))).toContain('AAPL');
  expect(words(card('paid'))).toContain('US$2,082');
});

describe('every figure has its source and its day, on its own card', () => {
  const sources = (name: string) => [...card(name).querySelectorAll('[data-loop-sources] li')].map((line) => line.textContent);

  it('names the price, the past setups and each tag apart, so a filing never reads as a price source', () => {
    render(<LoopIdeaCard read={LOOP_EXAMPLE_IDEA} trying={false} action={tryIt} />);
    expect(sources('idea')).toEqual(['Price: Yahoo Finance, 22 Dec close', "Setups like this: Lyra's Track Record, 22 Dec", 'Insiders: SEC Form 4, 18 Dec', 'Price move: Yahoo Finance, 22 Dec close']);
    expect(words(card('idea'))).toContain('In 20 trading days, after 0.3% costs');
  });

  it('names only the price while the idea is being tried, since that is the only figure left on the card', () => {
    render(<LoopIdeaCard read={LOOP_EXAMPLE_IDEA} trying action={tryIt} />);
    expect(sources('idea')).toEqual(['Price: Yahoo Finance, 22 Dec close']);
  });

  it('says where what you have comes from, with the day of the prices', () => {
    render(<LoopGoalCard goal={{ ...LOOP_EXAMPLE_GOAL.ahead, sources: [{ text: 'Holdings: Yahoo Finance prices', from: '2026-12-18', to: '2026-12-22' }, { text: 'Cash: the amount you saved' }] } as typeof LOOP_EXAMPLE_GOAL.ahead} />);
    expect(sources('goal')).toEqual(['Holdings: Yahoo Finance prices, 18 Dec to 22 Dec', 'Cash: the amount you saved']);
  });

  it('says where a result comes from, the day of its last check, and the day the count is counted to', () => {
    render(<LoopPaidCard state="ready" result={LOOP_EXAMPLE_PAID.no} counts="1 ahead, 2 behind" countsTo="2026-12-22" />);
    expect(sources('paid')).toEqual(['Prices: Yahoo Finance, close of 22 Dec', 'Before dividends and fees']);
    expect(words(card('paid'))).toContain('Your trades against the fund, to 22 Dec');
  });

  it('names no close after a sale that no check has come since', () => {
    render(<LoopPaidCard state="ready" result={{ ...LOOP_EXAMPLE_PAID.soldAtLoss, to: '2026-09-29', sold: { on: '2026-10-02', pct: -10 } }} counts={null} />);
    expect(sources('paid')).toEqual(['Prices: Yahoo Finance', 'Before dividends and fees']);
  });
});

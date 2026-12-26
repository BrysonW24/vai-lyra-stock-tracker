// @vitest-environment jsdom
/** "Ask about this" on the cards: which question each asks, who it is offered to, and how it reaches Ask. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AskAbout } from '@/components/chat/AskAbout';
import { askComingUp, askNamesYouWatch, askOnesToWatch, askPastLimit, askStock, askWhatMoved, askYourDay } from '@/components/chat/card-questions';
import { WhyOneToWatch } from '@/components/tickers/WhyOneToWatch';
import { demoDashboardData } from '@/lib/demo-data';
import type { CardAsk } from '@/lib/launcher-events';

const sent = vi.hoisted(() => vi.fn());
vi.mock('@/lib/launcher-events', async (original) => ({ ...(await original<typeof import('@/lib/launcher-events')>()), openLauncher: sent }));
afterEach(() => { cleanup(); sent.mockClear(); });

type Page = Parameters<typeof askWhatMoved>[0];
const account: Page = { mode: 'supabase' };
const visitor: Page = { mode: 'supabase', lookAround: true };
const solo: Page = { mode: 'solo' };
const demo: Page = { mode: 'demo' };
const push = (symbol: string, money: number) => ({ symbol, money }) as Parameters<typeof askYourDay>[2][number];
const today = () => 'today';

describe('the question on each card', () => {
  it('asks what the card is about, by name where there is one', () => {
    expect(askOnesToWatch(account, 'NWR')?.question).toBe('Why is NWR on this list?');
    expect(askWhatMoved(account)?.question).toBe('What moved the market today?');
    expect(askNamesYouWatch(account)?.question).toBe('What changed on my watchlist?');
    expect(askComingUp(account)?.question).toBe('What is on the calendar this week?');
  });

  it('asks about results only when dated results are held, the reasons only when there are some, and otherwise what is on record', () => {
    expect(askStock(account, 'NWR', { results: true, reasons: false })?.question).toBe('What changed since its last results?');
    expect(askStock(account, 'NWR', { results: false, reasons: true })?.question).toBe('Why is NWR one to watch?');
    expect(askStock(account, 'NWR', { results: false, reasons: false })).toEqual({ card: 'NWR', question: 'What does Lyra have on record for NWR?', about: 'NWR' });
    expect(askStock(demo, 'NWR', { results: false, reasons: false })).toBeNull();
  });

  it('asks about the holding that moved the day most, whichever way it went', () => {
    expect(askYourDay(account, 'Your day', [push('AAA', 40), push('BBB', -115)], today)?.question).toBe('Why did BBB move today?');
    expect(askYourDay(account, 'Your day', [push('AAA', 40)], () => 'on Friday')?.question).toBe('Why did AAA move on Friday?');
  });

  it('asks a holding past the limit for its two figures, and never what to do with it', () => {
    expect(askPastLimit(account, 'AAA')).toEqual({ card: 'Past your limit', question: 'How much of my portfolio is AAA, and what limit did I set?', about: 'AAA' });
  });

  it('asks nothing about a flat day, or a name whose move Ask is not given', () => {
    expect(askYourDay(account, 'Your day', [push('AAA', 0)], today)).toBeNull();
    expect(askYourDay(account, 'Your day', [push('AAA', 40)], () => null)).toBeNull();
    expect(askYourDay(account, 'Your day', [], today)).toBeNull();
  });
});

describe('who it is offered to', () => {
  it('is never offered on example data', () => {
    const asks = [askOnesToWatch(demo, 'NWR'), askWhatMoved(demo), askNamesYouWatch(demo), askComingUp(demo), askStock(demo, 'NWR', { results: true, reasons: true }), askYourDay(demo, 'Your day', [push('AAA', 40)], today), askPastLimit(demo, 'AAA')];
    expect(asks).toEqual(asks.map(() => null));
  });

  it("asks about a reader's own names only for a signed-in account", () => {
    for (const page of [visitor, solo]) {
      expect(askNamesYouWatch(page)).toBeNull();
      expect(askPastLimit(page, 'AAA')).toBeNull();
      expect(askYourDay(page, 'Your day', [push('AAA', 40)], today)).toBeNull();
      expect(askWhatMoved(page)).not.toBeNull();
    }
  });
});

describe('the row', () => {
  it('hands Ask the question, the card and the name, and is not a link', () => {
    const ask = askOnesToWatch(account, 'NWR') as CardAsk;
    render(<AskAbout ask={ask} />);
    fireEvent.click(screen.getByRole('button', { name: /Ask about this.*Why is NWR on this list\?/ }));
    expect(sent).toHaveBeenCalledExactlyOnceWith('chat', ask);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('draws nothing with no question', () => {
    expect(render(<AskAbout ask={null} />).container.innerHTML).toBe('');
  });

  it('is the last row of Why it is one to watch', () => {
    const signal = { ...demoDashboardData.signals[0]!, symbol: 'NWR', sample: undefined };
    render(<WhyOneToWatch signal={signal} mode="supabase" ask={<AskAbout ask={askStock(account, 'NWR', { results: true, reasons: false })} />} />);
    const rows = screen.getAllByRole('listitem');
    expect(within(rows.at(-1)!).getByText('What changed since its last results?')).toBeTruthy();
  });
});

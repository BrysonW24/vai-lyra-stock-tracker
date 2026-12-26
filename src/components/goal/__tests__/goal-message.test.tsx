// @vitest-environment jsdom
/** One goal message as a page, as goal-message-b-v3.html draws frames 2 and 2b, in every honest state. */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { IdeaMessage, PastMessages, PlainMessage } from '@/components/goal/GoalMessage';
import { EXAMPLE_BARE, EXAMPLE_BARE_PICTURES, EXAMPLE_FULL, EXAMPLE_NO_PRICE, EXAMPLE_PAST, EXAMPLE_PICTURES, EXAMPLE_UNREAD } from '@/lib/goal-messages/example';
import type { MessagePictures } from '@/lib/goal-messages/read';

afterEach(cleanup);

const words = (element: Element | null = document.body) => element?.textContent?.replace(/\u00a0/g, ' ') ?? '';
const card = (name: string) => document.querySelector(`[data-goal-message="${name}"]`) as HTMLElement;
const open = (idea = EXAMPLE_FULL, pictures: MessagePictures = EXAMPLE_PICTURES) =>
  render(<IdeaMessage idea={idea} pictures={pictures} action={(symbol) => <button type="button">Try it with pretend money: {symbol}</button>} />);

describe('a goal message with a company', () => {
  it('gives the price for the day it was said, and never as today', () => {
    open();
    expect(words(card('idea'))).toContain('US$512.30');
    expect(words(card('idea'))).toContain('+2.1% on 21 Dec');
    expect(words()).not.toMatch(/today/i);
    expect(words()).toContain('Prices: Yahoo Finance, Mon 21 Dec close');
  });

  it('keeps a price whose currency is not known, and says so under it', () => {
    open({ ...EXAMPLE_FULL, price: '118.40 (currency not known)' });
    expect(screen.getByText('118.40')).toBeTruthy();
    expect(words(card('idea'))).toContain('Price: currency not known');
    expect(words(card('idea'))).toContain('+2.1% on 21 Dec');
  });

  it('draws the two companies together, the past setups, the run and what came after', () => {
    open();
    expect(words(card('idea'))).toContain('91 of 126 days');
    expect(words(card('idea'))).toContain('Same industry, and you watched QLGT');
    expect(within(card('idea')).getByRole('img', { name: 'HLSX +24% and QLGT +13% from 22 June to 21 Dec' })).toBeTruthy();
    expect(words(card('evidence'))).toContain('6 of 9 rose');
    expect(words(card('evidence'))).toContain('Not yet shown to beat simply holding');
    expect(words(card('evidence'))).toContain('2 insiders bought');
    expect(words(card('risks'))).toContain('+14%');
    expect(within(card('since')).getByRole('img', { name: '+4.2% from 21 Dec to 4 Jan' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try it with pretend money: HLSX' })).toBeTruthy();
  });

  it('keeps every word when nothing can be drawn', () => {
    open(EXAMPLE_BARE, EXAMPLE_BARE_PICTURES);
    expect(words(card('idea'))).toContain('Same industry as Pellworth Precision Instruments Group, which you held');
    expect(words(card('evidence'))).toContain('123 of 212 rose');
    expect(words(card('evidence'))).toContain('Sales for the quarter to 31 Oct up 14% on a year before');
    // With no bars to show it, the worst setup is said.
    expect(words(card('risks'))).toContain('The worst of those 212 fell 21%');
    expect(words(card('risks'))).toContain('Lyra could not check its latest sales');
    expect(words(card('risks'))).toContain('it could keep falling');
  });

  it('gives a fall since the message the same card as a rise', () => {
    const shape = () => [...card('since').querySelectorAll('*')].filter((each) => !each.closest('svg')).map((each) => each.tagName).slice(0, 6);
    const rise = open();
    const rose = shape();
    rise.unmount();
    open(EXAMPLE_BARE, EXAMPLE_BARE_PICTURES);
    expect(words(card('since'))).toContain('-11%');
    expect(shape()).toEqual(rose);
  });

  it('says when no day has closed since, and when the prices could not be read', () => {
    const waiting = open(EXAMPLE_FULL, { ...EXAMPLE_PICTURES, became: { state: 'none_yet' } });
    expect(words(card('since'))).toContain('No market day has closed since the 21 Dec close yet.');
    waiting.unmount();
    open(EXAMPLE_FULL, { ...EXAMPLE_PICTURES, became: { state: 'unknown' } });
    expect(words(card('since'))).toContain('could not be read');
    expect(words(card('since'))).not.toMatch(/\d%/);
  });
});

describe('a company the message gave no price for', () => {
  const none = { became: { state: 'no_price' }, peer: null, bars: null, run: null } as const;

  it('says so, names no close to count from, and blames no failed read', () => {
    open(EXAMPLE_NO_PRICE, none);
    expect(words(card('since'))).toBe('Since this messageThe message gave no closing price to count from.');
    expect(words(card('idea'))).not.toMatch(/\$|%/);
    // The run is the one figure here from closing prices.
    expect(words()).toContain('Prices: Yahoo Finance, Mon 21 Dec close');
    cleanup();
    render(<PastMessages rows={[{ message: { day: '2026-12-22', said: { kind: 'idea', idea: EXAMPLE_NO_PRICE } }, became: none.became }]} />);
    expect(words(screen.getByRole('listitem'))).toContain('no price given');
  });

  it('keeps under a score how it is worked out', () => {
    open(EXAMPLE_NO_PRICE, none);
    expect(words(card('evidence'))).toContain('Lyra score 78 of 100');
    expect(words(card('evidence'))).toContain('Scores here are from hourly prices.');
    cleanup();
    open();
    expect(words()).not.toContain('hourly');
  });
});

describe('the other messages', () => {
  it('open by their day, with no company in the address, each with what became of it', () => {
    render(<PastMessages rows={EXAMPLE_PAST} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(EXAMPLE_PAST.length);
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(EXAMPLE_PAST.map(({ message }) => `/goal/message?day=${message.day}`));
    expect(words(rows[0]!)).toContain('+4.2%');
    expect(words(rows[0]!)).toContain('since 21 Dec');
    expect(words(rows[1]!)).toContain('No company that day');
    expect(words(rows[2]!)).toContain('Could not look that day');
    expect(words(rows[3]!)).toContain('-11%');
    expect(words(rows[4]!)).toContain('Not known');
  });

  it('are left out when there are none', () => {
    render(<PastMessages rows={[]} />);
    expect(words()).toBe('');
  });
});

it('says a day Lyra could not look as that, and keeps the rest of the message', () => {
  render(<PlainMessage kind="unread" lines={EXAMPLE_UNREAD} />);
  expect(screen.getByRole('alert').textContent).toContain('Lyra could not look for a company that day.');
  expect(words(card('words'))).toContain('A$1,700 ahead of your path');
  expect(words()).not.toMatch(/today/i);
});

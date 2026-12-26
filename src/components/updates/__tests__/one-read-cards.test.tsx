// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Fact, Story } from '@/lib/market-story/types';
import type { NameQuote } from '@/lib/updates/your-names';
import { StoryOutlines, StoryPartsView, publishedWords } from '../StoryParts';
import { YourNames } from '../YourNames';

afterEach(cleanup);

const quote = (company: string, price: string, move: number): NameQuote => ({ company, price, move, moveText: `${move > 0 ? '+' : ''}${move}% today` });
const quotes = { AVGO: quote('Broadcom', 'US$412.30', 8.7), ADBE: quote('Adobe', 'US$431.10', 0.6), CRWV: quote('CoreWeave', 'US$92.10', -7.2) };
const closes = (from: number, to: number) => [{ day: '2026-11-23', close: from }, { day: '2026-12-08', close: (from + to) / 2 }, { day: '2026-12-23', close: to }];
const card = () => screen.getByRole('region', { name: 'Your names' });

describe('Your names on Updates', () => {
  it('lists an account’s names with price and move, the count taken from the rows, a watched name marked Watching', () => {
    render(<YourNames book="account" held={['AVGO', 'CRWV']} watched={['ADBE']} quotes={quotes} lines={{ AVGO: closes(380, 412.3) }} />);
    const row = (symbol: string) => within(card()).getByText(symbol).closest('li')?.textContent ?? '';
    const order = [...new Set([...card().querySelectorAll('a[href^="/tickers/"]')].map((link) => link.getAttribute('href')))];
    expect(order).toEqual(['/tickers/AVGO', '/tickers/CRWV', '/tickers/ADBE']);
    expect(row('AVGO')).toContain('Broadcom');
    expect(row('AVGO')).toContain('US$412.30');
    expect(row('AVGO')).toContain('+8.7% today');
    expect(row('ADBE')).toContain('Watching');
    expect(row('ADBE')).not.toContain('Adobe');
    expect(card().textContent).toContain('2 up · 1 down');
    // One line is drawn, so its span is named.
    expect(card().textContent).toContain('lines show 30 days');
    expect(within(card()).getByText('AVGO').closest('a')?.getAttribute('href')).toBe('/tickers/AVGO');
  });

  it('does not name a span when no line is drawn', () => {
    render(<YourNames book="account" held={['AVGO']} watched={[]} quotes={quotes} />);
    expect(card().textContent).toContain('1 up · 0 down');
    expect(card().textContent).not.toContain('lines show');
  });

  it('keeps a line\'s space in each row while the lines are read', () => {
    render(<YourNames book="account" held={['AVGO', 'CRWV']} watched={[]} quotes={quotes} pending />);
    expect(card().querySelectorAll('[data-outline]')).toHaveLength(2);
    expect(card().textContent).toContain('1 up · 1 down');
  });

  it('is one row to add a name when there are none', () => {
    render(<YourNames book="account" held={[]} watched={[]} quotes={quotes} />);
    expect(card().textContent).toContain('Add a holding or a watched name');
    expect(within(card()).getByText('Add a name').closest('a')?.getAttribute('href')).toBe('/watchlist');
  });

  it('says no price was read, and still opens the book, when the scan prices none of the names', () => {
    render(<YourNames book="account" held={['ZZZZ']} watched={[]} quotes={quotes} />);
    expect(card().textContent).toContain('No price was read for your names at this close.');
    expect(within(card()).getByText('All your names').closest('a')?.getAttribute('href')).toBe('/portfolio');
    expect(card().textContent).not.toContain('Add a name');
  });
});

const fact = (over: Partial<Fact> & Pick<Fact, 'id' | 'beat' | 'text'>): Fact => ({
  kind: 'catalyst', values: {}, observedAt: '', source: { name: 'Company calendar', url: null }, symbols: [], ...over,
});
const story = (agree: Fact[], next: Fact[]): Story => ({
  generatedAt: '2026-12-23T11:03:00Z', timeZone: 'Australia/Sydney', sources: [], sourceCount: 0, notes: [], enough: true,
  beats: [
    { beat: 'agree', facts: agree, emptyNote: 'No names or themes where several independent sources agree yet.' },
    { beat: 'next', facts: next, emptyNote: 'Nothing dated yet.' },
  ],
});

describe('where sources agree and what is next', () => {
  it('names every source behind a line they agree on, and each date with who gave it', () => {
    const agreed = fact({
      id: 'x1', beat: 'agree', kind: 'crossover', text: 'Weaker cloud orders',
      source: { name: 'Sample Wire', url: 'https://example.org/a' },
      moreSources: [{ name: 'SEC filing', url: 'https://example.org/b' }, { name: 'Company release', url: 'https://example.org/c' }],
    });
    const results = fact({ id: 'n1', beat: 'next', text: 'NVIDIA reports results', values: { date: '2026-12-30', daysUntil: 6 }, symbols: ['NVDA'] });
    render(<StoryPartsView story={story([agreed], [results])} today="2026-12-24" />);
    const agree = screen.getByRole('region', { name: 'Where sources agree' });
    expect(agree.textContent).toContain('Weaker cloud orders');
    expect(agree.textContent).toContain('Sample Wire, SEC filing, Company release');
    const next = screen.getByRole('region', { name: 'What is next' });
    expect(next.textContent).toContain('The next two weeks');
    expect(next.textContent).toContain('NVIDIA reports results');
    expect(next.textContent).toContain('Wed 30 Dec · Company calendar');
    // The line runs from today to two weeks out.
    expect(next.textContent).toContain('Today');
    expect(next.textContent).toContain('Thu 7 Jan');
    // One date is one dot: the first date takes the first colour and is still drawn.
    expect(next.querySelectorAll('[data-date-dot]')).toHaveLength(1);
    expect(screen.getByText('See each source').closest('a')?.getAttribute('href')).toBe('/story');
  });

  it('says the day a reported line was published, beside who published it', () => {
    // 21:30 UTC on Tuesday is Wednesday morning in Sydney, the story's zone.
    const reported = fact({
      id: 'w1', beat: 'agree', kind: 'world_event', text: '2 independent sources reported: “Sample chip maker cuts its outlook”.',
      source: { name: 'Sample Wire', url: 'https://example.org/a', publishedAt: '2026-12-22T21:30:00Z' },
      moreSources: [{ name: 'Sample Post', url: 'https://example.org/b', publishedAt: '2026-12-22T23:10:00Z' }],
    });
    const noDay = fact({ id: 'x1', beat: 'agree', kind: 'crossover', text: 'Weaker cloud orders', source: { name: 'Sample Wire', url: 'https://example.org/a', readAt: '2026-12-22T23:30:00Z' } });
    render(<StoryPartsView story={story([reported, noDay], [])} today="2026-12-24" />);
    const rows = [...screen.getByRole('region', { name: 'Where sources agree' }).querySelectorAll('li')].map((row) => row.textContent);
    expect(rows[0]).toContain('Sample Wire, Sample Post · published Wed 23 Dec');
    // A line whose sources carry no published time says the day it was read, never that it was published.
    expect(rows[1]).toContain('Sample Wire · read Wed 23 Dec');
    expect(rows[1]).not.toContain('published');
  });

  it('gives the first and last day when the sources published on different days, in the zone it is given', () => {
    const over = (first: string, second: string) => fact({ id: 'p1', beat: 'agree', text: 'A reported line', source: { name: 'A', url: null, publishedAt: first }, moreSources: [{ name: 'B', url: null, publishedAt: second }] });
    expect(publishedWords(over('2026-12-22T23:10:00Z', '2026-12-21T02:00:00Z'), 'Australia/Sydney')).toBe('published Mon 21 Dec to Wed 23 Dec');
    expect(publishedWords(over('2026-12-22T23:10:00Z', '2026-12-22T21:30:00Z'), 'America/New_York')).toBe('published Tue 22 Dec');
    // A time that cannot be read is left out, never guessed.
    expect(publishedWords(over('not a time', '2026-12-22T21:30:00Z'), 'America/New_York')).toBe('published Tue 22 Dec');
    expect(publishedWords(fact({ id: 'p2', beat: 'agree', text: 'A line with no published time' }), 'Australia/Sydney')).toBe('');
  });

  it('holds both cards in outline while the facts are read', () => {
    render(<StoryOutlines />);
    expect(screen.getByRole('region', { name: 'Where sources agree' }).querySelectorAll('[data-outline]').length).toBeGreaterThan(0);
    const next = screen.getByRole('region', { name: 'What is next' });
    expect(next.textContent).toBe('What is nextThe next two weeks');
    // The line of dates and one row.
    expect(next.querySelectorAll('li[aria-hidden]')).toHaveLength(2);
  });

  it('says so when no sources agree and nothing is dated, never a guess', () => {
    render(<StoryPartsView story={story([], [])} today="2026-12-24" />);
    expect(screen.getByRole('region', { name: 'Where sources agree' }).textContent).toContain('No names or themes where several independent sources agree yet.');
    const next = screen.getByRole('region', { name: 'What is next' });
    expect(next.textContent).toContain('Nothing dated in the next two weeks for your names.');
    expect(next.textContent).not.toContain('Today');
  });
});

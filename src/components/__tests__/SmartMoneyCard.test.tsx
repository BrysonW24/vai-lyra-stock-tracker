// @vitest-environment jsdom
/** The card must say whether its rows are examples or extracted from news. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SmartMoneyCard } from '@/components/SmartMoneyCard';
import { SMART_MONEY as ALL_ROWS, isExampleRow } from '@/lib/smart-money';

// The card's sample mode shows the unchecked rows only: a checked row is not an example.
const SMART_MONEY = ALL_ROWS.filter(isExampleRow);

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

afterEach(cleanup);

describe('SmartMoneyCard', () => {
  it('marks the built-in rows as a sample when no feed is configured', () => {
    render(<SmartMoneyCard />);
    expect(screen.getByText('Sample')).toBeTruthy();
    expect(screen.getByText(/^These rows are examples/)).toBeTruthy();
    expect(screen.queryByText('From the latest headlines')).toBeNull();
  });

  it('puts an Example mark on every sample row and shows no age beside an invented catalyst', () => {
    const { container } = render(<SmartMoneyCard />);
    // Ten rows show first, and every one is marked; Show older brings the rest, and they are all marked too.
    expect(container.querySelectorAll('[data-example-mark]').length).toBe(Math.min(10, SMART_MONEY.length));
    if (SMART_MONEY.length > 10) fireEvent.click(screen.getByRole('button', { name: 'Show older' }));
    expect(container.querySelectorAll('[data-example-mark]').length).toBe(SMART_MONEY.length);
    expect(screen.queryByText(/ago$/)).toBeNull();
  });

  it('marks nothing as an example on live rows', () => {
    const { container } = render(<SmartMoneyCard items={SMART_MONEY.slice(0, 1)} live />);
    expect(container.querySelectorAll('[data-example-mark]').length).toBe(0);
  });

  it('says to open a row only when there are rows', () => {
    const { rerender } = render(<SmartMoneyCard items={SMART_MONEY.slice(0, 1)} live />);
    expect(screen.getByText(/^Open a row to check the Finnhub source/)).toBeTruthy();
    rerender(<SmartMoneyCard items={[]} live />);
    expect(screen.queryByText(/Open a row/)).toBeNull();
    rerender(<SmartMoneyCard items={[]} />);
    expect(screen.queryByText(/^These rows are examples/)).toBeNull();
  });

  it('drops the sample badge for live rows', () => {
    render(<SmartMoneyCard items={SMART_MONEY.slice(0, 1)} live />);
    expect(screen.getByText('From the latest headlines')).toBeTruthy();
    expect(screen.queryByText('Sample')).toBeNull();
  });

  it('opens the tapped name with its source and a link to that ticker', async () => {
    const item = SMART_MONEY[1];
    render(<SmartMoneyCard />);
    // Newest first can put this row past the first ten: Show older brings it.
    const older = screen.queryByRole('button', { name: 'Show older' });
    if (older) fireEvent.click(older);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(item.company) }));
    // Text queries: jsdom throws computing styles for a role query once the drawer is open.
    expect((await screen.findByText('Source')).closest('li')!.textContent).toBe('SourceExample');
    expect(screen.getByText(`Open ${item.ticker}`).closest('a')?.getAttribute('href')).toBe(`/tickers/${item.ticker}`);
  });
});

const open = (live: boolean) => {
  render(<SmartMoneyCard items={SMART_MONEY.slice(0, 1)} live={live} />);
  fireEvent.click(screen.getByRole('button', { name: new RegExp(SMART_MONEY[0].ticker) }));
};

describe('the smart money drawer disclaimer', () => {
  it('does not call a live row a sample', () => {
    open(true);
    expect(screen.getByText('Research only, not financial advice.')).toBeTruthy();
    expect(document.body.textContent).not.toContain('Example row');
  });

  it('says a sample row is a sample', () => {
    open(false);
    expect(screen.getByText(/Example row: .* Research only, not financial advice\./)).toBeTruthy();
  });
});

it('offers personal matches on sourced rows only', () => {
  const book = { mode: 'account' as const, symbols: ['NOTINTHEREAD'] };
  const { rerender } = render(<SmartMoneyCard items={SMART_MONEY} book={book} />);
  expect(screen.queryByRole('button', { name: 'Your names' })).toBeNull();
  rerender(<SmartMoneyCard items={SMART_MONEY} book={book} live />);
  fireEvent.click(screen.getByRole('button', { name: 'Your names' }));
  expect(screen.getByRole('status').textContent).toMatch(/No backing events/);
  fireEvent.click(screen.getByRole('button', { name: 'All' }));
  expect(screen.queryByText(/No backing events/)).toBeNull();
});

describe('SmartMoneyCard - page length and the empty read', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ ...SMART_MONEY[0], ticker: `T${i}`, company: `Co ${i}`, catalyst: `Deal ${i}` }));

  it('opens on ten events and Show older brings the rest', () => {
    render(<SmartMoneyCard items={many} live />);
    expect(screen.getByText('Deal 9')).toBeTruthy();
    expect(screen.queryByText('Deal 10')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show older' }));
    expect(screen.getByText('Deal 11')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show older' })).toBeNull();
  });

  it('says nothing was found when the read had no events', () => {
    render(<SmartMoneyCard items={[]} live />);
    expect(screen.getByText('Nothing found')).toBeTruthy();
  });
  it('counts an exact repeat once and puts the newest event first', () => {
    const base = SMART_MONEY[0];
    const old = { ...base, catalyst: 'Older deal', date: '2026-11-01T00:00:00Z' };
    const fresh = { ...base, ticker: 'NEWW', company: 'New Co', catalyst: 'Fresh deal', date: '2026-12-10T00:00:00Z' };
    const { container } = render(<SmartMoneyCard items={[old, fresh, { ...old }, { ...fresh }]} live />);
    expect(screen.getByText('2')).toBeTruthy();
    const order = [...container.querySelectorAll('button')].map((b) => b.textContent ?? '').filter((t) => /deal/.test(t));
    expect(order[0]).toContain('Fresh deal');
    expect(order[1]).toContain('Older deal');
    expect(order).toHaveLength(2);
  });
});

describe('SmartMoneyCard as explore-smart-money.html draws it', () => {
  const event = {
    ...SMART_MONEY[0]!, ticker: 'RKLB', company: 'Rocket Lab', backer: 'government' as const, backerName: 'NASA', catalyst: 'Launch contract, 10 missions',
    date: '2026-12-10T20:00:00Z', source: 'Example Newswire', url: 'https://example.com/rklb', headline: 'Rocket Lab wins NASA launch award',
  };
  /** What a reader reads: the kit keeps a sentence's last words together with a non-breaking space. */
  const wordsOf = (el: Element) => el.textContent!.replace(/\s+/g, ' ');
  const openEvent = (props: Partial<Parameters<typeof SmartMoneyCard>[0]> = {}) => {
    render(<SmartMoneyCard items={[event]} live {...props} />);
    fireEvent.click(within(document.querySelector('ul[aria-label="Backing events"]') as HTMLElement).getByText(event.catalyst));
    return document.querySelector('[role="dialog"]') as HTMLElement;
  };

  it('ends each live row on its backer and the day in Sydney, with the company and its group under the event', () => {
    render(<SmartMoneyCard items={[event]} live groups={{ RKLB: 'Semiconductors' }} />);
    const row = document.querySelector('ul[aria-label="Backing events"] > li')!;
    expect(row.textContent).toContain('RKLB · Rocket Lab · Semiconductors');
    // 8pm on 10 Dec in UTC is 7am on 11 Dec in Sydney.
    expect(row.textContent).toMatch(/NASA11 Dec$/);
  });

  it('opens an event on the event itself, then its backer, day, score and the headline it came from', () => {
    const sheet = openEvent({ scores: { RKLB: 82.4 } });
    const text = wordsOf(sheet);
    const order = [event.catalyst, 'RKLB · Rocket Lab', 'Backer', 'Surfaced', 'Score at last scan', 'Source headline', event.headline, 'Open the headline', 'Open RKLB'].map((part) => text.indexOf(part));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(text).toContain('NASA');
    expect(text).toContain('Score at last scan82');
    expect(text).toContain('The title above is an AI summary of this headline.');
  });

  it('puts no ticker address on the page until an event is opened, so none is sent ahead of a tap', () => {
    render(<SmartMoneyCard items={[event, { ...event, ticker: 'IONQ', company: 'IonQ', catalyst: 'Cloud partnership' }]} live />);
    const tickerLinks = () => [...document.querySelectorAll('a[href^="/tickers/"]')].map((a) => a.getAttribute('href'));
    expect(tickerLinks()).toEqual([]);
    fireEvent.click(screen.getByText(event.catalyst));
    expect(tickerLinks()).toEqual(['/tickers/RKLB']);
  });

  it('gives the close the score counts to, only where the scan kept one for that name', () => {
    expect(wordsOf(openEvent({ scores: { RKLB: 82 }, scoredDays: { RKLB: '2026-12-11' } }))).toContain('Score at last scan82At the Fri 11 Dec close');
    cleanup();
    expect(wordsOf(openEvent({ scores: { RKLB: 82 }, scoredDays: { IONQ: '2026-12-11' } }))).not.toContain('close');
  });

  it('leaves the score out when Lyra does not score the name, never a 0', () => {
    expect(openEvent().textContent).not.toContain('Score at last scan');
  });

  it('makes the headline the one gradient button, out to the source', () => {
    const sheet = openEvent();
    const gradients = sheet.querySelectorAll('[class*="lyra-brand-gradient"]');
    expect(gradients).toHaveLength(1);
    expect(gradients[0]!.textContent).toBe('Open the headline');
    expect(gradients[0]!.getAttribute('href')).toBe(event.url);
    expect(gradients[0]!.getAttribute('target')).toBe('_blank');
  });

  it('never links a stored address that is not a web address, and Open leads instead', () => {
    const sheet = openEvent({ items: [{ ...event, url: 'javascript:alert(1)' }] });
    expect([...sheet.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/tickers/RKLB']);
    expect(sheet.textContent).not.toContain('Open the headline');
  });

  it('says when it read the headlines, if nothing was found', () => {
    render(<SmartMoneyCard items={[]} live readClock="5:34pm" />);
    expect(wordsOf(screen.getByRole('status'))).toContain('Lyra read the latest headlines at 5:34pm Sydney time and found no small-cap backing events.');
  });
});

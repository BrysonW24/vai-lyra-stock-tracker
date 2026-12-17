// @vitest-environment jsdom
/** The card must say whether its rows are examples or extracted from news. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SmartMoneyCard } from '@/components/SmartMoneyCard';
import { SMART_MONEY } from '@/lib/smart-money';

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
    expect(await screen.findByText('Example', { selector: 'span.text-right' })).toBeTruthy();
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

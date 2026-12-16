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
    expect(screen.queryByText('As of last scan')).toBeNull();
  });

  it('puts an Example mark on every sample row and shows no age beside an invented catalyst', () => {
    const { container } = render(<SmartMoneyCard />);
    expect(container.querySelectorAll('[data-example-mark]').length).toBe(SMART_MONEY.length);
    expect(screen.queryByText(/ago$/)).toBeNull();
  });

  it('marks nothing as an example on live rows', () => {
    const { container } = render(<SmartMoneyCard items={SMART_MONEY.slice(0, 1)} live />);
    expect(container.querySelectorAll('[data-example-mark]').length).toBe(0);
  });

  it('drops the sample badge for live rows', () => {
    render(<SmartMoneyCard items={SMART_MONEY.slice(0, 1)} live />);
    expect(screen.getByText('As of last scan')).toBeTruthy();
    expect(screen.queryByText('Sample')).toBeNull();
  });

  it('opens the tapped name with its source and a link to that ticker', async () => {
    const item = SMART_MONEY[1];
    render(<SmartMoneyCard />);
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

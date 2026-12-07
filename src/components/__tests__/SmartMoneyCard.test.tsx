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
    expect(screen.getByText(/^Illustrative shape/)).toBeTruthy();
    expect(screen.queryByText('As of last scan')).toBeNull();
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
    expect(await screen.findByText(item.source)).toBeTruthy();
    expect(screen.getByText(`Open ${item.ticker}`).closest('a')?.getAttribute('href')).toBe(`/tickers/${item.ticker}`);
  });
});

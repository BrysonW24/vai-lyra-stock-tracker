// @vitest-environment jsdom
/**
 * Your book on Home in Solo, held in two currencies. The currency is the one chosen on this device, so the
 * dashboard data carries none: the total and its move must both be counted in it.
 */
import { cleanup, render, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleBook } from '@/components/simple/SimpleBook';
import { demoDashboardData } from '@/lib/demo-data';
import type { LocalQuotes } from '@/lib/local-dashboard';
import { fxFromAudUsd } from '@/lib/portfolio-totals';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/lib/local-portfolio', () => ({
  loadLocalHoldings: () => ['CBA.AX', 'NVDA', 'BHP.AX'].map((symbol) => ({ symbol, quantity: 10, averageBuyPrice: 40 })),
  PORTFOLIO_CHANGED_EVENT: 'portfolio-changed',
}));
vi.mock('@/lib/onboarding-summary', () => ({ loadOnboardingSummary: () => ({ capital: { baseCurrency: 'AUD' } }) }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => undefined }));

let quotes: LocalQuotes = {};
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => quotes }));

const priced = (price: number, currency: string, changePercent?: number) => ({ price, changePercent, currency, asOf: '2026-12-23T21:00:00Z', splitsRead: 'ok' as const });
/** No currency saved with the data, and one Australian dollar buys 50 US cents. */
const data: DashboardData = { ...demoDashboardData, mode: 'solo', signals: [], portfolio: [], watchlist: [], unavailable: false, cashAvailable: 0, baseCurrency: undefined, fx: fxFromAudUsd(0.5, '24 Dec') };

afterEach(cleanup);

describe('Your book in Solo, in two currencies', () => {
  // A$1,000 of CBA.AX, US$1,100 of NVDA up US$100, and A$500 of BHP.AX up A$100.
  it("counts the part that was read in the device's currency", async () => {
    quotes = { 'CBA.AX': priced(100, 'AUD'), NVDA: priced(110, 'USD', 10), 'BHP.AX': priced(50, 'AUD', 25) };
    const { container } = render(<SimpleBook data={data} />);
    await waitFor(() => expect(container.textContent).toContain('A$3,700'));
    expect(container.textContent).toContain('+A$300');
    expect(container.textContent).toContain('2 of 3 holdings');
    expect(container.textContent).not.toContain('No move read for');
  });

  it('counts a holding out of the total when its currency has no rate, and never says the total holds all three', async () => {
    quotes = { 'CBA.AX': priced(100, 'AUD', 0), NVDA: priced(110, 'USD', 10), 'BHP.AX': priced(50, 'AUD', 25) };
    const { container } = render(<SimpleBook data={{ ...data, fx: undefined }} />);
    // A$1,000 and A$500: the US$1,100 has no rate to come across at, so it is in no total.
    await waitFor(() => expect(container.textContent).toContain('A$1,500'));
    expect(container.textContent).toContain('In 2 of 3 holdings');
    expect(container.textContent).not.toContain('In 3 holdings');
  });

  it("counts the whole book's move in it too", async () => {
    quotes = { 'CBA.AX': priced(100, 'AUD', 0), NVDA: priced(110, 'USD', 10), 'BHP.AX': priced(50, 'AUD', 25) };
    const { container } = render(<SimpleBook data={data} />);
    await waitFor(() => expect(container.textContent).toContain('A$3,700'));
    expect(container.textContent).toContain('+8.8%+A$300');
  });
});

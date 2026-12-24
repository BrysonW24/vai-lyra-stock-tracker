// @vitest-environment jsdom
/** The profit bars name the account's currency. The panel's own test leaves the charts out, so it is checked here. */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PaperAccountCharts } from '@/components/paper-bot/PaperAccountCharts';

const positions = [
  { symbol: 'BHP.AX', quantity: 10, avgEntryPrice: 40, currentPrice: 44, marketValue: 440, unrealisedPnl: 38, unrealisedPnlPct: 9.5, currency: 'AUD' as const },
  { symbol: 'AMD', quantity: 5, avgEntryPrice: 100, currentPrice: 90, marketValue: 690, unrealisedPnl: -76, unrealisedPnlPct: -10, currency: 'USD' as const },
];
const words = (currency?: string) => {
  const { container } = render(<PaperAccountCharts positions={positions} totalMarketValue={1130} equityCurve={[5000, 4962]} startingEquity={5000} currency={currency} />);
  fireEvent.click(screen.getByRole('button', { name: 'P&L' }));
  return container.textContent ?? '';
};
afterEach(cleanup);

describe('the profit bars', () => {
  it.each([
    ['AUD', '+A$38', '-A$76'],
    ['USD', '+US$38', '-US$76'],
    ['GBP', '+£38', '-£76'],
  ])('name the currency of an account in %s, whatever each share trades in', (currency, gain, loss) => {
    const text = words(currency);
    expect(text).toContain(`% · ${gain}`);
    expect(text).toContain(`% · ${loss}`);
    expect(text).toContain('entry A$40.00');
    expect(text).toContain('entry US$100.00');
  });

  it('are plain dollars, sign first, when the account names no currency', () => {
    const text = words();
    expect(text).toContain('% · +$38');
    expect(text).toContain('% · -$76');
  });
});

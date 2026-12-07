/** The scanner retired these; the app must not keep listing names nothing scores. */
import { describe, expect, it } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import { tickerDomain } from '@/lib/ticker-logos';
import themeCompanies from '@/lib/generated/theme-companies.json';

const RETIRED = ['ANSS', 'CFLT', 'CYBR', 'QRVO', 'PSTG'];

describe('retired tickers', () => {
  it('are in no list the app shows', () => {
    const shown = JSON.stringify([demoDashboardData.tickers, demoDashboardData.signals, themeCompanies]);
    for (const symbol of RETIRED) {
      expect(shown).not.toContain(`"${symbol}"`);
      expect(tickerDomain(symbol)).toBeFalsy();
    }
  });

  it('lists Pure Storage under its new symbol', () => {
    expect(demoDashboardData.tickers.find((ticker) => ticker.symbol === 'P')?.companyName).toBe('Everpure');
  });
});

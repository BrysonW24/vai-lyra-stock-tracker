/** The scanner retired these; the app must not keep listing names nothing scores. */
import { describe, expect, it } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import { tickerDomain } from '@/lib/ticker-logos';
import { MARKET_CATEGORIES } from '@/lib/onboarding';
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

  it('offers no dead symbol in the setup sector lists, and only robotics names under robotics', () => {
    const offered = Object.values(MARKET_CATEGORIES).flatMap((category) => category.tickers);
    for (const symbol of [...RETIRED, 'SQ', 'WISH', 'ABB']) expect(offered).not.toContain(symbol);
    expect(MARKET_CATEGORIES.fintech.tickers).toEqual(['PYPL', 'XYZ', 'SOFI', 'COIN', 'UPST', 'BILL']);
    expect(MARKET_CATEGORIES.ecommerce.tickers).toEqual(['AMZN', 'SHOP', 'EBAY', 'MELI', 'SE']);
    expect(MARKET_CATEGORIES.robotics_automation.tickers).toEqual(['TSLA', 'MRCY', 'ISRG']);
  });

  it('lists Pure Storage under its new symbol', () => {
    expect(demoDashboardData.tickers.find((ticker) => ticker.symbol === 'P')?.companyName).toBe('Everpure');
  });
});

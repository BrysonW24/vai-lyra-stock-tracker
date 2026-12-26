import { describe, expect, it } from 'vitest';
import type { DashboardData } from '@/types/scanner';
import { buildSoloDeviceGrounding } from '@/lib/ai/chat-context';

const data = {
  signals: [
    {
      symbol: 'NVDA',
      close: 208.76,
      score: 45,
      scoreDelta: -22,
      rsi: 52.9,
      status: 'weakening',
      lastUpdated: '2026-12-06T03:05:00Z',
    },
    { symbol: 'BHP.AX', close: 40, score: 51, scoreDelta: 3, rsi: 48, status: 'improving' },
  ],
} as unknown as DashboardData;

describe('Solo device grounding', () => {
  it('never calls the buy price a current price, and leaves an unpriced name out of totals', () => {
    const result = buildSoloDeviceGrounding(
      { holdings: [{ symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 }, { symbol: 'AMD', quantity: 2, averageBuyPrice: 150 }], watchlist: [] },
      data,
    );

    expect(result).toContain('USD holdings with a price total $208.76.');
    expect(result).toContain('No current price is available for AMD: left out of every total and weight');
    expect(result).toContain('- AMD: 2 shares, average $150.00, no current price available, no scan signal available.');
    expect(result).toContain('last scanned price $208.76 (read 6 Dec 2026, 14:05 Sydney time), value $208.76, weight 100% of the priced USD holdings only');
    // What they paid for AMD is in no total, and is not shown as its price or value.
    expect(result).not.toContain('508.76');
    expect(result).not.toContain('value $300.00');
    expect(result).not.toContain('current $');
  });

  it('states no total at all when nothing held has a price', () => {
    const result = buildSoloDeviceGrounding({ holdings: [{ symbol: 'AMD', quantity: 2, averageBuyPrice: 150 }], watchlist: [] }, data);

    expect(result).toContain('No current price is available for AMD');
    expect(result).not.toContain('holdings with a price total');
    expect(result).not.toMatch(/weight \d/);
  });

  it('tells the model it cannot see a book the reader kept on their device - not that there is none', () => {
    const result = buildSoloDeviceGrounding({ withheld: true, holdings: [], watchlist: [] }, data);

    expect(result).toContain('has NOT shared them with you');
    expect(result).toContain('You cannot see their book');
    expect(result).toContain('Include my portfolio');
    // "None added" would be a statement about the reader's book, and a false one.
    expect(result).not.toContain('none added');
    expect(result).not.toContain('NVDA');
  });

  it('makes an empty local book authoritative over the bundled sample book', () => {
    const result = buildSoloDeviceGrounding({ holdings: [], watchlist: [] }, data);

    expect(result).toContain('authoritative for this user');
    expect(result).toContain('HOLDINGS: none added on this device.');
    expect(result).toContain('WATCHLIST: none added on this device.');
  });

  it('grounds the model on browser-local fractional holdings, watchlist and cash', () => {
    const result = buildSoloDeviceGrounding(
      {
        holdings: [{ symbol: 'NVDA', quantity: 0.48, averageBuyPrice: 208.76 }],
        watchlist: [{ symbol: 'NVDA', targetBuyPrice: 190 }],
        capital: {
          baseCurrency: 'USD',
          cashAvailable: 10_000,
          monthlyContribution: 500,
          maxPositionSizePct: 10,
          primaryOutcome: 'Learning & discipline',
        },
      },
      data,
    );

    expect(result).toContain('0.48 shares');
    expect(result).toContain('WATCHLIST (device-local)');
    expect(result).toContain('target $190.00');
    expect(result).toContain('cash $10,000.00');
    expect(result).toContain('max position 10%');
  });

  it('never adds Australian and US dollars into one total', () => {
    const result = buildSoloDeviceGrounding(
      {
        holdings: [
          { symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 },
          { symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40 },
        ],
        watchlist: [{ symbol: 'BHP.AX', targetBuyPrice: 38 }],
      },
      data,
    );

    expect(result).toContain('USD holdings with a price total $208.76.');
    expect(result).toContain('AUD holdings with a price total A$400.00.');
    expect(result).toContain('never add totals together');
    expect(result).toContain('average A$40.00, last scanned price A$40.00 (time of reading not stored), value A$400.00, weight 100% of the priced AUD holdings only');
    expect(result).toContain('target A$38.00');
    // 208.76 + 400, the figure the old single total gave.
    expect(result).not.toContain('608.76');
  });

  it('keeps an all-Australian book in Australian dollars, and a share of unknown currency out of any total', () => {
    const aud = buildSoloDeviceGrounding({ holdings: [{ symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40 }], watchlist: [] }, data);
    expect(aud).toContain('HOLDINGS (device-local book A$400.00 at last scanned prices):');
    expect(aud).toContain('weight 100%,');

    const unknown = buildSoloDeviceGrounding(
      { holdings: [{ symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 }, { symbol: 'VOD.L', quantity: 10, averageBuyPrice: 70 }], watchlist: [] },
      data,
    );
    expect(unknown).toContain('No current price is available for VOD.L');
    expect(unknown).toContain('average 70 (exchange currency), no current price available, no scan signal available.');
  });
});

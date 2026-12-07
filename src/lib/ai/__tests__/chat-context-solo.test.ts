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
    },
  ],
} as unknown as DashboardData;

describe('Solo device grounding', () => {
  it('tells the model it cannot see a book the reader kept on their device - not that there is none', () => {
    const result = buildSoloDeviceGrounding({ withheld: true, holdings: [], watchlist: [] }, data);

    expect(result).toContain('has NOT shared them with you');
    expect(result).toContain('You cannot see their book');
    expect(result).toContain('Include my book');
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

    expect(result).toContain('USD holdings total $208.76.');
    expect(result).toContain('AUD holdings total A$400.00.');
    expect(result).toContain('never add these totals together');
    expect(result).toContain('average A$40.00, current A$40.00, value A$400.00, weight 100% of the AUD holdings only');
    expect(result).toContain('target A$38.00');
    // 208.76 + 400, the figure the old single total gave.
    expect(result).not.toContain('608.76');
  });

  it('keeps an all-Australian book in Australian dollars, and a share of unknown currency out of any total', () => {
    const aud = buildSoloDeviceGrounding({ holdings: [{ symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40 }], watchlist: [] }, data);
    expect(aud).toContain('HOLDINGS (device-local book A$400.00):');
    expect(aud).toContain('weight 100%,');

    const unknown = buildSoloDeviceGrounding(
      { holdings: [{ symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 }, { symbol: 'VOD.L', quantity: 10, averageBuyPrice: 70 }], watchlist: [] },
      data,
    );
    expect(unknown).toContain('1 holding is in a currency Lyra cannot name and in no total.');
    expect(unknown).toContain('value 700 (exchange currency), no scan signal available.');
  });
});

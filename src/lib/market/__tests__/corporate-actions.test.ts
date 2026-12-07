import { describe, expect, it, vi } from 'vitest';
import { parseActions, readHoldingActions } from '../corporate-actions';

const at = (iso: string) => Date.parse(iso) / 1000;
const chart = {
  chart: {
    result: [
      {
        meta: { currency: 'USD', exchangeTimezoneName: 'America/New_York' },
        indicators: { quote: [{ close: [39, 40, null] }] },
        events: {
          dividends: { b: { date: at('2026-09-10T13:30:00Z'), amount: 0.25 }, a: { date: at('2026-06-04T13:30:00Z'), amount: 0.25 } },
          splits: { s: { date: at('2024-06-10T13:30:00Z'), numerator: 10, denominator: 1 } },
        },
      },
    ],
  },
};

describe('corporate actions', () => {
  it('reads dividends and splits by their exchange day, oldest first', () => {
    expect(parseActions(chart, 'now')).toEqual({
      currency: 'USD',
      dividends: [
        { exDate: '2026-06-04', amount: 0.25 },
        { exDate: '2026-09-10', amount: 0.25 },
      ],
      splits: [{ date: '2024-06-10', factor: 10, label: '10-for-1' }],
      readAt: 'now',
    });
    expect(parseActions({ chart: { result: [] } }, 'now')).toBeNull();
  });

  it('asks for a purchase-day close only across a split, and gives null when the source fails', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) =>
      String(url).includes('/FAIL?') ? new Response('', { status: 500 }) : new Response(JSON.stringify(chart)),
    );
    const out = await readHoldingActions(
      [{ symbol: 'NVDA', purchaseDate: '2023-05-01' }, { symbol: 'NVDA', purchaseDate: '2025-01-02' }, { symbol: 'FAIL' }],
      Date.parse('2026-12-07T00:00:00Z'),
      fetchImpl,
    );
    expect(out.FAIL).toBeNull();
    expect(out.NVDA!.closes).toEqual({ '2023-05-01': 40 });
    expect(fetchImpl.mock.calls.filter(([url]) => String(url).includes('interval=1d&') || String(url).endsWith('interval=1d'))).toHaveLength(1);
  });
});

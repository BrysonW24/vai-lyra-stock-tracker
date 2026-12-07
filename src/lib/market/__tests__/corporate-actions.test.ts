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

  it('is asked by symbol over a fixed window, gives closes only across a split, and null when the source fails', async () => {
    const daily = { chart: { result: [{ meta: { exchangeTimezoneName: 'America/New_York' }, timestamp: [at('2023-04-28T13:30:00Z'), at('2023-05-01T13:30:00Z')], indicators: { quote: [{ close: [39, 40] }] } }] } };
    const fetchImpl = vi.fn(async (url: string | URL | Request) =>
      String(url).includes('/FAIL?') ? new Response('', { status: 500 }) : new Response(JSON.stringify(String(url).includes('interval=1d') ? daily : chart)),
    );
    const out = await readHoldingActions(['NVDA', 'NVDA', 'FAIL'], Date.parse('2026-12-07T00:00:00Z'), fetchImpl);
    expect(out.FAIL).toBeNull();
    expect(out.NVDA!.closes).toEqual({ '2023-04-28': 39, '2023-05-01': 40 });
    expect(fetchImpl.mock.calls.filter(([url]) => String(url).includes('interval=1d'))).toHaveLength(1);
  });
});

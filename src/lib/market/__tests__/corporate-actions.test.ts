import { describe, expect, it, vi } from 'vitest';
import { parseActions, readActions, readHoldingActions, splitsReadSince } from '../corporate-actions';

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

describe('a kept list of splits', () => {
  // Kept at 8am in New York on Monday 7 December 2026, before the opening at 9:30am that the split took effect at.
  const EARLY = Date.parse('2026-12-07T13:00:00Z');
  const OPENING = Date.parse('2026-12-07T14:30:00Z');
  const LATER = Date.parse('2026-12-07T16:00:00Z');
  const listed = (splits: Record<string, unknown>) => ({ chart: { result: [{ meta: { currency: 'USD', exchangeTimezoneName: 'America/New_York' }, events: { splits } }] } });
  const thatDay = listed({ s: { date: OPENING / 1000, numerator: 10, denominator: 1 } });
  const answering = (body: unknown) => vi.fn(async () => (body === 'fail' ? new Response('', { status: 500 }) : new Response(JSON.stringify(body))));

  it('is asked for again when it was read before the moment asked about, and the new one is kept', async () => {
    expect((await readActions('SPLITDAY', EARLY, answering(listed({}))))!.splits).toEqual([]);
    const again = answering(thatDay);
    // Any kept list will do for a caller that names no moment.
    expect((await readActions('SPLITDAY', LATER, again))!.splits).toEqual([]);
    expect(again).not.toHaveBeenCalled();
    expect((await readActions('SPLITDAY', LATER, again, OPENING))!.splits).toEqual([{ date: '2026-12-07', factor: 10, label: '10-for-1' }]);
    expect(again).toHaveBeenCalledTimes(1);
    expect((await readActions('SPLITDAY', LATER + 60_000, again, OPENING))!.splits).toHaveLength(1);
    expect(again).toHaveBeenCalledTimes(1);
  });

  it('is not used in place of the one that could not be read again', async () => {
    await readActions('SPLITFAILS', EARLY, answering(listed({})));
    expect(await readActions('SPLITFAILS', LATER, answering('fail'), OPENING)).toBeNull();
  });

  it('counts from when the splits were read, not from the older day of the stored dividends', () => {
    const stored = { readAt: '2026-12-04T22:00:00Z', source: 'stored' as const };
    expect(splitsReadSince({ ...stored, splitsReadAt: '2026-12-07T15:00:00Z' }, OPENING)).toBe(true);
    expect(splitsReadSince({ ...stored, splitsReadAt: '2026-12-07T13:00:00Z' }, OPENING)).toBe(false);
    // Kept before that time was noted: not known, so it is asked for again.
    expect(splitsReadSince({ readAt: '2026-12-07T15:00:00Z', source: 'stored' }, OPENING)).toBe(false);
    expect(splitsReadSince({ readAt: '2026-12-07T15:00:00Z', source: 'live' }, OPENING)).toBe(true);
    expect(splitsReadSince(stored, 0)).toBe(true);
  });
});

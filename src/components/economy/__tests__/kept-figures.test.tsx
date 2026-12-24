// @vitest-environment jsdom
/**
 * The ABS does not answer (walk of 24 Dec: 503, ten figures "Not available"). The page shows the last figure read,
 * its own period first, then that it could not be refreshed and when it was read. It is never told as new: no move,
 * no verdict, no "latest", and a newer release that was due since is named. The source here really fails, after a
 * real read, through the real snapshot and store.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChartPackView } from '@/components/economy/ChartPackView';
import { EconomyFigure, EconomyReport } from '@/components/economy/EconomyReport';
import { economyGrounding, holdsEconomyFigures } from '@/lib/ai/prompts/economy-facts';
import { resetCacheForTests } from '@/lib/cache';
import type { FetchImpl } from '@/lib/economy/abs';
import { readEconomy } from '@/lib/economy/read';
import { newerDueSince } from '@/lib/economy/release-dates';
import { getEconomySnapshot } from '@/lib/economy/snapshot';

vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

const at = (iso: string) => vi.setSystemTime(new Date(iso));
beforeEach(() => {
  resetCacheForTests();
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2026-12-24T01:00:00Z'); // noon on 24 Dec in Sydney
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

type Points = [string, number][];
const sdmx = (points: Points) => ({
  data: {
    structures: [{ dimensions: { observation: [{ id: 'TIME_PERIOD', values: points.map(([p]) => ({ id: p })) }] } }],
    dataSets: [{ observations: Object.fromEntries(points.map(([, v], i) => [`${i}`, [v]])) }],
  },
});
const CPI: Points = [['2026-06', 3.8], ['2026-09', 4.3], ['2026-10', 4.6], ['2026-11', 4.9]];
const ABS: Record<string, Points> = {
  '3.10001.10.50.M': CPI,
  '3.999902.20.50.M': [['2026-10', 3.5], ['2026-11', 3.6]],
  'M13.3.1599.20.AUS.M': [['2026-10', 4.6], ['2026-11', 4.8]],
  '3.THRPEB.7.TOT.10.AUS.Q': [['2026-Q2', 3.2], ['2026-Q3', 3.5]],
  'M2.GPM.20.AUS.Q': [['2026-Q2', 0.4], ['2026-Q3', 0.5]],
  'M1.GPM.20.AUS.Q': [['2025-Q3', 688271], ['2026-Q2', 699461], ['2026-Q3', 703000]],
  'M2.GPM_PCA.20.AUS.Q': [['2026-Q2', 0], ['2026-Q3', 0.1]],
  'M1.GPM_PCA.20.AUS.Q': [['2025-Q3', 24800], ['2026-Q2', 24900], ['2026-Q3', 24960]],
};
const answers = (series: Record<string, Points>): FetchImpl => async (url) => {
  const hit = Object.keys(series).find((key) => url.includes(`/${key}?`));
  return hit
    ? { ok: true, status: 200, json: async () => sdmx(series[hit]!), text: async () => '' }
    : { ok: false, status: 503, json: async () => ({}), text: async () => 'Service Unavailable' };
};
const down = answers({});
const throws: FetchImpl = async () => { throw new Error('fetch failed'); };
const garbled: FetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ message: 'maintenance' }), text: async () => '<html>' });
const take = async (fetchImpl: FetchImpl, kept = true) =>
  readEconomy((await getEconomySnapshot({ charts: true, kept, fetchImpl, sleep: async () => {} })).indicators);
const all = (read: Awaited<ReturnType<typeof take>>) => [...read.questions.flatMap((q) => q.indicators), ...read.context];
const figure = (read: Awaited<ReturnType<typeof take>>, id: string) => all(read).find((i) => i.id === id)!;
const words = (el: Element) => el.textContent!.replace(/\s+/g, ' ');
const tile = (name: RegExp) => screen.getByRole('link', { name });

describe('when the ABS does not answer', () => {
  it.each([['answers 503', down], ['cannot be reached', throws], ['answers with something else', garbled]])('%s: gives the last figure read, with its own period and read time', async (_, broken) => {
    await take(answers(ABS));
    at('2026-12-25T01:00:00Z');
    const cpi = figure(await take(broken), 'cpi');
    expect(cpi).toMatchObject({ value: 4.9, period: '2026-11', provenance: 'kept', kept: { readAt: '2026-12-24T01:00:00.000Z' }, agency: 'ABS' });
    expect(cpi.direction).toBeUndefined();
    expect(cpi.kept!.newerDue).toBeUndefined();
  });

  it('draws the figure, its period, then that it could not be refreshed, with no change and no "latest"', async () => {
    await take(answers(ABS));
    at('2026-12-25T01:00:00Z');
    const { container } = render(<EconomyReport read={await take(down)} today="2026-12-25" />);
    const inflation = tile(/^Inflation/);
    expect([...inflation.children].map((line) => line.textContent)).toEqual(['Inflation', '4.9%', 'Year to Nov 2026', "Couldn't be refreshed.", 'Last read 24 Dec.']);
    expect(inflation.getAttribute('aria-label')).toBe("Inflation 4.9%, Year to Nov 2026, Couldn't be refreshed, Last read 24 Dec");
    expect(words(tile(/^GDP growth/))).toContain('Year to Sep qtr 2026');
    expect(words(tile(/^What pay buys/))).toContain('Last read 24 Dec.');
    expect(screen.getByText("Each shows the last one Lyra read, with its date.")).toBeTruthy();
    expect(words(container)).not.toMatch(/Latest official|\b(Up|Down) (from|\d)|rose to|picked up|What changed since|Bigger, /);
    // A figure never read still says so.
    expect(words(tile(/^House prices|^Home prices/))).toContain('Not available');
  });

  it('gives no verdict from a kept figure', async () => {
    const fresh = await take(answers(ABS));
    expect(fresh.questions.find((q) => q.id === 'growth')!.verdict).not.toBe('unknown');
    at('2026-12-25T01:00:00Z');
    const kept = await take(down);
    expect(kept.questions.map((q) => q.verdict)).toEqual(kept.questions.map(() => 'unknown'));
    expect(kept.missing).toContain(figure(kept, 'cpi').label);
  });

  it('names a newer figure that was due since the read, from 11:30am Sydney on its day', async () => {
    await take(answers(ABS));
    at('2027-01-06T00:29:00Z'); // 11:29am on 6 Jan
    expect(figure(await take(down), 'cpi').kept!.newerDue).toBeUndefined();
    at('2027-01-06T00:30:00Z'); // 11:30am
    const read = await take(down);
    expect(figure(read, 'cpi').kept!.newerDue).toBe('2027-01-06');
    expect(figure(read, 'unemployment').kept!.newerDue).toBeUndefined();
    render(<EconomyReport read={read} today="2027-01-06" />);
    expect(words(tile(/^Inflation/))).toContain('A newer figure was due 6 Jan.');
  });

  it('says it on the figure\'s own page, whose companion and chart are kept too', async () => {
    await take(answers(ABS));
    at('2026-12-25T01:00:00Z');
    render(<EconomyFigure read={await take(down)} id="cpi" today="2026-12-25" />);
    expect(screen.getByText('Inflation · year to Nov 2026')).toBeTruthy();
    expect(screen.getByText("Couldn't be refreshed.")).toBeTruthy();
    expect(screen.getByText('Last read 24 Dec.')).toBeTruthy();
    expect(screen.queryByText(/^(up|down) from/)).toBeNull();
    const parts = screen.getByRole('region', { name: 'The parts' });
    expect(words(parts)).toContain('Year to Nov 2026 · Last read 24 Dec');
    expect(words(parts)).not.toContain('Not available');
    expect(document.querySelector('figcaption')!.textContent!.replace(/\u00a0/g, ' ')).toContain('Nov 2026');
  });

  it('says it in the Chart Pack', async () => {
    await take(answers(ABS));
    at('2026-12-25T01:00:00Z');
    const { container } = render(<ChartPackView read={await take(down)} today="2026-12-25" section="australian-inflation" />);
    expect(words(container)).toContain("Year to Nov 2026Couldn't be refreshed. Last read 24 Dec.");
  });

  it('gives it only to a page that asks: messages, Home and Ask keep what they had', async () => {
    await take(answers(ABS));
    at('2026-12-25T01:00:00Z');
    expect(figure(await take(down, false), 'cpi').provenance).toBe('unavailable');
    const read = await take(down);
    expect(holdsEconomyFigures('/economy', read)).toBe(false);
    expect(economyGrounding('/economy', read)).not.toContain('4.9');
  });

  it('with nothing kept, says Not available and never a figure', async () => {
    const read = await take(down);
    expect(all(read).every((i) => i.provenance === 'unavailable')).toBe(true);
    render(<EconomyReport read={read} today="2026-12-25" />);
    expect(screen.getByText('No official figures available')).toBeTruthy();
  });
});

describe('the kept copy', () => {
  it('is replaced only by a full read: one that ends earlier or holds fewer periods leaves it alone', async () => {
    await take(answers(ABS));
    for (const [n, part] of [CPI.slice(0, 3), CPI.slice(2), []].entries()) {
      at(`2026-12-${25 + n}T01:00:00Z`);
      await take(answers({ ...ABS, '3.10001.10.50.M': part }));
    }
    at('2026-12-29T01:00:00Z');
    const cpi = figure(await take(down), 'cpi');
    expect(cpi).toMatchObject({ value: 4.9, period: '2026-11', kept: { readAt: '2026-12-24T01:00:00.000Z' } });
    expect(cpi.chartHistory ?? cpi.history).toHaveLength(4);
  });

  it('takes the next full read, and a live figure is live again', async () => {
    await take(answers(ABS));
    at('2027-01-06T02:00:00Z');
    const live = figure(await take(answers({ ...ABS, '3.10001.10.50.M': [...CPI, ['2026-12', 4.7]] })), 'cpi');
    expect(live).toMatchObject({ value: 4.7, provenance: 'live' });
    expect(live.kept).toBeUndefined();
    at('2027-01-07T02:00:00Z');
    expect(figure(await take(down), 'cpi')).toMatchObject({ value: 4.7, period: '2026-12', kept: { readAt: '2027-01-06T02:00:00.000Z' } });
  });

  it('runs out after 120 days', async () => {
    await take(answers(ABS));
    at('2027-04-22T01:00:00Z');
    expect(figure(await take(down), 'cpi').provenance).toBe('kept');
    at('2027-04-24T01:00:00Z');
    expect(figure(await take(down), 'cpi').provenance).toBe('unavailable');
  });
});

it('knows what was due since a read, and nothing where no date is held', () => {
  const read = new Date('2026-12-24T01:00:00Z');
  expect(newerDueSince('cpi', read, new Date('2027-01-28T01:00:00Z'))).toBe('2027-01-06');
  // Read at 11:31am on the day, so that release is in it.
  expect(newerDueSince('cpi', new Date('2027-01-06T00:31:00Z'), new Date('2027-01-07T01:00:00Z'))).toBeNull();
  expect(newerDueSince('realWages', read, new Date('2027-02-23T01:00:00Z'))).toBe('2027-02-23');
  expect(newerDueSince('cashRate', read, new Date('2027-02-09T03:29:00Z'))).toBeNull();
  expect(newerDueSince('cashRate', read, new Date('2027-02-09T03:30:00Z'))).toBe('2027-02-09');
  expect(newerDueSince('population', read, new Date('2027-05-01T01:00:00Z'))).toBeNull();
});

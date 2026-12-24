// @vitest-environment jsdom
/**
 * The ABS is switched off (its notice of 23 Dec: back 9am, 4 Jan 2027) and Lyra holds no copy of its own. The six
 * figures the RBA republishes come from its tables, always as the RBA's copy; the four it does not are blank and the
 * page says why. The tables in tests/fixtures/rba-tables are the RBA's own rows as saved on 25 Dec 2026, cut to Lyra's columns.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChartPackView } from '@/components/economy/ChartPackView';
import { EconomyFigure, EconomyReport } from '@/components/economy/EconomyReport';
import { economyGrounding, holdsEconomyFigures } from '@/lib/ai/prompts/economy-facts';
import { resetCacheForTests } from '@/lib/cache';
import type { FetchImpl } from '@/lib/economy/abs';
import { readEconomy } from '@/lib/economy/read';
import { refreshAbsFigures } from '@/lib/economy/refresh';
import { nextAbsReleaseAt } from '@/lib/economy/release-dates';
import { getEconomySnapshot } from '@/lib/economy/snapshot';
import { STAND_INS } from '@/lib/economy/stand-ins';

vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

const at = (iso: string) => vi.setSystemTime(new Date(iso));
beforeEach(() => {
  resetCacheForTests();
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2026-12-25T01:00:00Z'); // noon on 25 Dec in Sydney
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

type Points = [string, number][];
const table = (name: string) => readFileSync(join(process.cwd(), 'tests/fixtures/rba-tables', `${name}.csv`), 'utf8');
const TABLES: Record<string, string> = { g4: table('g4'), h1: table('h1'), h2: table('h2'), h5: table('h5') };
const sdmx = (points: Points) => ({
  data: {
    structures: [{ dimensions: { observation: [{ id: 'TIME_PERIOD', values: points.map(([p]) => ({ id: p })) }] } }],
    dataSets: [{ observations: Object.fromEntries(points.map(([, v], i) => [`${i}`, [v]])) }],
  },
});
const refused = { ok: false, status: 503, json: async () => ({}), text: async () => 'Service Unavailable' };

/** The two agencies: which ABS series answer (by key; `all` answers every one), which RBA tables do, and what each was asked. */
function agencies({ abs = {}, all, tables = TABLES }: { abs?: Record<string, Points>; all?: Points; tables?: Record<string, string> } = {}) {
  const asked = { abs: 0, rba: 0 };
  const fetchImpl: FetchImpl = async (url) => {
    if (url.includes('abs.gov.au')) {
      asked.abs += 1;
      const key = Object.keys(abs).find((k) => url.includes(`/${k}?`));
      const points = key ? abs[key] : all;
      return points ? { ok: true, status: 200, json: async () => sdmx(points), text: async () => '' } : refused;
    }
    asked.rba += 1;
    const name = Object.keys(tables).find((t) => url.includes(`/${t}-data.csv`));
    return name ? { ok: true, status: 200, json: async () => ({}), text: async () => tables[name]! } : refused;
  };
  return { fetchImpl, asked };
}
const sleep = async () => {};
const take = async (fetchImpl: FetchImpl, kept = true) => readEconomy((await getEconomySnapshot({ charts: true, kept, fetchImpl, sleep })).indicators);
const all = (read: Awaited<ReturnType<typeof take>>) => [...read.questions.flatMap((q) => q.indicators), ...read.context];
const figure = (read: Awaited<ReturnType<typeof take>>, id: string) => all(read).find((i) => i.id === id)!;
const words = (el: Element) => el.textContent!.replace(/\s+/g, ' ');
const tile = (name: RegExp) => screen.getByRole('link', { name });
const lines = (name: RegExp) => [...tile(name).children].map((line) => line.textContent);
const CPI_KEY = '3.10001.10.50.M';
const PAY_KEY = '3.THRPEB.7.TOT.10.AUS.Q';

describe('the RBA tables against what the ABS answered', () => {
  // Each value on the right was read from the ABS (or its published release) before it was switched off.
  it.each([
    ['cpi', '2026-09', 4.3], ['cpi', '2026-08', 4.0], ['cpi', '2026-06', 3.8],
    ['unemployment', '2026-09', 4.71834873], ['unemployment', '2026-08', 4.65160785],
    ['jobsGrowth', '2026-11', 0.74],
    ['gdp', '2026-Q3', 1.9], ['gdpPerCapita', '2026-Q3', 0.5],
    ['savingRatio', '2026-Q3', 5.1], ['savingRatio', '2026-Q2', 5.3],
  ])('%s for %s is the same figure', async (id, period, answered) => {
    const i = figure(await take(agencies().fetchImpl), id);
    const point = (i.chartHistory ?? i.history).find((o) => o.period === period)!;
    expect(Math.abs(point.value - answered)).toBeLessThanOrEqual(0.051); // the tables round to one place
  });
});

describe('with no copy of the ABS\'s own', () => {
  it('fills exactly the six, and leaves pay, what pay buys, output per hour and house prices blank', async () => {
    const read = await take(agencies().fetchImpl);
    expect(all(read).filter((i) => i.provenance !== 'unavailable').map((i) => i.id).sort()).toEqual(Object.keys(STAND_INS).sort());
    for (const id of ['wages', 'realWages', 'productivity', 'housePrices']) expect(figure(read, id).provenance).toBe('unavailable');
  });

  it('says on each tile its period, that it is kept, when it was read, and "ABS, through the RBA"', async () => {
    render(<EconomyReport read={await take(agencies().fetchImpl)} today="2026-12-25" />);
    const kept = ['Kept: the ABS did not answer.', 'Read 25 Dec.', 'ABS, through the RBA.'];
    expect(lines(/^Inflation/)).toEqual(['Inflation', '4.9%', 'Year to Oct 2026', ...kept]);
    expect(lines(/^Unemployment/)).toEqual(['Unemployment', '4.8%', 'Nov 2026', ...kept]);
    // The quarter's growth is not in the table, so the figure is the year's and says so.
    expect(lines(/^GDP growth/)).toEqual(['GDP growth', '+1.9%', 'Year to Sep qtr 2026', ...kept]);
    expect(lines(/^GDP per person/)).toEqual(['GDP per person', '+0.5%', 'Year to Sep qtr 2026', ...kept]);
    expect(screen.getByText('Six ABS figures come through the RBA.')).toBeTruthy();
  });

  it('claims no move, no finding and no verdict from them', async () => {
    const read = await take(agencies().fetchImpl);
    expect(read.questions.map((q) => q.verdict)).toEqual(read.questions.map(() => 'unknown'));
    expect(all(read).every((i) => i.direction === undefined)).toBe(true);
    const { container } = render(<EconomyReport read={read} today="2026-12-25" />);
    expect(words(container)).not.toMatch(/Latest official|\b(Up|Down) (from|\d)|rose to|picked up|What changed since|Bigger, /);
  });

  it('credits both on the figure\'s own page and in the Chart Pack, and links to the RBA\'s tables', async () => {
    const read = await take(agencies().fetchImpl);
    const { container, unmount } = render(<EconomyFigure read={read} id="cpi" today="2026-12-25" />);
    expect(screen.getByText('ABS, through the RBA.')).toBeTruthy();
    expect(words(container.querySelector('figcaption')!)).toContain('Source: ABS, through RBA table G4, Oct 2026.');
    for (const link of screen.getAllByRole('link', { name: /RBA tables/ })) expect(link.getAttribute('href')).toBe('https://www.rba.gov.au/statistics/tables/');
    // The trimmed mean beside it did not load, so its own row still points to the ABS.
    for (const key of screen.getAllByText(/G4 GCPIAGYPM/)) expect(words(key.closest('li') ?? key.parentElement!)).toMatch(/RBA tables/);
    unmount();
    const pack = render(<ChartPackView read={read} today="2026-12-25" section="australian-growth" />);
    expect(words(pack.container)).toContain('Year to Sep qtr 2026Kept: the ABS did not answer. Read 25 Dec. ABS, through the RBA.');
  });

  it('is not given to Ask, Home or a message', async () => {
    const { fetchImpl } = agencies();
    const read = await take(fetchImpl);
    expect(holdsEconomyFigures('/economy', read)).toBe(false);
    expect(economyGrounding('/economy', read)).not.toContain('4.9');
    expect(figure(await take(fetchImpl, false), 'cpi').provenance).toBe('unavailable');
  });

  it('keeps the RBA\'s last copy, with its read day, when the RBA does not answer either', async () => {
    await take(agencies().fetchImpl);
    at('2026-12-27T01:00:00Z');
    expect(figure(await take(agencies({ tables: {} }).fetchImpl), 'cpi')).toMatchObject({ value: 4.9, kept: { readAt: '2026-12-25T01:00:00.000Z', via: 'G4' } });
  });
});

describe('the ABS\'s own answer wins', () => {
  it('replaces the RBA\'s copy as soon as the ABS is back, at 9am on 4 Jan', async () => {
    await take(agencies().fetchImpl);
    at('2027-01-03T21:59:00Z');
    await take(agencies().fetchImpl);
    at('2027-01-03T22:00:00Z');
    const cpi = figure(await take(agencies({ abs: { [CPI_KEY]: [['2026-09', 4.3], ['2026-10', 4.9]] } }).fetchImpl), 'cpi');
    expect(cpi).toMatchObject({ value: 4.9, provenance: 'live' });
    expect(cpi.kept).toBeUndefined();
  });

  it('a copy read from the ABS is shown before the RBA\'s, even an older one', async () => {
    await take(agencies({ abs: { [CPI_KEY]: [['2026-08', 4.0], ['2026-09', 4.3]] } }).fetchImpl);
    at('2026-12-26T01:00:00Z');
    const cpi = figure(await take(agencies().fetchImpl), 'cpi');
    expect(cpi).toMatchObject({ value: 4.3, period: '2026-09', provenance: 'kept' });
    expect(cpi.kept!.via).toBeUndefined();
  });

  it('works out what pay buys only from two figures of one source', async () => {
    const pay: Points = [['2026-Q2', 3.2], ['2026-Q3', 3.5]];
    const read = await take(agencies({ abs: { [PAY_KEY]: pay } }).fetchImpl);
    expect(figure(read, 'wages').provenance).toBe('live');
    expect(figure(read, 'cpi').kept!.via).toBe('G4');
    expect(figure(read, 'realWages').provenance).toBe('unavailable');
  });

  it('asks a switched-off ABS once an hour, not once a visit', async () => {
    const down = agencies();
    await take(down.fetchImpl);
    const first = down.asked.abs;
    await take(down.fetchImpl);
    expect(down.asked.abs).toBe(first);
    at('2026-12-25T02:00:01Z');
    await take(down.fetchImpl);
    expect(down.asked.abs).toBe(2 * first);
  });

  it('a read that asks nobody does not count as the ABS failing to answer', async () => {
    // How a page that must not wait reads what is already stored: every address answers "no records".
    const nobody: FetchImpl = async () => ({ ok: false, status: 404, json: async () => null, text: async () => '' });
    await take(nobody);
    const up = agencies({ abs: { [CPI_KEY]: [['2026-09', 4.3], ['2026-10', 4.9]] } });
    expect(figure(await take(up.fetchImpl), 'cpi').provenance).toBe('live');
  });

  it('after the shutdown, asks again at every visit for a figure with nothing in its place', async () => {
    at('2027-01-20T01:00:00Z');
    await take(agencies().fetchImpl);
    expect(figure(await take(agencies({ abs: { [PAY_KEY]: [['2026-Q2', 3.2], ['2026-Q3', 3.5]] } }).fetchImpl), 'wages').provenance).toBe('live');
  });
});

describe('what the blanks say', () => {
  const notice = 'The ABS has its service switched off until 4 Jan.';

  it('says the ABS is switched off, and how many figures are waiting for it', async () => {
    render(<EconomyReport read={await take(agencies().fetchImpl)} today="2026-12-25" />);
    expect(screen.getByText(notice)).toBeTruthy();
    expect(screen.getByText('Four figures are waiting for it.')).toBeTruthy();
    expect(screen.queryByText(/^(Four|Five|Six) figures could not be fetched\.$/)).toBeNull();
  });

  it.each(['2027-01-04', '2027-01-20', '2026-12-22'])('goes back to the ordinary words by itself (%s)', async (today) => {
    render(<EconomyReport read={await take(agencies().fetchImpl)} today={today} />);
    expect(screen.queryByText(notice)).toBeNull();
    expect(screen.getByText(/figures could not be fetched\.$/)).toBeTruthy();
  });

  it('stops saying it the moment any ABS figure is read', async () => {
    render(<EconomyReport read={await take(agencies({ abs: { [CPI_KEY]: [['2026-09', 4.3], ['2026-10', 4.9]] } }).fetchImpl)} today="2026-12-30" />);
    expect(screen.queryByText(notice)).toBeNull();
  });
});

describe('6 January, the next inflation release', () => {
  it('is not called missed: from 11:30am the tile says it is not here yet, until the RBA publishes it', async () => {
    at('2027-01-06T00:29:00Z'); // 11:29am in Sydney
    expect(figure(await take(agencies().fetchImpl), 'cpi').kept!.newerDue).toBeUndefined();
    at('2027-01-06T00:30:00Z');
    const { container } = render(<EconomyReport read={await take(agencies().fetchImpl)} today="2027-01-06" />);
    expect(words(tile(/^Inflation/))).toContain("The ABS's 6 Jan figure is not here yet.");
    expect(within(container).queryByText(/missed/i)).toBeNull();
    // The RBA's table a day later. Lyra read the old one after the release, so the read time cannot be what decides.
    at('2027-01-07T07:00:00Z');
    const g4 = TABLES.g4!.replace('26-Nov-2026', '07-Jan-2027').replace(/30\/11\/2026,.*/, '30/11/2026,4.7');
    const next = figure(await take(agencies({ tables: { ...TABLES, g4 } }).fetchImpl), 'cpi');
    expect(next).toMatchObject({ value: 4.7, period: '2026-11' });
    expect(next.kept!.newerDue).toBeUndefined();
  });
});

describe('the daily read', () => {
  // Two years of quarters: some figures are worked out from the same period a year before.
  const POINTS: Points = [['2025-Q2', 1], ['2025-Q3', 1], ['2025-Q4', 1], ['2026-Q1', 1], ['2026-Q2', 1], ['2026-Q3', 2]];
  const run = (fetchImpl: FetchImpl) => refreshAbsFigures({ fetchImpl, sleep });

  it('stores every ABS series, so a page the next morning asks the ABS nothing', async () => {
    at('2027-01-12T01:50:00Z');
    const up = agencies({ all: POINTS });
    const counts = await run(up.fetchImpl);
    expect(counts).toMatchObject({ read: counts.series, held: 0, throughRba: 0, switchedOff: false });
    expect(up.asked.abs).toBe(counts.series);
    at('2027-01-13T00:00:00Z');
    const down = agencies();
    expect(figure(await take(down.fetchImpl), 'gdp')).toMatchObject({ value: 2, provenance: 'live' });
    expect(down.asked.abs).toBe(0);
  });

  it('changes nothing when the read fails, and stops asking after three', async () => {
    at('2027-01-12T01:50:00Z');
    await run(agencies({ all: POINTS }).fetchImpl);
    at('2027-01-14T01:50:00Z');
    const urls = new Set<string>();
    const down: FetchImpl = async (url) => { urls.add(url); return refused; };
    const counts = await run(down);
    expect(counts).toMatchObject({ read: 0, held: counts.series, throughRba: 0 });
    expect(urls.size).toBe(3);
    expect(figure(await take(down), 'wages')).toMatchObject({ value: 2, provenance: 'kept', kept: { readAt: '2027-01-12T01:50:00.000Z' } });
  });

  it('refuses a part of a series', async () => {
    at('2027-01-12T01:50:00Z');
    await run(agencies({ all: POINTS }).fetchImpl);
    at('2027-01-14T01:50:00Z');
    expect(await run(agencies({ all: POINTS.slice(0, 5) }).fetchImpl)).toMatchObject({ read: 0 });
    expect(figure(await take(agencies().fetchImpl), 'wages').value).toBe(2);
  });

  const OCT: Points = [['2026-09', 4.3], ['2026-10', 4.9]];
  const NOV: Points = [...OCT, ['2026-11', 4.7]];

  it.each([
    ['yesterday\'s daily read', '2027-01-05T01:50:00Z', (fetchImpl: FetchImpl) => run(fetchImpl)],
    ['a page opened that morning', '2027-01-06T00:00:00Z', (fetchImpl: FetchImpl) => take(fetchImpl)],
  ])('%s does not outlast an 11:30am release: a page at 11:35am, before the job, has the new figure', async (_, when, store) => {
    at(when);
    await store(agencies({ all: OCT }).fetchImpl);
    const out = agencies({ abs: { [CPI_KEY]: NOV } });
    at('2027-01-06T00:29:00Z'); // 11:29am: still the latest, and nobody is asked
    expect(figure(await take(out.fetchImpl), 'cpi')).toMatchObject({ value: 4.9, provenance: 'live' });
    at('2027-01-06T00:35:00Z');
    expect(figure(await take(out.fetchImpl), 'cpi')).toMatchObject({ value: 4.7, period: '2026-11', provenance: 'live' });
  });

  it('when the ABS does not answer at 11:35am, the old figure is kept, not live, and says a newer one was due', async () => {
    at('2027-01-05T01:50:00Z');
    await run(agencies({ all: OCT }).fetchImpl);
    at('2027-01-06T00:35:00Z');
    expect(figure(await take(agencies().fetchImpl), 'cpi')).toMatchObject({ value: 4.9, provenance: 'kept', kept: { newerDue: '2027-01-06' } });
    expect(figure(await take(agencies().fetchImpl, false), 'cpi').provenance).toBe('unavailable');
  });

  it('knows 11:30am in winter time too', () => {
    expect(nextAbsReleaseAt('cpi', new Date('2027-01-06T00:30:00Z'))!.toISOString()).toBe('2027-01-27T00:30:00.000Z');
    expect(nextAbsReleaseAt('cpi', new Date('2027-04-10T00:00:00Z'))!.toISOString()).toBe('2027-04-28T01:30:00.000Z');
    expect(nextAbsReleaseAt('housePrices', new Date('2027-01-06T00:00:00Z'))).toBeNull();
  });

  it('on a release day keeps the figure for six hours only, in case the ABS had not put the new one up yet', async () => {
    at('2027-01-06T01:50:00Z');
    await run(agencies({ all: [['2026-09', 4.3], ['2026-10', 4.9]] }).fetchImpl);
    at('2027-01-06T08:00:00Z');
    const later = agencies({ abs: { [CPI_KEY]: [['2026-09', 4.3], ['2026-10', 4.9], ['2026-11', 4.7]] } });
    expect(figure(await take(later.fetchImpl), 'cpi')).toMatchObject({ value: 4.7, period: '2026-11', provenance: 'live' });
  });

  it('while the ABS is switched off and nothing is held, readies the RBA\'s six', async () => {
    expect(await run(agencies().fetchImpl)).toMatchObject({ read: 0, held: 0, throughRba: 6, switchedOff: true });
    const quiet = agencies({ tables: {} });
    expect(figure(await take(quiet.fetchImpl), 'savingRatio')).toMatchObject({ value: 5.1, kept: { via: 'H2' } });
  });
});

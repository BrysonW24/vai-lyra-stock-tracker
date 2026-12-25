import { afterEach, describe, expect, it, vi } from 'vitest';
import connections from '../../../../lyra-harness/connections.json';
import { CHARTS } from '@/lib/world-today/registry';
import { LINK_IDS, linksOf, shortName } from '../links';
import { isQuiet, readLinks, resetConnectionsForTests } from '../read';
import { ROUTE_IDS, routeTitle, routesOf } from '../routes';
import { monthLabel, tabOf } from '../words';
import { count, link, route } from './fixtures';

const answer = (rows: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => rows }) as Response);
const ask = (fetchImpl: typeof fetch, at = 0, ids = ['CM04-CM01', 'EQ02-EQ01']) => readLinks(ids, at, fetchImpl, 'https://db.test', 'anon');

afterEach(resetConnectionsForTests);

describe('the read', () => {
  it('keeps the newest run of the pairs on the list: not one taken off it, and not one left from an older run', async () => {
    const rows = [link('EQ02', 'EQ01', 'linked', 0.9), link('CM04', 'CM01', 'linked', 0.7), link('CM05', 'CM06', 'linked', 0.8)];
    const read = await ask(answer(rows));
    expect(read.status === 'ok' && read.rows.map(({ id }) => id)).toEqual(['CM04-CM01', 'EQ02-EQ01']);
    resetConnectionsForTests();
    const half = await ask(answer([rows[0], { ...rows[1], as_of: '2026-12-23' }]));
    expect(half.status === 'ok' && half.rows.map(({ id }) => id)).toEqual(['EQ02-EQ01']);
  });

  it('says a failure is a failure, and asks again; an empty table is not one', async () => {
    expect((await ask(answer({ message: 'no such table' }, false))).status).toBe('failed');
    expect((await ask(vi.fn(async () => { throw new Error('offline'); }))).status).toBe('failed');
    expect((await ask(answer([]))).status).toBe('empty');
    expect((await readLinks([], 0, fetch, '', '')).status).toBe('none');
  });

  it('asks the database at most once in ten minutes', async () => {
    const fetchImpl = answer([link('CM04', 'CM01', 'linked', 0.7)]);
    await ask(fetchImpl, 0);
    await ask(fetchImpl, 9 * 60_000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await ask(fetchImpl, 11 * 60_000);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('calls a run old after a long weekend, not before', () => {
    expect([isQuiet('2026-12-24', '2026-12-28'), isQuiet('2026-12-24', '2026-12-29')]).toEqual([false, true]);
  });
});

describe('the map', () => {
  it('takes its line from the verdict, however strong the past year looks', () => {
    const { links } = linksOf([link('FX13', 'EQ02', 'not_steady', 0.9), link('EQ01', 'BD04', 'no_link', 0.8), link('CM04', 'CM01', 'linked', 0.31), link('AU18', 'FX01', 'too_few', 0.9)]);
    expect(links.map(({ views }) => views.week)).toEqual([{ state: 'none', unsteady: true }, { state: 'none', unsteady: false }, { state: 'linked', value: 0.31 }, { state: 'early' }]);
  });

  it('says nothing about a pair that was not read, or whose prices stopped', () => {
    const apart = { now: true, a: 6, b: -6 };
    const { links, through } = linksOf([link('CM04', 'CM01', 'linked', 0.7), link('EQ02', 'EQ01', 'linked', 0.9, { missing: ['EQ02'], views: undefined, through: undefined }), link('EQ11', 'CM08', 'linked', 0.5, { through: '2026-12-08' }), link('AU16', 'BD04', 'linked', 0.5, { through: '2026-12-16', apart })]);
    expect(through).toBe('2026-12-24');
    // The RBA's yields are always about a week behind: their strength still counts, what they are doing now does not.
    expect(links.map(({ views }) => views.day.state)).toEqual(['linked', 'unread', 'unread', 'linked']);
    expect(links[3]!.apart).toBeNull();
  });

  it('gives each side its own move when a pair is apart, and only for a pair that is linked', () => {
    const apart = { now: true, a: -10.9, b: 0.3 };
    const [one, two, three] = linksOf([link('EQ30', 'BD04', 'linked', -0.5, { apart }), link('FX13', 'EQ02', 'not_steady', 0.5, { apart }), link('CM04', 'CM01', 'linked', 0.7, { apart: { ...apart, now: false } })]).links;
    expect(one!.apart).toEqual({ same: false, a: '-10.9%', b: 'Up 0.30 points' });
    expect([two!.apart, three!.apart]).toEqual([null, null]);
  });

  it('has a name that fits for every chart on the list', () => {
    const ids = new Set([...connections.links.flat(), ...connections.routes.flatMap((one) => [one.chart, ...one.steps.map(({ chart }) => chart), ...one.slow.map(({ chart }) => chart)])]);
    const names = [...ids].map((id) => shortName(CHARTS.find((chart) => chart.id === id)!));
    expect(names.filter((name) => name.length > 13)).toEqual([]);
    expect(new Set(names).size).toBe(ids.size);
    expect([LINK_IDS.length, ROUTE_IDS.length]).toEqual([connections.links.length, connections.routes.length]);
  });
});

it('has its own name for every chart it shows, so a tile name in the registry never ends up in a sentence', () => {
  const used = new Set([...connections.links.flat(), ...connections.routes.flatMap((one) => [one.chart, one.after_18_months, ...[...one.steps, ...one.slow].map(({ chart }) => chart)])]);
  expect([...used].filter((id) => shortName({ id, name: 'tile', short: 'tile', alone: 'tile' }) === 'tile')).toEqual([]);
});

describe('the routes', () => {
  it('claims nothing under 30 cases, even if a stored row does', () => {
    const [one] = routesOf([route('oil_up', [['FX02', 'down', count(28, 29, 50, 'more')], ['AU06', 'up', count(29, 41, 54, 'more')], ['CM04', 'up', { ...count(0, 0, null, 'too_few'), missing: true }]])]).routes;
    expect(one!.steps.map(({ ahead }) => ahead.week.verdict)).toEqual(['too_few', 'more', 'unread', 'too_few']);
    expect(one!.steps[3]!.ahead.day.span).toBe('6 months');
  });

  it('never shows a chart that was not read as a count of nothing', () => {
    const missing = { ...count(0, 0, null, 'too_few'), missing: true as const };
    const read = (steps: Parameters<typeof route>[1], more: Parameters<typeof route>[2] = {}) => routesOf([route('oil_up', steps, more)]).routes[0]!;
    const cause = read([['FX02', 'down', missing]], { cases: 0, since: null, after_18_months: { chart: 'AU01', cases: [], missing: true } });
    expect(cause).toMatchObject({ times: 'Not read this time', cases: { day: null, week: null, month: null }, long: { unread: 'Oil' } });
    // Every chart that follows was missing, but the trigger itself was read.
    expect(read([['FX02', 'down', missing]])).toMatchObject({ times: '41 times since Dec 2016', cases: { week: null }, long: { unread: null } });
    expect(read([['FX02', 'down', missing], ['AU06', 'up', count(3, 12, 54, 'too_few')]]).cases.week).toBe(12);
    // A route that never fired is a count of nothing, and says so.
    expect(read([['FX02', 'down', count(0, 0, 50, 'too_few')]], { cases: 0 })).toMatchObject({ times: '0 times since Dec 2016', cases: { week: 0 } });
    expect(read([], { after_18_months: { chart: 'AU01', cases: [], missing: true } }).long.unread).toBe('ASX 200');
  });

  it('says the trigger in plain words, in percent or in points', () => {
    const read = (chart: string, move: number, name: string) => routesOf([route('x', [], { chart, move, name })]).routes[0]!;
    expect(read('CM01', 15, 'Oil jumps')).toMatchObject({ trigger: 'Oil up 15% in 20 days', times: '41 times since Dec 2016', title: 'If oil jumps' });
    expect(read('BD04', 0.4, 'US yields jump').trigger).toBe('US 10 year up 0.4 points in 20 days');
    expect(read('EQ26', -12, 'Chips fall').trigger).toBe('Chips down 12% in 20 days');
    expect(routeTitle('US yields jump')).toBe('If US yields jump');
  });

  it('knows a central bank’s rate from a market yield', () => {
    const [one] = routesOf([route('oil_up', [['AU16', 'up', count(1, 2, 50, 'too_few')], ['AU18', 'up', count(1, 2, 50, 'too_few')], ['AU06', 'up', count(1, 2, 50, 'too_few')]])]).routes;
    expect([one!.kind, ...one!.steps.map(({ kind }) => kind)]).toEqual(['commodity', 'rates', 'currency', 'shares', 'bank']);
  });
});

it('reads a tab from the address, and falls back to the week', () => {
  expect([tabOf('long'), tabOf('month'), tabOf('year'), tabOf(['day'])]).toEqual(['long', 'month', 'week', 'week']);
  expect(monthLabel('2016-12-27')).toBe('Dec 2016');
});

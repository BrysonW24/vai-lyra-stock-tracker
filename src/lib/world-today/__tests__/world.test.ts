import { describe, expect, it } from 'vitest';
import registry from '../../../../lyra-harness/indicators.json';
import { CHARTS, publishersOf } from '../registry';
import { factsOf, nextRead, sourcesDown, worldOf } from '../world';
import { averageWords, changeWords, highWords, levelLabel, levelWords, moveWords, recordNotice, recordWords } from '../words';
import { chart, charts, classes, record, row, run, summary } from './fixtures';

const build = (...given: Parameters<typeof run>) => worldOf(run(...given), charts, classes);
const tiles = (world: ReturnType<typeof worldOf>) => Object.fromEntries(world.markets.flatMap(({ groups }) => groups.flatMap((group) => group.tiles)).map((tile) => [tile.id, tile]));
const change = (event: string, dir: 'up' | 'down' = 'up', verdict = 'no_better_than_usual') => ({ event, dir, record: record(verdict) });

describe('the world today', () => {
  it('counts what the registry holds', () => {
    const world = worldOf(run([]));
    expect(world.charts).toBe(registry.charts.length);
    expect(world.markets.flatMap(({ groups }) => groups.flatMap((group) => group.tiles)).map(({ id }) => id).sort()).toEqual(CHARTS.map(({ id }) => id).sort());
  });

  it('groups by market, and cuts the US sectors out of shares', () => {
    expect(build([]).markets.map(({ title, groups }) => [title, groups.map((group) => [group.title, group.tiles.map(({ short }) => short)])])).toEqual([
      ['Shares', [['World shares', ['Alpha', 'Beta index']], ['US sectors', ['Energy']]]],
      ['Currencies', [['Currencies', ['Yuan']]]],
      ['Bonds and rates', [['Bonds and rates', ['Ten year yield']]]],
    ]);
  });

  it('shows no direction for a chart that is late, stuck or not stored, whatever its last day said', () => {
    const shown = tiles(build([row('A'), row('D', { as_of: '2026-12-16' }), row('E')], summary({}, { not_current: [{ chart: 'Ten year yield', why: 'behind' }, { chart: 'Yuan', why: 'not_updating' }] })));
    expect(['A', 'B', 'D', 'E'].map((id) => [shown[id]!.state, shown[id]!.trends.w])).toEqual([['ok', 'flat'], ['none', null], ['late', null], ['stuck', null]]);
  });

  it('takes a reason it does not know, or none at all, as late', () => {
    const shown = tiles(build([row('A'), row('B', { stale: 'a_later_reason' }), row('C'), row('E')], summary({}, { not_current: [{ chart: 'Alpha index', why: 'not_read' }, { chart: 'US energy fund' }] })));
    expect(['A', 'B', 'C', 'E'].map((id) => [shown[id]!.state, shown[id]!.trends.w])).toEqual([['late', null], ['late', null], ['late', null], ['ok', 'flat']]);
  });

  it('names a source that could not be read, and says nothing on a normal day or for a summary stored earlier', () => {
    expect(sourcesDown(summary({}, { sources_down: [{ source: 'European Central Bank', charts: 20 }, { source: 'RBA', charts: 1 }] }))).toBe('Could not be read: European Central Bank (20 charts), RBA (1 chart).');
    expect([sourcesDown(summary({}, { sources_down: [] })), sourcesDown(summary())]).toEqual([null, null]);
  });

  it('lists only what turned in this run: a shut exchange keeps yesterday’s turn', () => {
    const { changed } = build([
      row('A', { changed_today: [change('daily_trend_up'), change('monthly_trend_up')] }),
      row('B', { as_of: '2026-12-23', written_at: '2026-12-23T21:12:00Z', changed_today: [change('weekly_trend_down', 'down')] }),
      row('C', { changed_today: [change('crossed_below_200d', 'down'), change('momentum_turning_up')] }),
      row('E', { changed_today: [change('momentum_turning_up')] }),
    ]);
    expect(changed.charts).toBe(2);
    expect(changed.lead).toBe('Alpha: month trend now rising');
    expect(build([row('C', { changed_today: [change('crossed_below_200d', 'down')] })]).changed.lead).toBe('US energy: below its 200 day average');
    expect(changed.groups.map(({ title, parts }) => [title, parts.map((part) => [part.title, part.turns.map(({ short }) => short)])])).toEqual([
      ['Trend turned', [['Month', ['Alpha']], ['Day', ['Alpha']]]],
      ['Crossed an average', [['200 day', ['US energy']]]],
    ]);
  });

  it('counts no turn on a chart that is late', () => {
    const late = summary({}, { not_current: [{ chart: 'Alpha index', why: 'behind' }] });
    expect(build([row('A', { changed_today: [change('monthly_trend_up')] })], late).changed).toMatchObject({ charts: 0, lead: null, groups: [] });
  });

  it('takes the largest move of each market, and never mixes points with percent', () => {
    const { moves } = build([row('A', { chg20: 2 }), row('C', { chg20: -9.04 }), row('D', { unit: 'points', chg20: 40 }), row('E', { chg20: null })]);
    expect(moves.map(({ short, text }) => [short, text])).toEqual([['US energy', '-9.0%']]);
  });

  it('names a pair only when both moved against their usual link', () => {
    const divergence = { with: 'C', corr: 0.6, z: 1.4, pair_z: -1.8, diverging: true };
    expect(build([row('A', { divergence }), row('C', { chg20: -7 })]).pair).toMatchObject({ same: true, moves: [{ text: '+3.5%' }, { text: '-7.0%' }] });
    expect(build([row('A', { divergence: { ...divergence, diverging: false } }), row('C')]).pair).toBeNull();
  });

  it('closes to the last US session, also when the US was shut', () => {
    expect(build([]).day).toBe('2026-12-24');
    expect(build([], summary({ as_of: '2026-12-25' }, { exchanges_closed: [{ exchange: 'US', status: 'closed', last_session: '2026-12-24' }] })).day).toBe('2026-12-24');
  });
});

describe('one chart', () => {
  const facts = (id: string, ...given: Parameters<typeof run>) => factsOf(id, run(...given), charts)!;

  it('says its figure, its direction, what turned and where it sits', () => {
    expect(facts('A', [row('A', { close: 7430.93, changed_today: [change('crossed_above_50d')] })])).toMatchObject({
      state: 'ok', day: '2026-12-24', level: '7,430.93', move: { text: '+3.5%', tone: 'up' }, trends: { d: 'up', w: 'flat', m: 'down' },
      changes: [{ title: 'Crossed above its 50 day average' }],
      gaps: [{ value: '0.3% above' }, { value: '2.0% below' }, { value: '5.0% below' }],
      source: 'Yahoo',
    });
  });

  it('keeps only the last figure and its day when it is late', () => {
    const late = facts('D', [row('D', { as_of: '2026-12-16', close: 4.668, unit: 'points' })], summary({}, { not_current: [{ chart: 'Ten year yield', why: 'behind' }] }));
    expect(late).toMatchObject({ state: 'late', day: '2026-12-16', level: '4.668%', move: null, changes: [], gaps: [], waitingOn: 'the RBA', source: 'Source: RBA 2026' });
  });

  it('has a page for every chart, stored or not, and for nothing else', () => {
    for (const { id } of CHARTS) expect(factsOf(id, null)).toMatchObject({ id, state: 'none', level: null });
    expect(['nope', ...registry.etfs.map(({ id }) => id)].filter((id) => factsOf(id, null))).toEqual([]);
  });

  it('says who published the figures behind Lyra’s own sums', () => {
    expect(['BD09', 'VI02', 'VI06', 'BD04'].map((id) => factsOf(id, null)!.source)).toEqual(['Worked out by Lyra from US Treasury figures', 'Worked out by Lyra from Yahoo prices', 'Worked out by Lyra from Yahoo prices', 'US Treasury']);
  });

  it('names both sources of one yield less another, and none it does not know', () => {
    const pair = [chart('Y1', 'US', { source: 'treasury' }), chart('Y2', 'Japan', { source: 'mof' }), chart('Y3', 'Gap', { source: 'derived', series: 'Y1-Y2' }), chart('Y4', 'New', { source: 'a_later_source' })];
    expect(factsOf('Y3', null, pair)!.source).toBe('Worked out by Lyra from US Treasury and Ministry of Finance Japan figures');
    expect(factsOf('Y3', null, pair)!.waitingOn).toBe('the US Treasury and the Ministry of Finance Japan');
    expect(factsOf('Y4', null, pair)).toMatchObject({ source: undefined, waitingOn: null });
  });

  it('has a source to name for every chart of the registry', () => {
    expect(CHARTS.filter((one) => publishersOf(one).length === 0).map(({ source }) => source)).toEqual([]);
  });
});

describe('the words', () => {
  const points = chart('P', 'Yield', { unit: 'points', kind: 'yield' });
  it('writes each kind of figure as itself', () => {
    expect([
      levelWords(2.17, points), levelWords(0.5, { ...points, kind: 'curve' }), levelWords(6.7052, charts[4]!), levelWords(3.512, chart('G', 'Gas')),
      levelWords(61.4, { ...points, kind: 'breadth', series: 'US above200' }), levelWords(-40, { ...points, kind: 'breadth', series: 'US hilo' }),
      levelWords(7, { ...points, kind: 'breadth', series: 'ASX sectors above200', members: Array.from({ length: 11 }, String) }),
    ]).toEqual(['2.17%', '0.50 points', '6.7052', '3.512', '61.4%', '-40', '7 of 11']);
  });
  it('names each kind of figure for what it is', () => {
    const stress = { ...points, kind: 'index' };
    const gap = { ...points, kind: 'spread' };
    const fixing = chart('R', 'Rate', { kind: 'fx', source: 'ecb_fx' });
    expect([levelWords(0.53, stress), levelWords(1.62, gap)]).toEqual(['0.53', '1.62 points']);
    expect([stress, gap, fixing, { ...fixing, source: 'yahoo' }].map(levelLabel)).toEqual(['Level', 'Gap between the two yields', 'Reference rate', 'Close']);
  });
  it('writes a move in points without a sign, and a move of almost nothing as nought', () => {
    expect([moveWords(0.05, points), moveWords(-0.05, points), moveWords(0, points), moveWords(-0.04, charts[0]!), moveWords(12, charts[0]!)]).toEqual(['Up 0.05 points', 'Down 0.05 points', 'No change', '0.0%', '+12.0%']);
    expect([averageWords(-0.13, 'below', points), highWords(0, points), highWords(-0.33, points)]).toEqual(['0.13 below', 'At the high', '0.33 below']);
  });
  it('claims a record only when the strict rule does', () => {
    expect([record('too_few_cases', 17), record('better_than_usual'), record('worse_than_usual'), record('no_better_than_usual'), record('no_better_than_usual', 44, 30, 68, 68)].map(recordWords)).toEqual(['Too few to say', 'More often than usual', 'Less often than usual', 'No better than usual', 'Same as usual']);
    expect(recordNotice({ charts: 0, better: [], worse: [] })).toBeNull();
    expect(recordNotice({ charts: 3, better: [], worse: ['US highs'] })).toEqual({ headline: 'No turn here beats its usual record', lines: ['After past turns like these, prices did not clearly keep going more often than usual.', 'US highs carried on less often than usual.'] });
    expect(recordNotice({ charts: 3, better: ['Gold', 'Corn'], worse: [] })).toMatchObject({ headline: 'Gold and Corn beat their usual record', lines: ['After past turns like this, prices kept going more often than usual.', expect.stringContaining('by luck')] });
  });
  it('has no words for an event it does not know', () => {
    expect(changeWords({ event: 'volume_spike', dir: 'up' })).toBeNull();
  });
  it('says when the next read is on the days without one, in summer and winter', () => {
    expect(nextRead(new Date('2026-12-27T01:00:00Z'))).toBe('Next read: Tuesday, about 8:15am.');
    expect(nextRead(new Date('2026-07-06T01:00:00Z'))).toBe('Next read: Tuesday, about 7:15am.');
    expect(nextRead(new Date('2026-12-24T22:00:00Z'))).toBeNull();
  });
});

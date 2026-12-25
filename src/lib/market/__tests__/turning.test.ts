import { beforeEach, describe, expect, it, vi } from 'vitest';
import { held, holdingUpOf, holdingWords, nameSpots, threeWeeksBefore, turningOf, turningPicture, type HeldDay, type PlacedTheme, type TurningTheme } from '@/lib/market/turning';
import { readTurning, resetTurningForTests } from '@/lib/market/turning-read';

const then: HeldDay = ['2026-12-02', 77, 99];
const words = (before: number, now: number, of = 100) => holdingWords([['2026-12-02', before, of], ['2026-12-23', now, of]]);

describe('how many are holding up', () => {
  it('says which way it went and which side of half it is on', () => {
    expect(holdingWords([then, ['2026-12-23', 58, 99]])).toBe('Fewer are holding up than three weeks ago, but still more than half.');
    expect(words(60, 40)).toBe('Fewer are holding up than three weeks ago, and less than half.');
    expect(words(20, 40)).toBe('More are holding up than three weeks ago, but still less than half.');
    expect(words(40, 60)).toBe('More are holding up than three weeks ago, and more than half.');
    expect(words(51, 50)).toBe('About as many are holding up as three weeks ago, exactly half.');
  });

  it('compares with a close three weeks back, and with nothing when there is none near it', () => {
    expect(threeWeeksBefore([['2026-12-01', 1, 2], ['2026-12-03', 1, 2], ['2026-12-23', 1, 2]])?.[0]).toBe('2026-12-01');
    expect(threeWeeksBefore([['2026-11-01', 1, 2], ['2026-12-23', 1, 2]])).toBeNull();
    expect(holdingWords([['2026-12-22', 1, 2], ['2026-12-23', 3, 4]])).toBe('More than half are holding up.');
  });

  it('places each close by its day, so weeks and days share one line', () => {
    const line = held([['2026-01-05', 1, 2], ['2026-12-03', 1, 2], ['2026-12-13', 1, 4], ['2026-12-23', 1, 2]], '1M');
    expect(line.map(({ x }) => x)).toEqual([0, 50, 100]);
    expect(line[1]!.share).toBe(25);
  });

  it('takes the stored figures only whole', () => {
    expect(holdingUpOf({ names: 99, days: [then, ['2026-12-23', 58, 99]] })?.days).toHaveLength(2);
    for (const bad of [undefined, null, {}, { names: 99, days: [] }, { names: 99, days: [then, ['2026-12-23', 100, 99]] }, { names: 99, days: [then, ['2026-12-23', null, 99]] }]) expect(holdingUpOf(bad)).toBeNull();
  });
});

const theme = (name: string, ahead: number, week: number): TurningTheme => ({ theme: name, companies: 9, counted: 9, points: [{ on: '2026-12-16', ahead: ahead - 1, week: week - 1 }, { on: '2026-12-23', ahead, week }] });
const THEMES = [theme('cybersecurity', -7, 5), theme('quantum-computing', 18, 6), theme('power-grid', 6, 4), theme('semiconductors', 7, -5), theme('space-economy', 2, 1), { ...theme('fusion-energy', 0, 0), points: [] }];

describe('ahead or behind, and turning', () => {
  const picture = turningPicture({ asOf: '2026-12-23', themes: THEMES });

  it('names the ones gaining most, in two groups, and counts the rest', () => {
    expect(picture.answer).toEqual(['Behind but turning up: Cyber.', 'Ahead and still gaining: Quantum, Power Grid and 1 more.']);
    expect(picture.placed.filter(({ named }) => named).map(({ name }) => name)).toEqual(['Cyber', 'Quantum', 'Power Grid']);
    expect(picture.missing).toEqual(['Fusion']);
    expect(turningPicture({ asOf: '2026-12-23', themes: [theme('power-grid', 6, -1)] }).answer).toEqual(['No theme clearly gained on the index this week.']);
    // A week much like the index's own is not a gain, and one theme is not "1 themes".
    const level = turningPicture({ asOf: '2026-12-23', themes: [theme('cybersecurity', -7, 0.02)] });
    expect(level.answer).toEqual(['No theme clearly gained on the index this week.']);
    expect(level.label).toMatch(/^1 theme against .*Cyber -7\.0, level\.$/);
  });

  it('puts behind on the left and gaining at the top, and every point clear of the edges and the corner words', () => {
    const now = (id: string) => picture.placed.find((one) => one.theme === id)!.at.at(-1)!;
    expect(now('cybersecurity').x).toBeLessThan(50);
    expect(now('cybersecurity').y).toBeLessThan(50);
    expect(now('semiconductors').x).toBeGreaterThan(50);
    expect(now('semiconductors').y).toBeGreaterThan(50);
    for (const { at } of picture.placed) for (const { x, y } of at) expect(x >= 5.9 && x <= 94.1 && y >= 15.9 && y <= 84.1).toBe(true);
  });

  it('puts each name by its own dot, clear of the other dots, and leaves one with no clear spot off', () => {
    const at = (name: string, x: number, y: number, named = true): PlacedTheme => ({ theme: name, name, at: [{ x, y }], now: { on: '2026-12-23', ahead: 0, week: 0 }, named });
    const [alone, apart, unnamed] = [nameSpots([at('Cyber', 30, 30)], 204), nameSpots([at('Cyber', 30, 30), at('Chips', 38, 30)], 204), nameSpots([at('Cyber', 30, 30, false)], 204)];
    expect(alone.get('Cyber')).toEqual({ side: 'right', down: 0 });
    // Another dot stands to its right, so it goes elsewhere, and the two names never take one spot.
    expect(apart.get('Cyber')?.side).not.toBe('right');
    expect(apart.get('Chips')).toEqual({ side: 'right', down: 0 });
    expect(unnamed.size).toBe(0);
    // At one height on opposite sides of the chart, neither moves for the other.
    const sides = nameSpots([at('Nuclear', 20, 30), at('Power Grid', 80, 30)], 204);
    expect([sides.get('Nuclear'), sides.get('Power Grid')]).toEqual([{ side: 'right', down: 0 }, { side: 'left', down: 0 }]);
    const crowd = [at('Cyber', 30, 45), ...[-12, -6, 0, 6, 12].flatMap((dx) => [-8, 0, 8].map((dy) => at(`d${dx}/${dy}`, 30 + dx, 45 + dy + 1, false)))];
    expect(nameSpots(crowd, 204).get('Cyber')).toBeNull();
  });

  it('never lets two names meet, with four dots close together', () => {
    const dots = [['Nuclear', 40, 38], ['Cyber', 44, 42], ['Quantum', 42, 46], ['Robotics', 47, 36]] as const;
    const spots = nameSpots(dots.map(([name, x, y]) => ({ theme: name, name, at: [{ x, y }], now: { on: '2026-12-23', ahead: 0, week: 1 }, named: true })), 204);
    for (const width of [254, 309, 420]) {
      const boxes = dots.flatMap(([name, x, y]) => {
        const spot = spots.get(name);
        if (!spot) return [];
        const [dot, room, middle] = [(x / 100) * width, name.length * 7, (y / 100) * 204 + spot.down];
        const left = { right: dot + 8, left: dot - 8 - room, middle: dot - room / 2 }[spot.side];
        return [{ left, right: left + room, top: middle - 8, foot: middle + 8 }];
      });
      expect(boxes.length).toBeGreaterThan(1);
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(a.left < b.right && b.left < a.right && a.top < b.foot && b.top < a.foot).toBe(false)));
    }
  });

  it('refuses figures in another shape, and a day with no theme drawn', () => {
    expect(turningOf({ as_of: '2026-12-23', themes: THEMES })?.themes).toHaveLength(6);
    expect(turningOf({ as_of: '2026-12-23', themes: [{ ...THEMES[0]!, points: [] }] })).toBeNull();
    expect(turningOf({ themes: THEMES })).toBeNull();
    const bad = turningOf({ as_of: '2026-12-23', themes: [THEMES[1], { ...THEMES[0]!, points: [{ on: '2026-12-23', ahead: null, week: 1 }] }] })!;
    expect(turningPicture(bad).missing).toEqual(['Cyber']);
  });
});

describe('reading them', () => {
  beforeEach(resetTurningForTests);
  const answer = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body })) as unknown as typeof fetch;
  const read = (fetchImpl: typeof fetch, now = 0) => readTurning(now, fetchImpl, 'https://db.test', 'anon');

  it('reads the newest evening once and keeps it ten minutes', async () => {
    const ask = answer([{ as_of: '2026-12-23', summary: { holding_up: { names: 99, days: [then, ['2026-12-23', 58, 99]] }, themes_against_index: { as_of: '2026-12-23', themes: THEMES } } }]);
    expect(await read(ask)).toMatchObject({ status: 'ok', holding: { names: 99 }, turning: { asOf: '2026-12-23' } });
    await read(ask, 60_000);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('shows the newest evening that has each figure when a later one could not be worked out', async () => {
    const day = (on: string, holding: unknown, themes: unknown) => ({ as_of: on, summary: { holding_up: holding, themes_against_index: { as_of: on, themes } } });
    const none = THEMES.map((one) => ({ ...one, points: [] }));
    const good = { names: 99, days: [then, ['2026-12-22', 58, 99]] };
    const ask = answer([day('2026-12-23', { as_of: null, names: 99, days: [] }, none), day('2026-12-22', good, none), day('2026-12-21', { ...good, days: [then, ['2026-12-21', 60, 99]] }, THEMES)]);
    expect(await read(ask)).toMatchObject({ status: 'ok', holding: { days: [then, ['2026-12-22', 58, 99]] }, turning: { asOf: '2026-12-21' } });
  });

  it('tells no database, a figure not stored yet and a read that failed apart, and never keeps a failure', async () => {
    expect(await read(answer(null, false))).toEqual({ status: 'failed' });
    expect(await read((async () => { throw new Error('down'); }) as typeof fetch)).toEqual({ status: 'failed' });
    expect(await read(answer([{ as_of: '2026-12-23', summary: { charts: 200 } }]))).toEqual({ status: 'waiting' });
    expect(await readTurning(0, answer([]), undefined, undefined)).toEqual({ status: 'none' });
  });
});

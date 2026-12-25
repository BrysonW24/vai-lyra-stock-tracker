import { beforeEach, describe, expect, it, vi } from 'vitest';
import { held, holdingUpOf, holdingWords, nameTops, threeWeeksBefore, turningOf, turningPicture, type HeldDay, type TurningTheme } from '@/lib/market/turning';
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
    expect(turningPicture({ asOf: '2026-12-23', themes: [theme('power-grid', 6, -1)] }).answer).toEqual(['No theme gained on the index this week.']);
  });

  it('puts behind on the left and gaining at the top, and every point clear of the edges and the corner words', () => {
    const now = (id: string) => picture.placed.find((one) => one.theme === id)!.at.at(-1)!;
    expect(now('cybersecurity').x).toBeLessThan(50);
    expect(now('cybersecurity').y).toBeLessThan(50);
    expect(now('semiconductors').x).toBeGreaterThan(50);
    expect(now('semiconductors').y).toBeGreaterThan(50);
    for (const { at } of picture.placed) for (const { x, y } of at) expect(x >= 5.9 && x <= 94.1 && y >= 15.9 && y <= 84.1).toBe(true);
  });

  it('keeps names a line apart and inside the box', () => {
    expect(nameTops([50, 52, 120], 204)).toEqual([50, 66, 120]);
    expect(nameTops([195, 190], 204)).toEqual([176, 160]);
  });

  it('refuses figures in another shape, and a day with no theme drawn', () => {
    expect(turningOf({ as_of: '2026-12-23', themes: THEMES })?.themes).toHaveLength(6);
    expect(turningOf({ as_of: '2026-12-23', themes: [{ ...THEMES[0]!, points: [] }] })).toBeNull();
    expect(turningOf({ themes: THEMES })).toBeNull();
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

  it('tells no database, a figure not stored yet and a read that failed apart, and never keeps a failure', async () => {
    expect(await read(answer(null, false))).toEqual({ status: 'failed' });
    expect(await read((async () => { throw new Error('down'); }) as typeof fetch)).toEqual({ status: 'failed' });
    expect(await read(answer([{ as_of: '2026-12-23', summary: { charts: 200 } }]))).toEqual({ status: 'waiting' });
    expect(await readTurning(0, answer([]), undefined, undefined)).toEqual({ status: 'none' });
  });
});

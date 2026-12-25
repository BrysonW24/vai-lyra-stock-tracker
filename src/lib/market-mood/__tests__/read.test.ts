import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bandOf, moodSchema, moodWord, whyMissing } from '../mood';
import { readMarketMood, readMoodPast, resetMarketMoodForTests } from '../read';

const NOW = Date.parse('2026-12-24T22:00:00Z');
const URL_BASE = 'https://db.test';
/** A day's mood as workers/indicators/mood.py stores it, every field it writes included. Made-up scores. */
const part = (key: string, score: number | null, more = {}) => ({ part: key, score, measure: score === null ? null : 1.23, unit: 'percent', as_of: '2026-12-23', source: 'Yahoo Finance', from: ['SPY'], why: score === null ? 'not_read' : null, ...more });
const mood = (as_of: string, reading: number | null, calm: number | null = 62.6) => ({
  as_of, reading, parts_used: calm === null ? 4 : 5, parts_total: 5,
  parts: [part('trend', 31.4), part('calm', calm), part('spread', 47.5), part('shares_or_bonds', 55.1), part('appetite', 23.2)],
});
const answers = (rows: unknown, ok = true) => vi.fn(async (_address: string) => ({ ok, json: async () => rows }) as Response);
const latest = (fetchImpl: ReturnType<typeof answers>, now = NOW) => readMarketMood(now, fetchImpl as unknown as typeof fetch, URL_BASE, 'key');
const past = (fetchImpl: ReturnType<typeof answers>, index: Parameters<typeof readMoodPast>[4] = async () => null) => readMoodPast(NOW, fetchImpl as unknown as typeof fetch, URL_BASE, 'key', index);

beforeEach(resetMarketMoodForTests);
afterEach(() => vi.restoreAllMocks());

describe('the newest Market mood', () => {
  it('is the stored one, its reading as stored and not worked out again', async () => {
    const read = await latest(answers([{ mood: mood('2026-12-23', 44) }, { mood: mood('2026-12-22', 47) }]));
    if (read.status !== 'ok') throw new Error(read.status);
    expect([read.latest.as_of, read.latest.reading, read.before?.reading]).toEqual(['2026-12-23', 44, 47]);
    expect(read.latest.parts.map(({ score }) => score)).toEqual([31.4, 62.6, 47.5, 55.1, 23.2]);
  });

  it('passes over summaries kept before there was a mood, and never reads one as a nought', async () => {
    expect(await latest(answers([{ mood: null }, { mood: null }]))).toEqual({ status: 'empty' });
    resetMarketMoodForTests();
    const read = await latest(answers([{ mood: null }, { mood: mood('2026-12-22', 47) }]));
    expect(read.status === 'ok' && read.latest.as_of).toBe('2026-12-22');
  });

  it('keeps a part with no score as missing, and finds the last day that had a reading', async () => {
    // A US holiday repeats the day before it: the same day is not an earlier one.
    const read = await latest(answers([{ mood: mood('2026-12-23', null, null) }, { mood: mood('2026-12-23', null, null) }, { mood: mood('2026-12-22', null, null) }, { mood: mood('2026-12-21', 51) }]));
    if (read.status !== 'ok') throw new Error(read.status);
    expect(read.latest.reading).toBeNull();
    expect(read.latest.parts[1]).toMatchObject({ part: 'calm', score: null, why: 'not_read' });
    expect(read.before?.as_of).toBe('2026-12-21');
  });

  it('keeps the reading of a close stored twice when the second run, after a US holiday, had a fault', async () => {
    const read = await latest(answers([{ mood: mood('2026-12-23', null, null) }, { mood: mood('2026-12-23', 44) }, { mood: mood('2026-12-22', 47) }]));
    if (read.status !== 'ok') throw new Error(read.status);
    expect([read.latest.as_of, read.latest.reading, read.before?.as_of]).toEqual(['2026-12-23', 44, '2026-12-22']);
    const kept = await past(answers([{ day: '2026-12-23', reading: null }, { day: '2026-12-23', reading: 44 }, { day: '2026-12-22', reading: 47 }]));
    expect(kept?.readings).toEqual([47, 44]);
  });

  it('says a read failed, and asks again next time', async () => {
    expect(await latest(answers([], false))).toEqual({ status: 'failed' });
    expect(await latest(answers({ message: 'no' }))).toEqual({ status: 'failed' });
    // A score out of range is not drawn as if it were real.
    expect(await latest(answers([{ mood: { ...mood('2026-12-23', 440) } }]))).toEqual({ status: 'failed' });
    expect((await latest(answers([{ mood: mood('2026-12-23', 44) }]))).status).toBe('ok');
  });

  it('is asked for once in ten minutes, and not at all with no database', async () => {
    const asked = answers([{ mood: mood('2026-12-23', 44) }]);
    await latest(asked);
    await latest(asked, NOW + 9 * 60_000);
    expect(asked).toHaveBeenCalledTimes(1);
    await latest(asked, NOW + 11 * 60_000);
    expect(asked).toHaveBeenCalledTimes(2);
    expect(await readMarketMood(NOW, asked as unknown as typeof fetch, undefined, undefined)).toEqual({ status: 'none' });
    expect(asked).toHaveBeenCalledTimes(2);
  });

  it('needs each of the five parts once', () => {
    const whole = mood('2026-12-23', 44);
    expect(moodSchema.safeParse(whole).success).toBe(true);
    expect(moodSchema.safeParse({ ...whole, parts: whole.parts.slice(1) }).success).toBe(false);
    expect(moodSchema.safeParse({ ...whole, parts: [...whole.parts.slice(1), whole.parts[1]] }).success).toBe(false);
  });
});

describe('the past readings', () => {
  it('are oldest first, one a US close, with the index on the same days and a gap where it has none', async () => {
    const rows = [{ day: '2026-12-23', reading: 44 }, { day: '2026-12-23', reading: 44 }, { day: '2026-12-22', reading: null }, { day: '2026-12-21', reading: 51 }, { day: null, reading: null }];
    const index = vi.fn(async () => ({ dates: ['2026-12-18', '2026-12-21', '2026-12-23'], closes: [5990, 6000, 6060] }));
    expect(await past(answers(rows), index)).toEqual({ days: ['2026-12-21', '2026-12-22', '2026-12-23'], readings: [51, null, 44], index: [6000, null, 6060] });
    expect(index).toHaveBeenCalledWith('^GSPC');
  });

  it('put back a close the job never ran for, with no reading, from the days the index traded', async () => {
    const index = async () => ({ dates: ['2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'], closes: [5990, 6000, 6030, 6060, 6070] });
    expect(await past(answers([{ day: '2026-12-23', reading: 44 }, { day: '2026-12-21', reading: 51 }]), index)).toEqual({ days: ['2026-12-21', '2026-12-22', '2026-12-23'], readings: [51, null, 44], index: [6000, 6030, 6060] });
  });

  it('stop a year back, and stand without the index when it cannot be read', async () => {
    expect(await past(answers([{ day: '2026-12-23', reading: 44 }, { day: '2025-12-23', reading: 60 }, { day: '2025-12-19', reading: 70 }]))).toEqual({ days: ['2025-12-23', '2026-12-23'], readings: [60, 44], index: null });
  });

  it('tell none kept yet from a failed read', async () => {
    expect(await past(answers([{ day: null, reading: null }]))).toEqual({ days: [], readings: [], index: null });
    resetMarketMoodForTests();
    expect(await past(answers([], false))).toBeNull();
  });
});

describe('the words', () => {
  it.each([[0, 'Very nervous'], [19, 'Very nervous'], [20, 'Nervous'], [39, 'Nervous'], [40, 'Even'], [59, 'Even'], [60, 'Confident'], [79, 'Confident'], [80, 'Very confident'], [100, 'Very confident']])('%i is %s', (reading, word) => {
    expect(moodWord(reading)).toBe(word);
    expect(bandOf(reading)).toBeLessThanOrEqual(4);
  });

  it('say why a part is missing, with the day its prices stopped', () => {
    const say = (more: object) => whyMissing({ part: 'shares_or_bonds', score: null, as_of: null, source: 'Yahoo Finance', why: 'not_read', ...more }, (day) => `<${day}>`);
    expect(say({})).toBe('Shares or bonds could not be read for this close, so it is left out of the average.');
    expect(say({ why: 'behind', as_of: '2026-12-22' })).toBe('Shares or bonds has prices only to <2026-12-22>, so it is left out of the average.');
    expect(say({ why: 'too_short' })).toBe('Shares or bonds has too few past days to compare with, so it is left out of the average.');
  });
});

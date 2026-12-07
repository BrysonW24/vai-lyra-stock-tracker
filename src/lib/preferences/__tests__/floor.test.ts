import { describe, expect, it } from 'vitest';
import cases from '../../../../lyra-evals/messaging/exam/cases.json';
import { floorFor, questionDue, recordAnswer, type Answers, type Reader } from '../floor';
import { normaliseProfile } from '../profile';

const NOW = Date.parse('2026-12-07T00:00:00Z');
const DAY = 86_400_000;

const reader = (raw: Record<string, unknown> = {}, extra: Partial<Reader> = {}): Reader => ({ profile: normaliseProfile(raw, NOW), ...extra });
const tapped = (pairs: Record<string, string>, atMs = NOW): Answers =>
  Object.entries(pairs).reduce<Answers>((answers, [key, value]) => recordAnswer(answers, key as never, value, atMs), {});
const ALL = { cues: 'yes', calls: 'yes', risk: 'balanced', horizon: 'months', goal: 'grow', size: '5 to 10%' };

describe('the preference floor', () => {
  it('asks for a pick, then names, then a yes - one question at a time', () => {
    expect(floorFor(1, reader(), NOW).ask?.key).toBe('picks');
    expect(floorFor(1, reader({ capTiers: ['mega'] }), NOW).met).toBe(true);
    expect(floorFor(2, reader({ capTiers: ['mega'] }), NOW).ask?.key).toBe('names');
    expect(floorFor(2, reader({ holdings: ['NVDA'] }), NOW).ask?.key).toBe('cues');
    expect(floorFor(2, reader({}, { watched: ['AMD'] }), NOW).ask?.key).toBe('cues');
    expect(floorFor(2, reader({ holdings: ['NVDA'], answers: tapped({ cues: 'yes' }) }), NOW).met).toBe(true);
  });

  it('takes no for an answer and does not ask again while it is fresh', () => {
    expect(floorFor(2, reader({ holdings: ['NVDA'], answers: tapped({ cues: 'no' }) }), NOW)).toEqual({ met: false, ask: null });
  });

  it('counts only tapped, dated, offered answers, for six months', () => {
    // A pre-filled form value carries no tap and no date.
    expect(floorFor(2, reader({ holdings: ['NVDA'], answers: { cues: { value: 'yes' } }, risk: 'balanced' }), NOW).ask?.key).toBe('cues');
    expect(normaliseProfile({ answers: { risk: { value: 'yolo', at: '2026-12-01T00:00:00Z' }, extra: 1 } }, NOW).answers).toEqual({});
    expect(floorFor(2, reader({ holdings: ['NVDA'], answers: tapped({ cues: 'yes' }, NOW - 190 * DAY) }), NOW).ask?.key).toBe('cues');
  });

  it('keeps direct calls to the founder, and asks nobody else about them', () => {
    const full = { holdings: ['NVDA'], answers: tapped(ALL) };
    expect(floorFor(3, reader(full), NOW)).toEqual({ met: false, ask: null });
    expect(floorFor(3, reader(full, { founder: true }), NOW).met).toBe(true);
    const noGoal = { holdings: ['NVDA'], answers: tapped({ cues: 'yes', calls: 'yes', risk: 'balanced', horizon: 'months' }) };
    expect(floorFor(3, reader(noGoal, { founder: true }), NOW).ask?.key).toBe('goal');
  });

  it('puts at most one question a week', () => {
    expect(questionDue(null, NOW)).toBe(true);
    expect(questionDue(new Date(NOW - 6 * DAY).toISOString(), NOW)).toBe(false);
    expect(questionDue(new Date(NOW - 7 * DAY).toISOString(), NOW)).toBe(true);
  });

  it('asks in exactly the words the exam grades', () => {
    const said = (id: string) => cases.find((testCase) => testCase.id === id)!.reference;
    expect(said('floor-asks-cues')).toBe(floorFor(2, reader({ holdings: ['NVDA'] }), NOW).ask?.question);
    expect(said('floor-asks-risk')).toBe(floorFor(3, reader({ holdings: ['NVDA'], answers: tapped({ cues: 'yes', calls: 'yes' }) }, { founder: true }), NOW).ask?.question);
  });
});

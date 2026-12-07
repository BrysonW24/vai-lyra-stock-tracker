import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InstrumentMove } from '@/lib/world/compute';
import { parseCircleTap } from '../commands';
import { learnFrom, noticedNames, type Learned } from '../learning';
import { namesBlocks } from '../reads';

const NOW = Date.parse('2026-12-07T00:00:00Z');
const DAY = 86_400_000;

type Member = Learned & { holdings: string[]; muted?: string[] };
const asks = (member: Member, symbol: string, atMs: number) => {
  const { next, offer } = learnFrom(member, [symbol], atMs);
  return { member: { ...member, ...next }, offer };
};

describe('noticing what a member asks about', () => {
  beforeEach(() => {
    vi.stubEnv('NOTICED_INTERESTS_ENABLED', '1');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('adds nothing to a read while switched off, which is the default', () => {
    vi.stubEnv('NOTICED_INTERESTS_ENABLED', '');
    expect(noticedNames({ holdings: [], noticed: [{ symbol: 'AMD', at: new Date(NOW).toISOString() }] }, NOW)).toEqual([]);
  });

  it('notices a name on the third question in two weeks and offers to add it once', () => {
    let member: Member = { holdings: [] };
    member = asks(member, 'AMD', NOW - 3 * DAY).member;
    member = asks(member, 'AMD', NOW - DAY).member;
    expect(noticedNames(member, NOW)).toEqual([]);
    const third = asks(member, 'AMD', NOW);
    expect(third.offer).toBe('AMD');
    expect(noticedNames(third.member, NOW)).toEqual(['AMD']);
    expect(asks(third.member, 'AMD', NOW + DAY).offer).toBeNull();
    expect(noticedNames(third.member, NOW + 31 * DAY)).toEqual([]);
  });

  it('forgets questions older than two weeks, and asks at most one question a week', () => {
    let member: Member = { holdings: [] };
    member = asks(member, 'AMD', NOW - 20 * DAY).member;
    member = asks(member, 'AMD', NOW - 19 * DAY).member;
    expect(asks(member, 'AMD', NOW).offer).toBeNull();
    const recent: Member = { holdings: [], questionAt: new Date(NOW - 2 * DAY).toISOString(), asked: [{ symbol: 'ARM', at: new Date(NOW).toISOString() }, { symbol: 'ARM', at: new Date(NOW).toISOString() }] };
    const third = asks(recent, 'ARM', NOW);
    expect(third.offer).toBeNull();
    expect(noticedNames(third.member, NOW)).toEqual(['ARM']);
  });

  it('records nothing when switched off, and never notices a held or muted name', () => {
    expect(learnFrom({ holdings: [], learning: false }, ['AMD'], NOW)).toEqual({ next: {}, offer: null });
    const noticed = [{ symbol: 'AMD', at: new Date(NOW).toISOString() }, { symbol: 'ARM', at: new Date(NOW).toISOString() }];
    expect(noticedNames({ holdings: ['AMD'], muted: ['ARM'], noticed }, NOW)).toEqual([]);
  });

  it('adds noticed names after their own, never in place of them', () => {
    const move = { change1d: 1, change5d: 2, unit: 'pct' } as unknown as InstrumentMove;
    const html = namesBlocks(['NVDA'], ['AMD'], () => move);
    expect(html.indexOf('Your names')).toBeLessThan(html.indexOf('You have been asking about'));
    expect(html).toContain('NVDA');
    expect(html).toContain('AMD');
    expect(namesBlocks([], [], () => move)).toBe('');
  });

  it('reads its buttons', () => {
    expect(parseCircleTap('cl:ly:CBA.AX')).toEqual({ kind: 'noticed_answer', symbol: 'CBA.AX', add: true });
    expect(parseCircleTap('cl:lo')).toEqual({ kind: 'learning', on: false });
    expect(parseCircleTap('cl:lc')).toEqual({ kind: 'noticed_clear' });
  });
});

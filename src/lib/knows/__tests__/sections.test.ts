import { describe, expect, it } from 'vitest';
import { normaliseProfile } from '@/lib/preferences/profile';
import { bookSection, heldThings, holdsSomething, messageSection, noticedSection, setupSection } from '../sections';

describe('what Lyra knows, in words', () => {
  it('lists only what was answered, in plain words, and offers to clear it', () => {
    const section = setupSection({ baseCurrency: 'AUD', riskComfort: 'balanced', primaryGoal: 'long_term_growth', cashAvailable: 12000 }, 'account');
    expect(section.facts).toEqual([
      { label: 'Currency', value: 'AUD' },
      { label: 'Comfort with risk', value: 'balanced' },
      { label: 'Main goal', value: 'long term growth' },
      { label: 'Cash available', value: 'AUD 12,000' },
    ]);
    expect(section.actions?.map((a) => a.item)).toEqual(['setup']);
  });

  it('offers no clear when only a name and currency are held', () => {
    expect(setupSection({ displayName: 'Sam', baseCurrency: 'AUD' }, 'device').actions).toEqual([]);
  });

  it('keeps a failed read apart from an empty one', () => {
    expect(bookSection(null, 'account')).toMatchObject({ state: 'unavailable', facts: [] });
    expect(bookSection({ holdings: 0, watchlist: 0, levels: 0, trades: 0, plans: 0, reasons: 0 }, 'account')).toMatchObject({ state: 'ok', facts: [] });
    expect(messageSection(null, 'account').state).toBe('unavailable');
    expect(noticedSection(null, 'account')).toMatchObject({ state: 'unavailable', actions: undefined });
  });

  it('names channels but no address, and says when quiet hours are off', () => {
    const section = messageSection(
      { quietHoursEnabled: false, quietStart: '22:00', quietEnd: '07:00', channels: ['telegram'], schedule: { morning: '07:00', evening: null, days: [5, 1], morningDays: [6, 2] } },
      'account',
    );
    expect(section.facts).toEqual(
      expect.arrayContaining([
        { label: 'Channels', value: 'telegram' },
        { label: 'Quiet hours', value: 'off' },
        { label: 'Evening time', value: 'off' },
        { label: 'Morning days', value: 'Tue, Sat' },
        { label: 'Evening days', value: 'Mon, Fri' },
      ]),
    );
  });

  it('says when a noticed interest lapses', () => {
    const profile = normaliseProfile({ noticed: [{ symbol: 'NVDA', at: '2026-12-01T00:00:00Z' }] }, Date.parse('2026-12-07T00:00:00Z'));
    const section = noticedSection({ profile }, 'device');
    expect(section.facts).toEqual([{ label: 'You asked about NVDA', value: 'forgotten after 2026-12-31' }]);
    expect(section.actions?.map((a) => a.item)).toEqual(['noticed']);
    expect(noticedSection({ profile: null }, 'device')).toMatchObject({ facts: [], actions: [] });
    const keeping = noticedSection({ profile: null, capture: { on: true, activity: 0, chat: 0 } }, 'account');
    expect(keeping.actions?.map((a) => a.item)).toEqual(['capture']);
  });
});

describe('how much Lyra holds', () => {
  const quiet = { quietHoursEnabled: true, quietStart: '22:00', quietEnd: '07:00', schedule: null, dailyDigest: true, weeklyDigest: true };

  it('never counts a default nobody chose', () => {
    expect(holdsSomething(messageSection({ ...quiet, channels: [] }, 'account'))).toBe(false);
    expect(holdsSomething(messageSection({ ...quiet, channels: ['email'] }, 'account'))).toBe(true);
    expect(holdsSomething(messageSection({ ...quiet, channels: [], timezone: 'Australia/Sydney' }, 'account'))).toBe(true);
    expect(holdsSomething(noticedSection({ profile: null, capture: { on: true, activity: 0, chat: 0 } }, 'account'))).toBe(false);
  });

  it('counts the name apart from the setup answers, as the page has a row for each', () => {
    const none = { held: false, unsure: false };
    expect(heldThings([setupSection({ displayName: 'Sam' }, 'account')], none)).toEqual({ account: 1, device: 0, unsure: false });
    expect(heldThings([setupSection({ displayName: 'Sam', riskComfort: 'balanced' }, 'account')], none)).toEqual({ account: 2, device: 0, unsure: false });
  });

  it('says it is unsure when a section or the facts could not be read', () => {
    expect(heldThings([bookSection(null, 'account')], { held: true, unsure: false })).toEqual({ account: 1, device: 0, unsure: true });
    expect(heldThings([], { held: false, unsure: true })).toEqual({ account: 0, device: 0, unsure: true });
  });
});

describe('clearing setup answers on this device', () => {
  it('does not offer to clear the one answer the device keeps', () => {
    const kept = setupSection({ tradedBefore: 'yes' }, 'device');
    expect(kept.facts.map((f) => f.label)).toEqual(['Traded before']);
    expect(kept.actions).toEqual([]);
  });
});

/**
 * The daily goal message, from stored rows to what reaches a chat. Every person, company and figure is made up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase, type Row } from '@/lib/notifications/__tests__/fake-supabase';
import type { SendTelegramOptions } from '@/lib/notifications/telegram';
import { parseActionData, runAction } from '@/lib/notifications/telegram-actions';
import { visibleText } from '@/lib/notifications/telegram-templates';
import type { DeliveryRecord } from '@/lib/notifications/types';
import { GOAL_RULE_STANDS } from '@/lib/preferences/goal-message';
import { paperBotHref, readPaperBotStart } from '@/lib/trading/paper-bot-link';
import type { Scan } from '../briefing-edition';
import type { GoalIdeaRows } from '../goal-ideas';
import type { GoalSet } from '../goal-note';
import { goalPage, sendGoalMessages, type GoalSendIo } from '../goal-send';
import { goalCompanyToday } from '../send-edition';
import { CircleStore } from '../store';
import { fakeRedis } from './fake-redis';

// Thu 24 Dec 2026 in Sydney, which is 11 hours ahead of UTC then.
const BEFORE = Date.parse('2026-12-23T22:59:00Z');
const TEN = Date.parse('2026-12-23T23:02:00Z');
const HALF_PAST = Date.parse('2026-12-23T23:32:00Z');
const NOON = Date.parse('2026-12-24T01:00:00Z');
const NEXT_DAY = TEN + 86_400_000;
const SATURDAY = Date.parse('2026-12-25T23:02:00Z');
// Wed 24 Jun 2026: ten hours ahead of UTC.
const WINTER_NINE = Date.parse('2026-06-23T23:02:00Z');
const WINTER_TEN = Date.parse('2026-06-24T00:02:00Z');

beforeEach(() => vi.stubEnv('GOAL_MESSAGE_ENABLED', '1'));
afterEach(() => vi.unstubAllEnvs());

const LAST = '2026-12-23T20:30:00+00:00';
const bar = (symbol: string, candle_time: string, close: number, status = 'neutral', score = 40): Scan => ({ symbol, candle_time, signal_status: status, signal_score: score, raw_payload: { close } });
const buy = (owner_cik: number, filed_on: string, url: string) => ({
  symbol: 'HLSX', owner_cik, role: 'director', traded_on: '2026-12-14', filed_on, shares: '1000', value_usd: '1300000', planned: false, source_url: `https://www.sec.gov/Archives/${url}`, read_at: '2026-12-22T01:00:00Z',
});
const shared = (change: Partial<GoalIdeaRows> = {}): GoalIdeaRows => ({
  date: '2026-12-24',
  scans: [bar('HLSX', LAST, 118.4), bar('QLGT', LAST, 50)],
  prior: [bar('HLSX', '2026-12-22T20:30:00+00:00', 116.31)],
  month: [bar('HLSX', '2026-11-23T20:30:00+00:00', 106.67)],
  priceSource: 'yfinance',
  companies: [
    { symbol: 'HLSX', company_name: 'Harbourline Security', industry: 'Cybersecurity' },
    { symbol: 'QLGT', company_name: 'Quillgate', industry: 'Cybersecurity' },
  ],
  insiders: [buy(1001, '2026-12-21', 'hlsx-1'), buy(1002, '2026-12-16', 'hlsx-2')],
  sales: [{ symbol: 'HLSX', growth: 14.2, quarterTo: '2026-10-31', source: 'SEC 10-Q', filed: '2026-12-04' }],
  earnings: [],
  outcomes: [],
  labelledOn: '2026-12-23',
  ...change,
});
const NOTHING_NEW = { insiders: [], sales: [] };

const AHEAD: GoalSet['standing'] = { source: 'Yahoo Finance', on: '2026-12-23', status: 'ahead', difference: 2_300, dayChange: 600 };
const BEHIND: GoalSet['standing'] = { ...AHEAD, status: 'behind', difference: -1_850, dayChange: -240 };

interface Person {
  id: string;
  goal?: Row | null;
  pref?: Row;
  profile?: Row;
  proven?: boolean;
}
function tables(people: Person[]): Record<string, Row[]> {
  return {
    notification_channels: people.map(({ id }) => ({ user_id: id, channel_type: 'telegram', destination: `10${id}`, is_active: true, is_verified: true })),
    telegram_chat_proofs: people.filter((person) => person.proven !== false).map(({ id }) => ({ chat_id: `10${id}`, user_id: id })),
    account_goals: people
      .filter((person) => person.goal !== null)
      .map(({ id, goal }) => ({
        user_id: id, target_kind: 'amount', target_value: 250_000, target_date: '2034-06-30', starting_amount: 60_000, started_on: '2026-12-01', monthly_addition: 500, addition_day: 28, currency: 'AUD', ...goal,
      })),
    account_deposits: [],
    user_alert_preferences: people.map(({ id, pref }) => ({ user_id: id, ...pref })),
    preference_profiles: people.map(({ id, profile }) => ({ user_id: id, profile: profile ?? {} })),
    portfolio_positions: people.map(({ id }) => ({ user_id: id, symbol: 'QLGT', is_active: true })),
    watchlist_items: [],
    notification_events: [],
    notification_deliveries: [],
  };
}

interface Sent {
  chatId: string;
  html: string;
  text: string;
  options?: SendTelegramOptions;
}
function rig(data: Record<string, Row[]>, extra: Partial<GoalSendIo> = {}) {
  const sent: Sent[] = [];
  const store = new CircleStore(fakeRedis().redis);
  const io: GoalSendIo = {
    client: fakeSupabase(data) as unknown as GoalSendIo['client'],
    claims: store,
    ownerIds: async () => [],
    send: async (chatId, html, _key, options) => {
      sent.push({ chatId, html, text: visibleText(html), options });
      return { status: 'sent' } as DeliveryRecord;
    },
    ideaRows: async (_ms, date) => shared({ date }),
    standing: async () => AHEAD,
    practice: (symbol) => (readPaperBotStart({ symbol }) ? paperBotHref(symbol) : null),
    appUrl: 'https://lyra.test',
    ruleStands: false,
    ...extra,
  };
  return { io, sent };
}
const answer = (record: Partial<DeliveryRecord>) => record as DeliveryRecord;
/** They have had one before, so it no longer says that it is new. */
const hadOne = (data: Record<string, Row[]>, userId = '1') => {
  data.notification_events!.push({ id: 'old', user_id: userId, type: 'goal_message', created_at: '2026-12-10T23:02:00.000Z', payload: { editionKeys: [] }, symbol: null });
  return data;
};
const buttons = (message: Sent) => (message.options?.replyMarkup as { inline_keyboard: Array<Array<{ text: string; url?: string; callback_data?: string }>> }).inline_keyboard.flat();

describe('what arrives', () => {
  it('reads like this on a good day', async () => {
    const { io, sent } = rig(hadOne(tables([{ id: '1' }])));
    expect(await sendGoalMessages(TEN, io)).toMatchObject({ status: 'sent', delivered: 1, ideas: 1, failed: 0 });
    expect(sent[0]!.text).toBe(`🧭 Lyra goal · Thu 24 Dec
A$2,300 ahead of your path to A$250,000 by June 2034. Up A$600 on the day.

💡 Worth a look
🔺 Harbourline Security (HLSX) US$118.40 (+1.8%)
Same industry as Quillgate, which you hold
• 2 insiders bought US$2.6M of shares, filed since 16 Dec (SEC Form 4, 21 Dec)
• Sales for the quarter to 31 Oct up 14% on a year before (SEC 10-Q, 4 Dec)

⚖️ What could go wrong
• Already up 11% in 30 days

Prices: Yahoo Finance, Wed 23 Dec close
Research, not financial advice · You decide`);
    expect(buttons(sent[0]!).map((button) => button.text)).toEqual(['Try it with pretend money', 'Stop this daily message']);
  });

  it('reads like this on a quiet day at the weekend, and looks for no company', async () => {
    const { io, sent } = rig(hadOne(tables([{ id: '1' }])), { standing: async () => ({ ...AHEAD!, on: '2026-12-24' }) });
    expect(await sendGoalMessages(SATURDAY, io)).toMatchObject({ delivered: 1, ideas: 0, ideasUnread: false });
    expect(sent[0]!.text).toBe(`🧭 Lyra goal · Sat 26 Dec
A$2,300 ahead of your path to A$250,000 by June 2034.

🌙 Markets are shut for the weekend, so there is no company today.

Prices: Yahoo Finance, Thu 24 Dec close
Research, not financial advice · You decide`);
    expect(buttons(sent[0]!).map((button) => button.text)).toEqual(['Stop this daily message']);
  });

  it('reads like this behind plan, with a monthly amount whose day has passed', async () => {
    const data = hadOne(tables([{ id: '1', goal: { started_on: '2026-12-01', addition_day: 15 } }]));
    const { io, sent } = rig(data, { standing: async () => BEHIND });
    await sendGoalMessages(TEN, io);
    expect(sent[0]!.text.split('\n').slice(0, 6)).toEqual([
      '🧭 Lyra goal · Thu 24 Dec',
      'A$1,850 behind your path to A$250,000 by June 2034. Down A$240 on the day.',
      '',
      '📅 Tue 15 Dec has passed, the day you planned to add A$500.',
      'Lyra cannot see your bank, so it says this once.',
      '',
    ]);
    // Being behind changes nothing about the company: the same evidence, and the risk beside it.
    expect(sent[0]!.text).toContain('⚖️ What could go wrong');
  });

  it('reads like this when no company earns it', async () => {
    const { io, sent } = rig(hadOne(tables([{ id: '1' }])), { ideaRows: async () => shared(NOTHING_NEW), standing: async () => ({ ...AHEAD!, status: 'on_path', difference: 0, dayChange: null }) });
    await sendGoalMessages(TEN, io);
    expect(sent[0]!.text).toContain('💡 Nothing new worth a look today.');
    expect(sent[0]!.text).not.toMatch(/Worth a look\n|What could go wrong/);
  });

  it('says that it is new the first time, and only then', async () => {
    const { io, sent } = rig(tables([{ id: '1' }]));
    await sendGoalMessages(TEN, io);
    await sendGoalMessages(NEXT_DAY, io);
    expect(sent.map((message) => message.text.startsWith('New: one message a day about the goal you set.'))).toEqual([true, false]);
  });
});

describe('when it goes', () => {
  it('sends nothing while it is switched off, whatever the switch holds but 1', async () => {
    const { io, sent } = rig(tables([{ id: '1' }]));
    for (const value of ['', '0', 'true']) {
      vi.stubEnv('GOAL_MESSAGE_ENABLED', value);
      expect((await sendGoalMessages(TEN, io)).status).toBe('off');
    }
    expect(sent).toHaveLength(0);
  });

  it('sends nothing with the switch on while the rule against goal lines stands', async () => {
    const { io, sent } = rig(tables([{ id: '1' }]), { ruleStands: undefined });
    expect(GOAL_RULE_STANDS).toBe(true);
    expect((await sendGoalMessages(TEN, io)).status).toBe('rule_stands');
    // Nor to an owner in a rehearsal, with the switch on or off.
    const owner: GoalSendIo = { ...io, ownerIds: async () => ['101'] };
    expect((await sendGoalMessages(TEN, owner, { rehearsal: true })).status).toBe('rule_stands');
    vi.stubEnv('GOAL_MESSAGE_ENABLED', '');
    expect((await sendGoalMessages(TEN, owner, { rehearsal: true })).status).toBe('rule_stands');
    expect(sent).toHaveLength(0);
  });

  it('goes from 10am to midday in Sydney, in summer and in winter', async () => {
    const { io, sent } = rig(tables([{ id: '1' }]));
    expect((await sendGoalMessages(BEFORE, io)).status).toBe('too_early');
    expect((await sendGoalMessages(NOON, io)).status).toBe('too_late');
    expect((await sendGoalMessages(WINTER_NINE, io)).status).toBe('too_early');
    expect(sent).toHaveLength(0);
    expect((await sendGoalMessages(WINTER_TEN, io)).status).toBe('sent');
  });

  it('goes once a day even when two runs overlap, and again the next day', async () => {
    const { io, sent } = rig(tables([{ id: '1' }]));
    await Promise.all([sendGoalMessages(TEN, io), sendGoalMessages(TEN, io)]);
    await sendGoalMessages(HALF_PAST, io);
    expect(sent).toHaveLength(1);
    await sendGoalMessages(NEXT_DAY, io);
    expect(sent).toHaveLength(2);
  });

  it('tries again only when the message cannot have arrived', async () => {
    let result = answer({ status: 'failed', failureKind: 'refused_retry', errorMessage: 'telegram sendMessage 429: Too Many Requests' });
    const refused = rig(tables([{ id: '1' }]), { send: async () => result });
    expect((await sendGoalMessages(TEN, refused.io)).failed).toBe(1);
    result = answer({ status: 'sent' });
    expect((await sendGoalMessages(HALF_PAST, refused.io)).delivered).toBe(1);

    result = answer({ status: 'failed', failureKind: 'unknown', errorMessage: 'timed out' });
    const unknown = rig(tables([{ id: '1' }]), { send: async () => result });
    expect((await sendGoalMessages(TEN, unknown.io)).failed).toBe(1);
    result = answer({ status: 'sent' });
    expect((await sendGoalMessages(HALF_PAST, unknown.io)).delivered).toBe(0);
  });

  it.each(['insiders', 'sales'] as const)('waits for the next run when the %s cannot be read, then goes and says so', async (part) => {
    const { io, sent } = rig(tables([{ id: '1' }]), { ideaRows: async () => shared({ [part]: null }) });
    expect((await sendGoalMessages(TEN, io)).status).toBe('ideas_unreadable');
    expect(sent).toHaveLength(0);
    expect(await sendGoalMessages(HALF_PAST, io)).toMatchObject({ delivered: 1, ideasUnread: true });
    expect(sent[0]!.text).toContain('💡 Lyra could not look for a company today.');
  });
});

describe('who gets it', () => {
  it('goes to a person with a goal and a confirmed chat, "briefs only" included', async () => {
    const { io, sent } = rig(
      tables([
        { id: '1' },
        { id: '2', goal: null },
        { id: '3', proven: false },
        { id: '4', pref: { alert_mode: 'briefs_only' } },
        { id: '5', pref: { mute_all: true } },
        { id: '6', pref: { muted_until: '2026-12-25T00:00:00Z' } },
        { id: '7', pref: { telegram_enabled: false } },
        { id: '8', profile: { goalMessage: { on: false } } },
        { id: '9', pref: { quiet_start: '20:00', quiet_end: '08:00', timezone: 'Asia/Tokyo' } },
        { id: '10', pref: { quiet_start: '20:00', quiet_end: '08:30', timezone: 'Asia/Tokyo' } },
      ]),
    );
    await sendGoalMessages(TEN, io);
    expect(sent.map((message) => message.chatId)).toEqual(['101', '104', '109']);
  });

  it('goes to a person whose goal is an amount alone, with no date or monthly amount', async () => {
    const data = hadOne(tables([{ id: '1', goal: null }, { id: '2', goal: null }, { id: '3', goal: null }]));
    data.operator_profiles = [{ user_id: '1', goal_target_amount: '250000' }, { user_id: '2', goal_target_amount: null }, { user_id: '3', goal_target_amount: 90_000 }];
    // The third has no currency saved, so their amount cannot be told.
    data.profiles = [{ id: '1', base_currency: 'AUD' }, { id: '3', base_currency: null }];
    const plans: unknown[] = [];
    const { io, sent } = rig(data, { standing: async (_userId, plan) => { plans.push(plan); return { ...AHEAD!, status: 'no_path', difference: null, progress: 42.7 }; } });
    expect(await sendGoalMessages(TEN, io)).toMatchObject({ delivered: 1 });
    expect(sent.map((message) => message.chatId)).toEqual(['101']);
    expect(plans).toMatchObject([{ kind: 'amount', targetValue: 250_000, targetDate: null, monthlyAddition: 0, currency: 'AUD' }]);
    expect(sent[0]!.text.split('\n').slice(0, 4)).toEqual(['🧭 Lyra goal · Thu 24 Dec', '42% of the way to A$250,000. Up A$600 on the day.', '', '💡 Worth a look']);
    expect(sent[0]!.text).not.toContain('planned to add');
  });

  it('shows no company that has nothing to say against it', async () => {
    const { io, sent } = rig(tables([{ id: '1' }]), { ideaRows: async () => shared({ month: [] }) });
    await sendGoalMessages(TEN, io);
    expect(sent[0]!.text).toContain('💡 Nothing new worth a look today.');
    expect(sent[0]!.text).not.toContain('Harbourline');
  });

  it('stops with one tap, keeps everything else they saved, and comes back with one', async () => {
    const data = tables([{ id: '1', profile: { capTiers: ['small'], marketReads: { on: true } } }]);
    const { io, sent } = rig(data);
    const press = (what: string) => runAction(parseActionData(what)!, { client: io.client, chatId: '101', base: 'https://lyra.test', now: new Date(TEN) });
    const off = await press('act:nogoal');
    expect(off.text).toBe('The daily goal message is off.\nYour goal is still saved.');
    await sendGoalMessages(TEN, io);
    expect(sent).toHaveLength(0);
    expect(data.preference_profiles![0]!.profile).toEqual({ capTiers: ['small'], marketReads: { on: true }, goalMessage: { on: false } });
    await press((off.keyboard!.inline_keyboard[0]![0] as { callback_data: string }).callback_data);
    await sendGoalMessages(TEN, io);
    expect(sent).toHaveLength(1);
  });

  it('rehearses to the owners only, while switched off and at any hour, and uses nothing up', async () => {
    vi.stubEnv('GOAL_MESSAGE_ENABLED', '');
    const data = tables([{ id: '1' }, { id: '2', goal: { addition_day: 15 } }]);
    const { io, sent } = rig(data, { ownerIds: async () => ['102'] });
    expect(await sendGoalMessages(BEFORE, io, { rehearsal: true })).toMatchObject({ rehearsal: true, delivered: 1 });
    expect(sent.map((message) => message.chatId)).toEqual(['102']);
    expect(sent[0]!.text).toContain('Rehearsal');
    expect(data.notification_events).toHaveLength(0);
    vi.stubEnv('GOAL_MESSAGE_ENABLED', '1');
    await sendGoalMessages(TEN, io);
    expect(sent.at(-1)!.text).toContain('📅 Tue 15 Dec has passed');
  });

  it('sends to everyone after a person whose step fails, and still ends as an error', async () => {
    const { io, sent } = rig(tables([{ id: '1' }, { id: '2' }]));
    let broken = true;
    const run: GoalSendIo = { ...io, send: async (chatId, ...rest) => { if (broken && chatId === '101') throw new Error('gone'); return io.send(chatId, ...rest); } };
    await expect(sendGoalMessages(TEN, run)).rejects.toThrow('gone');
    expect(sent.map((message) => message.chatId)).toEqual(['102']);
    // The throw came from the send itself, so it may have arrived: it is not sent twice.
    broken = false;
    await sendGoalMessages(HALF_PAST, run);
    expect(sent.map((message) => message.chatId)).toEqual(['102']);
  });
});

describe('what it shows only once', () => {
  it('says a passed deposit day once, and gives it back when the message did not arrive', async () => {
    let result = answer({ status: 'failed', failureKind: 'refused_retry', errorMessage: 'telegram sendMessage 429: Too Many Requests' });
    const got: string[] = [];
    const { io } = rig(tables([{ id: '1', goal: { addition_day: 15 } }]), { send: async (_chat, html) => { got.push(visibleText(html)); return result; } });
    await sendGoalMessages(TEN, io);
    result = answer({ status: 'sent' });
    await sendGoalMessages(HALF_PAST, io);
    await sendGoalMessages(NEXT_DAY, io);
    expect(got.map((text) => text.includes('has passed'))).toEqual([true, true, false]);
  });

  it('says none for a month they were already asked about, or when that cannot be read', async () => {
    const asked = { user_id: '1', month: '2026-12-01', agreed_amount: 500, currency: 'AUD', due_on: '2026-12-15', asked_on: '2026-12-16', answer: null, reason: null, answered_on: null };
    for (const row of [asked, { user_id: '1', month: 'nonsense' }]) {
      const data = tables([{ id: '1', goal: { addition_day: 15 } }]);
      data.account_deposits = [row];
      const { io, sent } = rig(data);
      await sendGoalMessages(TEN, io);
      expect(sent).toHaveLength(1);
      expect(sent[0]!.text).not.toContain('has passed');
    }
  });

  it('does not show the same company the next day, and later reads that day can leave it out', async () => {
    const data = tables([{ id: '1' }]);
    const { io, sent } = rig(data);
    await sendGoalMessages(TEN, io);
    expect(sent[0]!.text).toContain('Harbourline Security');
    expect(await goalCompanyToday(io.client, '1', NOON)).toEqual(['HLSX']);
    await sendGoalMessages(NEXT_DAY, io);
    expect(sent[1]!.text).not.toContain('Harbourline Security');
    expect(await goalCompanyToday(io.client, '1', NEXT_DAY + 7_200_000)).toEqual([]);
  });

  it('never shows a company they muted', async () => {
    const { io, sent } = rig(tables([{ id: '1', pref: { muted_symbols: ['HLSX'] } }]));
    await sendGoalMessages(TEN, io);
    expect(sent[0]!.text).toContain('Nothing new worth a look today.');
  });

  it('gives no figure when the total cannot be worked out', async () => {
    const { io, sent } = rig(tables([{ id: '1' }]), { standing: async () => { throw new Error('unreadable'); } });
    await sendGoalMessages(TEN, io);
    expect(sent[0]!.text).toContain('Your total could not be worked out today.');
    expect(sent[0]!.text).not.toMatch(/ahead|behind/);
  });
});

describe('with a picture above it', () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9]);
  interface Photo {
    chatId: string;
    png: Uint8Array;
    text: string;
    replyMarkup: unknown;
  }
  type Drawn = Parameters<NonNullable<GoalSendIo['picture']>>[0];
  type Outcome = Awaited<ReturnType<NonNullable<GoalSendIo['sendPhoto']>>>;
  function withPicture(data: Record<string, Row[]>, outcome: Outcome = { status: 'sent', messageId: '5' }, extra: Partial<GoalSendIo> = {}) {
    const photos: Photo[] = [];
    const asked: Drawn[] = [];
    const run = rig(data, {
      picture: async (picture) => {
        asked.push(picture);
        return PNG;
      },
      sendPhoto: async (chatId, png, caption, options) => {
        photos.push({ chatId, png, text: visibleText(caption), replyMarkup: options?.replyMarkup });
        return outcome;
      },
      ...extra,
    });
    return { ...run, photos, asked };
  }

  it('sends the picture with fewer words under it, and the same two buttons', async () => {
    const { io, sent, photos, asked } = withPicture(hadOne(tables([{ id: '1' }])));
    expect(await sendGoalMessages(TEN, io)).toMatchObject({ status: 'sent', delivered: 1, ideas: 1, pictures: 1, failed: 0 });
    expect(sent).toHaveLength(0);
    expect(asked).toEqual([{ day: 'Thu 24 Dec', standing: { words: 'Ahead of your path', figure: 'A$2,300', tone: 'good', from: 'Yahoo Finance, Wed 23 Dec close' }, setups: null }]);
    expect(photos).toHaveLength(1);
    expect(photos[0]!.chatId).toBe('101');
    expect(photos[0]!.png).toBe(PNG);
    expect(photos[0]!.text).toBe(`🧭 Lyra goal · Thu 24 Dec
Up A$600 on the day

💡 Harbourline Security (HLSX) US$118.40 (+1.8%)
Same industry as Quillgate, which you hold
• 2 insiders bought US$2.6M (SEC Form 4, 21 Dec)
• Sales for the quarter to 31 Oct up 14% on a year before (SEC 10-Q, 4 Dec)

⚖️ What could go wrong
• Already up 11% in 30 days

Prices: Yahoo Finance, Wed 23 Dec close
Research, not financial advice · You decide`);
    const row = (photos[0]!.replyMarkup as { inline_keyboard: Array<Array<{ text: string }>> }).inline_keyboard.flat();
    expect(row.map((button) => button.text)).toEqual(['Try it with pretend money', 'Stop this daily message']);
  });

  it('goes once a day with a picture, as without one', async () => {
    const { io, sent, photos } = withPicture(hadOne(tables([{ id: '1' }])));
    await sendGoalMessages(TEN, io);
    expect(await sendGoalMessages(HALF_PAST, io)).toMatchObject({ delivered: 0, pictures: 0 });
    expect([photos.length, sent.length]).toEqual([1, 0]);
  });

  it('says that it is new above the words under the first one', async () => {
    const { io, photos } = withPicture(tables([{ id: '1' }]));
    await sendGoalMessages(TEN, io);
    expect(photos[0]!.text.startsWith('New: one message a day about the goal you set.\nThe button below stops it.\n\n🧭 Lyra goal · Thu 24 Dec')).toBe(true);
  });

  it('sends the whole message as words when the picture cannot be drawn', async () => {
    for (const picture of [async () => null, async () => Promise.reject(new Error('no picture'))]) {
      const { io, sent, photos } = withPicture(hadOne(tables([{ id: '1' }])), undefined, { picture });
      expect(await sendGoalMessages(TEN, io)).toMatchObject({ delivered: 1, ideas: 1, pictures: 0, failed: 0 });
      expect(photos).toHaveLength(0);
      expect(sent).toHaveLength(1);
      expect(sent[0]!.text).toContain('A$2,300 ahead of your path to A$250,000 by June 2034. Up A$600 on the day.');
      expect(sent[0]!.text).toContain('• 2 insiders bought US$2.6M of shares, filed since 16 Dec (SEC Form 4, 21 Dec)');
      expect(buttons(sent[0]!).map((button) => button.text)).toEqual(['Try it with pretend money', 'Stop this daily message']);
    }
  });

  it('sends the whole message as words when Telegram refuses the picture', async () => {
    const { io, sent, photos } = withPicture(hadOne(tables([{ id: '1' }])), { status: 'refused', errorMessage: 'telegram sendPhoto 400: Bad Request' });
    expect(await sendGoalMessages(TEN, io)).toMatchObject({ delivered: 1, ideas: 1, pictures: 0, failed: 0 });
    expect(photos).toHaveLength(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('💡 Worth a look');
  });

  it('sends nothing more when there was no clear answer about the picture, because it may have arrived', async () => {
    const { io, sent, photos } = withPicture(hadOne(tables([{ id: '1' }])), { status: 'unknown', errorMessage: 'telegram sendPhoto timed out after 8000ms' });
    expect(await sendGoalMessages(TEN, io)).toMatchObject({ delivered: 0, pictures: 0, failed: 1 });
    expect(await sendGoalMessages(HALF_PAST, io)).toMatchObject({ delivered: 0, failed: 0 });
    expect([photos.length, sent.length]).toEqual([1, 0]);
  });

  it('draws no picture on a quiet day or at the weekend: the words go alone', async () => {
    const quiet = withPicture(hadOne(tables([{ id: '1' }])), undefined, { ideaRows: async (_ms, date) => shared({ date, ...NOTHING_NEW }) });
    expect(await sendGoalMessages(TEN, quiet.io)).toMatchObject({ delivered: 1, ideas: 0, pictures: 0 });
    const weekend = withPicture(hadOne(tables([{ id: '1' }])), undefined, { standing: async () => ({ ...AHEAD!, on: '2026-12-24' }) });
    expect(await sendGoalMessages(SATURDAY, weekend.io)).toMatchObject({ delivered: 1, ideas: 0, pictures: 0 });
    for (const run of [quiet, weekend]) {
      expect([run.asked.length, run.photos.length, run.sent.length]).toEqual([0, 0, 1]);
    }
    expect(weekend.sent[0]!.text).toContain('🌙 Markets are shut for the weekend, so there is no company today.');
  });

  it('draws and sends nothing while the rule stands, which it does today', async () => {
    expect(GOAL_RULE_STANDS).toBe(true);
    const { io, sent, photos, asked } = withPicture(hadOne(tables([{ id: '1' }])), undefined, { ruleStands: undefined });
    expect(await sendGoalMessages(TEN, io)).toMatchObject({ status: 'rule_stands', delivered: 0, pictures: 0 });
    expect([asked.length, photos.length, sent.length]).toEqual([0, 0, 0]);
  });

  it('draws and sends nothing while the switch is off', async () => {
    vi.stubEnv('GOAL_MESSAGE_ENABLED', '');
    const { io, sent, photos, asked } = withPicture(hadOne(tables([{ id: '1' }])));
    expect(await sendGoalMessages(TEN, io)).toMatchObject({ status: 'off', delivered: 0 });
    expect([asked.length, photos.length, sent.length]).toEqual([0, 0, 0]);
  });
});

describe('the time the route has', () => {
  it('begins nobody too late to finish, and leaves them for the next firing with their claim untaken', async () => {
    const times = [TEN, TEN + 26_000];
    const late = rig(hadOne(tables([{ id: '1' }])), { clock: () => times.shift() ?? TEN + 26_000 });
    expect(await sendGoalMessages(TEN, late.io)).toMatchObject({ delivered: 0, waiting: 1 });
    expect(late.sent).toHaveLength(0);
    expect(await sendGoalMessages(HALF_PAST, { ...late.io, clock: undefined })).toMatchObject({ delivered: 1, waiting: 0 });
    expect(late.sent).toHaveLength(1);
  });
});

describe('on for the owner while it is tested', () => {
  const people = [{ id: '1' }, { id: '2' }, { id: '3' }];

  it('goes to an owner once a day with the switch on, and to nobody else who set a goal', async () => {
    expect(GOAL_RULE_STANDS).toBe(true);
    const { io, sent } = rig(tables(people), { ruleStands: undefined, ownerIds: async () => ['102'] });
    expect(await sendGoalMessages(TEN, io)).toMatchObject({ status: 'sent', rehearsal: false, recipients: 1, delivered: 1 });
    expect(sent.map((message) => message.chatId)).toEqual(['102']);
    // The same morning's later firings send nothing more, to the owner or to anyone.
    await sendGoalMessages(HALF_PAST, io);
    expect(sent.map((message) => message.chatId)).toEqual(['102']);
  });

  it('sends to nobody when no owner is connected with a goal, however many others are', async () => {
    for (const ownerIds of [async () => [], async () => ['999'], async () => ['']]) {
      const { io, sent } = rig(tables(people), { ruleStands: undefined, ownerIds });
      expect((await sendGoalMessages(TEN, io)).status).toBe('rule_stands');
      expect(sent).toHaveLength(0);
    }
  });

  it('sends nothing to the owner with the switch off, or outside the hours', async () => {
    const { io, sent } = rig(tables(people), { ruleStands: undefined, ownerIds: async () => ['102'] });
    expect((await sendGoalMessages(BEFORE, io)).status).toBe('too_early');
    vi.stubEnv('GOAL_MESSAGE_ENABLED', '');
    expect((await sendGoalMessages(TEN, io)).status).toBe('off');
    expect(sent).toHaveLength(0);
  });

  it('sends nothing when the owners cannot be read', async () => {
    const { io, sent } = rig(tables(people), { ruleStands: undefined, ownerIds: async () => { throw new Error('unread'); } });
    await expect(sendGoalMessages(TEN, io)).rejects.toThrow('unread');
    expect(sent).toHaveLength(0);
  });
});

describe('once per person, and told when it could not be sent', () => {
  const LAST_FIRING = Date.parse('2026-12-24T00:32:00Z');
  const twoChats = () => {
    const data = tables([{ id: '1' }]);
    data.notification_channels!.unshift({ user_id: '1', channel_type: 'telegram', destination: '109', is_active: true, is_verified: true });
    data.telegram_chat_proofs!.push({ chat_id: '109', user_id: '1' });
    return data;
  };
  /** Any read of these tables fails. */
  const failing = (io: GoalSendIo, ...broken: string[]) => {
    const client = io.client;
    const refused: unknown = new Proxy({}, { get: (_target, key) => (key === 'then' ? (done: (value: unknown) => void) => done({ data: null, error: { message: 'down' } }) : () => refused) });
    io.client = { from: (table: string) => (broken.includes(table) ? refused : client.from(table)) } as unknown as GoalSendIo['client'];
    return () => { io.client = client; };
  };

  it('sends one message to someone with two chats, whatever order the database lists them in', async () => {
    for (const owners of [['101', '109'], ['101'], ['109']]) {
      const data = twoChats();
      const { io, sent } = rig(data, { ruleStands: undefined, ownerIds: async () => owners });
      await sendGoalMessages(TEN, io);
      data.notification_channels!.reverse();
      await sendGoalMessages(HALF_PAST, io);
      expect(sent.map((message) => message.chatId)).toEqual([owners[0]]);
    }
  });

  it('counts a saved goal that makes no sense apart from one already sent, and pages at the last firing', async () => {
    const { io, sent } = rig(tables([{ id: '1', goal: { currency: null } }]), { ruleStands: undefined, ownerIds: async () => ['101'] });
    // At a weekend there is nothing else to say, so nothing is sent.
    const weekend = await sendGoalMessages(SATURDAY, io);
    expect(weekend).toMatchObject({ status: 'sent', delivered: 0, skipped: 0, goalsUnclear: 1, why: 'goal_unclear' });
    expect(sent).toHaveLength(0);
    expect(goalPage(weekend, SATURDAY)).toBe(false);
    const saturdayLast = SATURDAY + 90 * 60_000;
    expect(goalPage(await sendGoalMessages(saturdayLast, io), saturdayLast)).toBe(true);
    // On a weekday the message goes and says so, and it is counted all the same.
    expect(await sendGoalMessages(TEN, io)).toMatchObject({ delivered: 1, goalsUnclear: 1 });
    expect(sent[0]!.text).toContain('Your goal could not be read today');
    expect(goalPage(await sendGoalMessages(LAST_FIRING, io), LAST_FIRING)).toBe(true);
  });

  it('pages only at the last firing when the confirmed chats cannot be read, and sends once they can', async () => {
    const { io, sent } = rig(tables([{ id: '1' }]), { ruleStands: undefined, ownerIds: async () => ['101'] });
    const mend = failing(io, 'telegram_chat_proofs');
    const first = await sendGoalMessages(TEN, io);
    expect(first).toMatchObject({ status: 'rule_stands', why: 'chats_unread', chatsUnread: 1 });
    expect(goalPage(first, TEN)).toBe(false);
    expect(goalPage(await sendGoalMessages(LAST_FIRING, io), LAST_FIRING)).toBe(true);
    expect(sent).toHaveLength(0);
    mend();
    const fine = await sendGoalMessages(LAST_FIRING, io);
    expect(sent).toHaveLength(1);
    expect(goalPage(fine, LAST_FIRING)).toBeUndefined();
  });

  it('does not page for chats that cannot be read after the message arrived, unless that cannot be read either', async () => {
    const { io, sent } = rig(tables([{ id: '1' }]), { ruleStands: undefined, ownerIds: async () => ['101'] });
    await sendGoalMessages(TEN, io);
    expect(sent).toHaveLength(1);
    const mend = failing(io, 'telegram_chat_proofs');
    const later = await sendGoalMessages(LAST_FIRING, io);
    expect(later).toMatchObject({ why: 'sent_today', chatsUnread: 0 });
    expect(goalPage(later, LAST_FIRING)).toBeUndefined();
    mend();
    failing(io, 'telegram_chat_proofs', 'notification_events');
    expect(goalPage(await sendGoalMessages(LAST_FIRING, io), LAST_FIRING)).toBe(true);
  });

  it('does not page the owner about somebody else', async () => {
    const { io } = rig(tables([{ id: '1' }, { id: '2', goal: { currency: null } }]), { ruleStands: undefined, ownerIds: async () => ['101'] });
    expect(goalPage(await sendGoalMessages(LAST_FIRING, io), LAST_FIRING)).toBeUndefined();
  });

  it('knows the last firing in summer, in winter and when it starts late', () => {
    const told = { goalsUnclear: 1, chatsUnread: 0 };
    expect(['2026-12-23T23:32:00Z', '2026-12-24T00:02:00Z', '2026-12-24T00:32:00Z', '2026-12-24T00:51:00Z', '2026-06-24T00:02:00Z', '2026-06-24T00:32:00Z'].map((at) => goalPage(told, Date.parse(at)))).toEqual([false, false, true, true, false, true]);
  });
});

/**
 * The goal message's own check of who it is for and whether today's has gone. Every person and figure is made up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase, type Row } from '@/lib/notifications/__tests__/fake-supabase';
import { visibleText } from '@/lib/notifications/telegram-templates';
import type { DeliveryRecord } from '@/lib/notifications/types';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { ClaimUnanswered, confirmedEmail, goalChecks } from '../goal-checks';
import { sendGoalMessages, type GoalSendIo } from '../goal-send';
import { CircleStore, CircleStoreUnreachable } from '../store';
import { fakeRedis } from './fake-redis';

// Sun 27 Dec 2026, 10:02am and 10:32am in Sydney.
const TEN = Date.parse('2026-12-26T23:02:00Z');
const HALF_PAST = Date.parse('2026-12-26T23:32:00Z');
const OWNER = '101';
type Emails = Record<string, string | null | Error>;
const EMAILS: Emails = { 1: 'owner@example.test', 2: 'reader@example.test' };

beforeEach(() => {
  vi.stubEnv('GOAL_MESSAGE_ENABLED', '1');
  vi.stubEnv('FOUNDER_EMAILS', 'owner@example.test, owner.two@example.test');
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

interface Update {
  eq(column: string, value: string): Update;
  select(): Update;
  then(done: (value: { data: unknown; error: { code: string } | null }) => unknown): unknown;
}

/** Two people with a goal and a confirmed chat: 101 is the owner, 102 is not. */
const people = (): Record<string, Row[]> => ({
  notification_channels: ['1', '2'].map((id) => ({ user_id: id, channel_type: 'telegram', destination: `10${id}`, is_active: true, is_verified: true })),
  telegram_chat_proofs: ['1', '2'].map((id) => ({ chat_id: `10${id}`, user_id: id })),
  account_goals: ['1', '2'].map((id) => ({ user_id: id, target_kind: 'amount', target_value: 250_000, target_date: '2034-06-30', starting_amount: 60_000, started_on: '2026-12-20', monthly_addition: 500, addition_day: 28, currency: 'AUD' })),
  account_deposits: [],
  operator_profiles: [],
  profiles: [],
  user_alert_preferences: [],
  preference_profiles: [],
  portfolio_positions: [],
  watchlist_items: [],
  notification_events: [],
  notification_deliveries: [],
});

function rig({ emails = EMAILS, withoutStore = true, data = people() }: { emails?: Emails; withoutStore?: boolean; data?: Record<string, Row[]> } = {}) {
  const world = { store: true, database: true };
  const asked = { store: 0, emails: [] as string[] };
  const cache = fakeRedis();
  const store = new CircleStore(async (command) => {
    asked.store += 1;
    if (!world.store) throw new CircleStoreUnreachable();
    return cache.redis(command);
  });
  const rows = new Map<string, string>();
  const other = fakeSupabase(data) as unknown as SupabaseLike;
  /** read_claims with its primary key; every other table is the shared fake. */
  const claims = {
    insert: async ({ claim_hash, state }: { claim_hash: string; state: string }) => {
      if (!world.database) return { error: { code: '57014' } };
      if (rows.has(claim_hash)) return { error: { code: '23505' } };
      rows.set(claim_hash, state);
      return { error: null };
    },
    update: ({ state }: { state: string }) => {
      const where: Record<string, string> = {};
      const run = () => {
        if (!world.database) return { data: null, error: { code: '57014' } };
        const hash = where.claim_hash!;
        if (!rows.has(hash) || (where.state && rows.get(hash) !== where.state)) return { data: [], error: null };
        rows.set(hash, state);
        return { data: [{ claim_hash: hash }], error: null };
      };
      const query: Update = { eq: (column: string, value: string) => ((where[column] = value), query), select: () => query, then: (done) => done(run()) };
      return query;
    },
  };
  const client = { from: (table: string) => (table === 'read_claims' ? claims : other.from(table)) } as unknown as SupabaseLike;
  const sent: Array<{ chatId: string; text: string }> = [];
  const answer: { now: Partial<DeliveryRecord> } = { now: { status: 'sent' } };
  /** One ring of the job: the app starts afresh each time. */
  const fire = async (nowMs: number, extra: Partial<GoalSendIo> = {}) => {
    const checks = goalChecks({
      store,
      client,
      withoutStore,
      emailOf: async (userId) => {
        asked.emails.push(userId);
        const email = emails[userId] ?? null;
        if (email instanceof Error) throw email;
        return email;
      },
    });
    const result = await sendGoalMessages(nowMs, {
      client,
      claims: checks.claims,
      ownerIds: checks.ownerIds,
      send: async (chatId, html) => {
        sent.push({ chatId, text: visibleText(html) });
        return answer.now as DeliveryRecord;
      },
      ideaRows: async (_ms, date) => ({ date, scans: [], prior: [], month: [], priceSource: 'yfinance', companies: [], insiders: [], sales: [], earnings: [], outcomes: [], labelledOn: null }),
      standing: async () => ({ source: 'Yahoo Finance', on: '2026-12-24', status: 'ahead', difference: 2_300, dayChange: 0 }),
      practice: () => null,
      appUrl: 'https://lyra.test',
      ...extra,
    });
    return { ...result, ...checks.used() };
  };
  const enrol = () => store.saveMember({ chatId: OWNER, name: 'Owner', role: 'owner', joinedAt: '2026-10-01T00:00:00Z', topics: [], holdings: [], reads: { morning: true, evening: true }, paused: false });
  return { world, asked, sent, answer, fire, enrol };
}

/** The owner's account has confirmed a second chat as well. */
const twoChats = () => {
  const data = people();
  data.notification_channels!.push({ user_id: '1', channel_type: 'telegram', destination: '103', is_active: true, is_verified: true });
  data.telegram_chat_proofs!.push({ chat_id: '103', user_id: '1' });
  return data;
};

describe('who it is for', () => {
  it('is the owner in the store while the store answers, and no account is looked up', async () => {
    const { fire, enrol, sent, asked } = rig({ emails: { 2: 'owner@example.test' } });
    await enrol();
    expect(await fire(TEN)).toMatchObject({ status: 'sent', delivered: 1, ownerBy: 'store', claimBy: 'store' });
    expect(sent.map(({ chatId }) => chatId)).toEqual([OWNER]);
    expect(asked.emails).toEqual([]);
  });

  it('is nobody when the store answers that there is no owner: no account is looked up', async () => {
    const { fire, sent, asked } = rig();
    expect(await fire(TEN)).toMatchObject({ status: 'rule_stands', why: 'not_owner', ownerBy: 'store' });
    expect(sent).toEqual([]);
    expect(asked.emails).toEqual([]);
  });

  it('is the founder\'s own account when the store does not answer, and nobody else', async () => {
    const { world, fire, sent } = rig();
    world.store = false;
    expect(await fire(TEN)).toMatchObject({ status: 'sent', recipients: 1, delivered: 1, ownerBy: 'account', claimBy: 'database' });
    expect(sent.map(({ chatId }) => chatId)).toEqual([OWNER]);
  });

  it('is nobody when no account is the founder\'s, its email is not confirmed, or none is set', async () => {
    for (const emails of [{ ...EMAILS, 1: 'other@example.test' }, { ...EMAILS, 1: null }]) {
      const { world, fire, sent } = rig({ emails });
      world.store = false;
      expect(await fire(TEN)).toMatchObject({ status: 'rule_stands', why: 'not_owner', ownerBy: 'account' });
      expect(sent).toEqual([]);
    }
    vi.stubEnv('FOUNDER_EMAILS', '');
    const { world, fire, sent } = rig({ emails: { 1: '', 2: null } });
    world.store = false;
    expect(await fire(TEN)).toMatchObject({ status: 'rule_stands', why: 'not_owner' });
    expect(sent).toEqual([]);
  });

  it('is nobody when more than one chat matches, on one account or on two', async () => {
    for (const run of [rig({ data: twoChats() }), rig({ emails: { ...EMAILS, 2: 'owner.two@example.test' } })]) {
      run.world.store = false;
      expect(await run.fire(TEN)).toMatchObject({ status: 'rule_stands', why: 'several_chats' });
      expect(run.sent).toEqual([]);
    }
  });

  it('is nobody when the chat is a group', async () => {
    const data = people();
    data.notification_channels![0]!.destination = '-100101';
    data.telegram_chat_proofs![0]!.chat_id = '-100101';
    const { world, fire, sent } = rig({ data });
    world.store = false;
    expect(await fire(TEN)).toMatchObject({ status: 'rule_stands', why: 'no_chat' });
    expect(sent).toEqual([]);
  });

  it('sends nothing, and says the store is away, when any account cannot be read', async () => {
    for (const userId of ['1', '2']) {
      const { world, fire, sent } = rig({ emails: { ...EMAILS, [userId]: new Error('no answer') } });
      world.store = false;
      await expect(fire(TEN)).rejects.toBeInstanceOf(CircleStoreUnreachable);
      expect(sent).toEqual([]);
    }
  });

  it('never writes to a chat the founder\'s account saved and did not confirm, though someone else did', async () => {
    const data = people();
    data.telegram_chat_proofs = [{ chat_id: '102', user_id: '2' }];
    data.notification_channels![0]!.destination = '102';
    const { world, fire, sent } = rig({ data });
    world.store = false;
    expect(await fire(TEN)).toMatchObject({ status: 'rule_stands', why: 'no_chat' });
    expect(sent).toEqual([]);
  });

  it('takes an email only once it is confirmed, and an unread account as no answer', async () => {
    const reads = (user: { email?: string; email_confirmed_at?: string } | null, error: unknown = null) => ({ auth: { admin: { getUserById: async () => ({ data: { user }, error }) } } });
    expect(await confirmedEmail(reads({ email: 'owner@example.test', email_confirmed_at: '2026-10-01T00:00:00Z' }), '1')).toBe('owner@example.test');
    expect(await confirmedEmail(reads({ email: 'owner@example.test' }), '1')).toBeNull();
    expect(await confirmedEmail(reads(null), '1')).toBeNull();
    await expect(confirmedEmail(reads(null, { message: 'down' }), '1')).rejects.toThrow('could not be read');
  });

  it('puts no email and no chat in a result or a log', async () => {
    const { world, fire } = rig({ data: twoChats() });
    world.store = false;
    const said = JSON.stringify([await fire(TEN), vi.mocked(console.warn).mock.calls]);
    expect(said).not.toMatch(/example\.test|10[123]/);
  });

  it('uses neither second way once the message is not for the owner alone', async () => {
    const { world, fire, sent } = rig({ withoutStore: false });
    world.store = false;
    await expect(fire(TEN)).rejects.toBeInstanceOf(CircleStoreUnreachable);
    await expect(fire(TEN, { ruleStands: false })).rejects.toBeInstanceOf(CircleStoreUnreachable);
    expect(sent).toEqual([]);
  });
});

describe('once a day', () => {
  it('goes once when the store is away for the first firing and back for the second', async () => {
    const { world, fire, enrol, sent } = rig();
    await enrol();
    world.store = false;
    expect(await fire(TEN)).toMatchObject({ delivered: 1, claimBy: 'database' });
    world.store = true;
    expect(await fire(HALF_PAST)).toMatchObject({ status: 'sent', recipients: 0, skipped: 1, ownerBy: 'store', claimBy: 'store' });
    expect(sent).toHaveLength(1);
  });

  it('goes once when the store is there for the first firing and away for the second', async () => {
    const { world, fire, enrol, sent } = rig();
    await enrol();
    expect(await fire(TEN)).toMatchObject({ delivered: 1, claimBy: 'store' });
    world.store = false;
    expect(await fire(HALF_PAST)).toMatchObject({ recipients: 0, skipped: 1, ownerBy: 'account', claimBy: 'database' });
    expect(sent).toHaveLength(1);
  });

  it('goes once when two firings overlap with the store away', async () => {
    const { world, fire, sent } = rig();
    world.store = false;
    await Promise.all([fire(TEN), fire(TEN)]);
    expect(sent).toHaveLength(1);
  });

  it('sends nothing when neither answers, and goes at the next firing once the database does', async () => {
    const { world, fire, sent } = rig();
    Object.assign(world, { store: false, database: false });
    await expect(fire(TEN)).rejects.toBeInstanceOf(ClaimUnanswered);
    expect(sent).toEqual([]);
    world.database = true;
    expect(await fire(HALF_PAST)).toMatchObject({ delivered: 1, claimBy: 'database' });
  });

  it('sends nothing when only the store answers, as a copy may have gone without it', async () => {
    const { world, fire, enrol, sent } = rig();
    await enrol();
    world.store = false;
    await fire(TEN);
    Object.assign(world, { store: true, database: false });
    await expect(fire(HALF_PAST)).rejects.toBeInstanceOf(ClaimUnanswered);
    // The store's own claim was given back, so the row is what decides from here.
    world.database = true;
    expect(await fire(HALF_PAST)).toMatchObject({ skipped: 1 });
    expect(sent).toHaveLength(1);
  });

  it('tries again with the store away only after a refusal, never after no clear answer', async () => {
    for (const [failureKind, copies] of [['refused_retry', 2], ['unknown', 1]] as const) {
      const { world, fire, answer, sent } = rig();
      world.store = false;
      answer.now = { status: 'failed', failureKind, errorMessage: 'telegram sendMessage failed' };
      expect((await fire(TEN)).failed).toBe(1);
      answer.now = { status: 'sent' };
      await fire(HALF_PAST);
      expect(sent, failureKind).toHaveLength(copies);
    }
  });
});

describe('while the store is away', () => {
  it('asks it once and then waits for it no more', async () => {
    const { world, fire, asked } = rig();
    world.store = false;
    await fire(TEN);
    expect(asked.store).toBe(1);
  });

  it('gives a refused copy back without the store', async () => {
    const { world, fire, enrol, answer, sent } = rig();
    await enrol();
    world.store = false;
    answer.now = { status: 'failed', failureKind: 'refused_retry', errorMessage: 'telegram sendMessage 429' };
    expect(await fire(TEN)).toMatchObject({ status: 'sent', failed: 1 });
    Object.assign(world, { store: true });
    answer.now = { status: 'sent' };
    expect(await fire(HALF_PAST)).toMatchObject({ delivered: 1, claimBy: 'store' });
    expect(sent).toHaveLength(2);
  });
});

describe('why nothing was sent', () => {
  const change = (edit: (data: Record<string, Row[]>) => void) => {
    const data = people();
    edit(data);
    return data;
  };
  it.each([
    ['no_goal', change((data) => { data.account_goals = data.account_goals!.slice(1); })],
    ['no_goal', change((data) => { data.account_goals = []; })],
    ['no_chat', change((data) => { data.telegram_chat_proofs = data.telegram_chat_proofs!.slice(1); })],
    ['no_chat', change((data) => { data.notification_channels = []; })],
    ['no_currency', change((data) => { data.account_goals = []; data.operator_profiles = [{ user_id: '1', goal_target_amount: 250_000 }]; })],
    ['muted', change((data) => { data.user_alert_preferences = [{ user_id: '1', mute_all: true }]; })],
    ['muted', change((data) => { data.preference_profiles = [{ user_id: '1', profile: { goalMessage: { on: false } } }]; })],
    ['not_owner', change((data) => { data.notification_channels = data.notification_channels!.slice(1); })],
  ])('says %s, whichever way the owner is known', async (why, data) => {
    for (const store of [true, false]) {
      const { world, fire, enrol, sent } = rig({ data });
      await enrol();
      world.store = store;
      expect(await fire(TEN)).toMatchObject({ status: 'rule_stands', why, recipients: 0, ownerBy: store ? 'store' : 'account' });
      expect(sent).toEqual([]);
    }
  });
});

it('says that no cash is saved, on a line of its own, when the total is of shares alone', async () => {
  const { fire, enrol, sent } = rig();
  await enrol();
  await fire(TEN, { standing: async () => ({ source: 'Yahoo Finance', on: '2026-12-24', status: 'ahead', difference: 2_300, dayChange: 0, noCash: true }) });
  expect(sent[0]!.text.split('\n').slice(3, 7)).toEqual([
    '🧭 Lyra goal · Sun 27 Dec',
    'A$2,300 ahead of your path to A$250,000 by June 2034.',
    'You have no cash saved, so this counts only your shares.',
    '',
  ]);
});

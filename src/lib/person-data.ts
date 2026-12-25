/**
 * Everything Lyra holds about one account, in one list, and the one path that exports or erases it.
 *
 * Server only: it takes the service-role client, and every query is pinned to ids that come from the
 * verified session. A new table with a user id MUST be added to PERSON_TABLES - the test beside this
 * file reads the migrations and fails until it is.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { CLEAR_LOCAL_LABEL } from '@/lib/account';
import { CircleStore, circleStoreConfigured, upstashRedis, type RedisCommand } from '@/lib/circle/store';
import { chatRef } from '@/lib/feedback/store';
import { fetchAllRows } from '@/lib/supabase/paging';

export interface PersonTable {
  table: string;
  /** The column holding the account id. */
  column: string;
  /**
   * 'cascade': the database removes the row when the account goes. 'delete': it would only blank the
   * id (or has no link at all), so the row is removed here first.
   */
  erase: 'cascade' | 'delete';
}

const cascade = (...tables: string[]): PersonTable[] => tables.map((table) => ({ table, column: 'user_id', erase: 'cascade' }));
const explicit = (...tables: string[]): PersonTable[] => tables.map((table) => ({ table, column: 'user_id', erase: 'delete' }));

export const PERSON_TABLES: readonly PersonTable[] = [
  { table: 'profiles', column: 'id', erase: 'cascade' },
  ...cascade(
    'activation_events', 'ai_runs', 'alert_mutes', 'call_records', 'channel_pairing_codes', 'chat_turns', 'community_idea_votes',
    'content_feedback', 'execution_audit_logs', 'findings', 'inbound_messages', 'interaction_events',
    'notification_channels', 'notification_deliveries', 'notification_events', 'onboarding_progress',
    'operator_profiles', 'order_approvals', 'order_intents', 'outbound_messages', 'paper_accounts',
    'paper_bot_research_candidates', 'paper_equity_snapshots', 'paper_orders', 'paper_positions',
    'paper_trade_journal', 'paper_trades', 'portfolio_positions', 'portfolio_signal_overlay', 'preference_profiles',
    'push_subscriptions', 'research_tasks', 'simulation_runs', 'stock_alerts', 'telegram_chat_proofs', 'ticker_alert_preferences',
    'trade_day_snapshots', 'trade_journal_entries', 'trading_settings', 'user_alert_preferences',
    'user_education_progress', 'user_research_notes', 'user_settings', 'user_strategies', 'user_trade_logs',
    'watchlist_items', 'watchlist_signal_overlay',
    // Written before their migrations are on main or applied (067, 068, 077, 081 to 083); a missing table is skipped.
    'holding_plans', 'trade_reasons', 'person_facts', 'send_queue', 'message_log', 'message_events',
    // Migration 118 (Changes Lyra made), applied by hand; a missing table is skipped.
    'confirmed_changes',
    // Migration 123 (Your feedback), applied by hand; a missing table is skipped.
    'feedback_issues',
    // Migration 128 (what an account has sold), applied by hand; a missing table is skipped.
    'sold_lots',
    // Migration 132 (the goal as a plan), applied by hand; a missing table is skipped.
    'account_goals',
    // Migration 133 (the monthly amount), applied by hand; a missing table is skipped.
    'account_deposits',
    // Migration 143 (the fall a reader would sit through), applied by hand; a missing table is skipped.
    'account_fall_limits',
    // Migration 134 (why a pretend trade was made), applied by hand; a missing table is skipped.
    'paper_trade_ideas',
  ),
  // Migration 069, applied to the live database on 10 Dec 2026; a missing table is skipped.
  { table: 'people', column: 'auth_user_id', erase: 'cascade' },
  ...explicit('api_usage_logs', 'briefing_subscribers', 'community_ideas', 'notification_engagements'),
];

/**
 * Tables that hang off the person record, not the account id (069, 070). The database removes their
 * rows with the person.
 */
export const LINKED_TABLES: ReadonlyArray<{ table: string; order: string }> = [
  { table: 'identities', order: 'id' },
  { table: 'circle_members', order: 'chat_id' },
];

/** What only the reader can clear, said plainly in the export and by the delete. */
export const ON_YOUR_DEVICE =
  `This browser keeps its own copy of some things (holdings, watchlist, notes, settings and any AI key you entered) under names starting with 'lyra'. Lyra's server cannot reach them: use \"${CLEAR_LOCAL_LABEL}\" in Account on each device you used.`;

/** What the download and the deletion do not reach, said in the download itself. */
export const HELD_BY_CHAT =
  'What Lyra holds under a Telegram chat (the invite-only circle, and briefings you signed up for on Telegram without signing in) is included only for a chat connected with the Connect Telegram button in the app and not sent STOP since. For any other chat, including one where you sent STOP, /leave there deletes your circle record (feedback notes you sent stay), and STOP ends the briefings, after which /forget there deletes the ended sign-up, with any ratings and written replies filed under it.';

export interface Person {
  userId: string;
  /** Only a confirmed address: it is used to find an emailed briefing subscription. */
  email: string | null;
}

/** Only an absent table is skipped. A wrong column or any other failure is never read as "no table". */
const NO_TABLE = new Set(['PGRST205', '42P01']);

/** What each table is paged by: 'id', except where there is none - then columns that tell its rows apart. */
const ORDER_COLUMNS: Record<string, string[]> = {
  preference_profiles: ['user_id'],
  account_goals: ['user_id'],
  account_deposits: ['month'],
  account_fall_limits: ['user_id'],
  paper_trade_ideas: ['paper_trade_id'],
  holding_plans: ['symbol'],
  trade_reasons: ['trade_log_id'],
  send_queue: ['kind', 'slot', 'slot_date'],
  telegram_chat_proofs: ['chat_id'],
};
const SECRET_COLUMNS = new Set(['verification_code', 'code_hash', 'token', 'p256dh', 'auth', 'endpoint_secret']);

type Row = Record<string, unknown>;

function redact(table: string, row: Row): Row {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => {
      const secret =
        SECRET_COLUMNS.has(key) ||
        (table === 'push_subscriptions' && key === 'endpoint') ||
        (typeof value === 'string' && value.startsWith('https://hooks.slack.com/'));
      return [key, secret && value ? '(kept secret)' : value];
    }),
  );
}

/**
 * The chats this account confirmed, from the server's own record (migration 071). No table, or no
 * right to read it, means no chats.
 */
export async function pairedChats(admin: SupabaseClient, userId: string): Promise<string[]> {
  const { data, error } = await admin.from('telegram_chat_proofs').select('chat_id').eq('user_id', userId);
  if (error && !NO_TABLE.has(error.code) && error.code !== '42501') throw new Error(`telegram_chat_proofs: ${error.message}`);
  return [...new Set((data ?? []).map((row) => String(row.chat_id ?? '')).filter(Boolean))];
}

/** Subscriptions made without signing in, matched by confirmed details. */
export async function otherSubscriberIds(admin: SupabaseClient, person: Person, chats: string[]): Promise<string[]> {
  const matches: Array<[string, string[]]> = [
    ['user_id', [person.userId]],
    ['telegram_chat_id', chats],
    ['email', person.email ? [person.email.toLowerCase()] : []],
  ];
  const ids = new Set<string>();
  for (const [column, values] of matches) {
    if (values.length === 0) continue;
    const { data, error } = await admin.from('briefing_subscribers').select('id').in(column, values);
    if (error && !NO_TABLE.has(error.code)) throw new Error(`briefing_subscribers: ${error.message}`);
    for (const row of data ?? []) ids.add(String(row.id));
  }
  return [...ids];
}

/**
 * The reader's person records: the account's own, and any joined to no account that holds their
 * confirmed sign-in address. Another account's record is never taken, whatever it holds.
 */
async function personRecords(admin: SupabaseClient, person: Person): Promise<{ own: string[]; unjoined: string[] }> {
  const rows = async (query: PromiseLike<{ data: unknown; error: { code: string; message: string } | null }>) => {
    const { data, error } = await query;
    if (error && !NO_TABLE.has(error.code)) throw new Error(`person record: ${error.message}`);
    return (data ?? []) as Row[];
  };
  const own = (await rows(admin.from('people').select('id').eq('auth_user_id', person.userId))).map((row) => String(row.id));
  const email = person.email?.toLowerCase();
  const held = email ? await rows(admin.from('identities').select('person_id').eq('kind', 'email').eq('value', email)) : [];
  const found = new Set(held.map((row) => String(row.person_id)));
  const others = [...found].filter((id) => !own.includes(id));
  if (others.length === 0) return { own, unjoined: [] };
  const loose = await rows(admin.from('people').select('id, auth_user_id').in('id', others));
  return { own, unjoined: loose.filter((row) => !row.auth_user_id).map((row) => String(row.id)) };
}

async function circleNotes(redis: RedisCommand, chatId: string): Promise<string[]> {
  const raw = await redis(['LRANGE', 'lyra:circle:feedback', 0, -1]);
  return (Array.isArray(raw) ? raw : []).filter((entry): entry is string => {
    if (typeof entry !== 'string') return false;
    try {
      return (JSON.parse(entry) as { chatId?: string }).chatId === chatId;
    } catch {
      return false;
    }
  });
}

/** What the Telegram circle holds for these chats. The download and the "what Lyra knows" page both read it here. */
export async function circleRecords(redis: RedisCommand, chats: string[]) {
  const store = new CircleStore(redis);
  const records = [];
  for (const chatId of chats) {
    const member = await store.getMember(chatId);
    const turns = await store.turns(chatId);
    const requests = await store.requestsFrom(chatId);
    const feedback = (await circleNotes(redis, chatId)).map((note) => JSON.parse(note) as Row);
    const ratings = await store.ratingsBy(chatId);
    // The last short read sent to the chat, kept for eight days so /read can show it again.
    const lastRead = await store.shortRead(chatId);
    if (member || turns.length || requests.length || feedback.length || ratings.length || lastRead) records.push({ chatId, member, turns, requests, feedback, ratings, lastRead });
  }
  return records;
}

export interface PersonDeps {
  redis?: RedisCommand;
  sharedStore?: boolean;
}

export async function exportPerson(admin: SupabaseClient, person: Person, deps: PersonDeps = {}) {
  const redis = deps.redis ?? upstashRedis;
  const tables: Record<string, Row[]> = {};
  const incomplete: string[] = [];
  for (const { table, column } of PERSON_TABLES) {
    let missing = false;
    const { rows, complete } = await fetchAllRows<Row>(async (from, to) => {
      let query = admin.from(table).select('*').eq(column, person.userId);
      for (const by of ORDER_COLUMNS[table] ?? ['id']) query = query.order(by, { ascending: true });
      const page = await query.range(from, to);
      if (page.error && NO_TABLE.has(page.error.code)) missing = true;
      return page;
    });
    if (missing) continue;
    if (!complete) incomplete.push(table);
    if (rows.length > 0) tables[table] = rows.map((row) => redact(table, row));
  }

  const chats = await pairedChats(admin, person.userId);
  const subscribers = await otherSubscriberIds(admin, person, chats);
  if (subscribers.length > 0) {
    const { data } = await admin.from('briefing_subscribers').select('*').in('id', subscribers);
    tables.briefing_subscribers = (data ?? []).map((row) => redact('briefing_subscribers', row));
  }

  try {
    const { own, unjoined } = await personRecords(admin, person);
    if (unjoined.length > 0) {
      const { data } = await admin.from('people').select('*').in('id', unjoined);
      tables.people = [...(tables.people ?? []), ...((data ?? []) as Row[])];
    }
    const ids = [...own, ...unjoined];
    for (const { table, order } of ids.length ? LINKED_TABLES : []) {
      const { rows, complete } = await fetchAllRows<Row>((from, to) => admin.from(table).select('*').in('person_id', ids).order(order, { ascending: true }).range(from, to));
      if (!complete) incomplete.push(table);
      if (rows.length > 0) tables[table] = rows;
    }
  } catch {
    incomplete.push(...LINKED_TABLES.map((entry) => entry.table));
  }

  const circle = (deps.sharedStore ?? circleStoreConfigured()) ? await circleRecords(redis, chats) : [];
  return { tables, circle, incomplete, notIncluded: HELD_BY_CHAT, onYourDevice: ON_YOUR_DEVICE };
}

/**
 * Remove everything outside what the database cascades, then the account itself. The account goes
 * last: if any step fails it still exists, and asking again finishes the job.
 */
export async function erasePerson(admin: SupabaseClient, person: Person, deps: PersonDeps = {}): Promise<{ onYourDevice: string }> {
  const redis = deps.redis ?? upstashRedis;
  const gone = async (what: string, query: PromiseLike<{ error: { code: string; message: string } | null }>) => {
    const { error } = await query;
    if (error && !NO_TABLE.has(error.code)) throw new Error(`${what}: ${error.message}`);
  };

  const chats = await pairedChats(admin, person.userId);
  const subscribers = await otherSubscriberIds(admin, person, chats);
  // Looked up before anything goes: the account's own record goes with the account, the others do not.
  const { unjoined } = await personRecords(admin, person);

  // The messaging counter's only per-person keys: a two-day marker named after a delivery.
  const { data: deliveries } = await admin
    .from('notification_deliveries')
    .select('id')
    .eq('user_id', person.userId)
    .order('delivered_at', { ascending: false })
    .limit(50);

  if (deps.sharedStore ?? circleStoreConfigured()) {
    const store = new CircleStore(redis);
    for (const chatId of chats) {
      for (const note of await circleNotes(redis, chatId)) await redis(['LREM', 'lyra:circle:feedback', 0, note]);
      if (!(await store.removeMember(chatId))) throw new Error('circle_members: delete failed');
    }
    for (const row of deliveries ?? []) await redis(['DEL', `lyra:msg:once:traded:${row.id}`]);
  }

  if (subscribers.length > 0) {
    await gone('content_feedback', admin.from('content_feedback').delete().in('subscriber_id', subscribers));
  }
  if (chats.length > 0) {
    await gone('content_feedback', admin.from('content_feedback').delete().in('reader_ref', chats.map((chat) => chatRef(chat))));
  }
  for (const { table, column, erase } of PERSON_TABLES) {
    if (erase === 'delete') await gone(table, admin.from(table).delete().eq(column, person.userId));
  }
  if (subscribers.length > 0) await gone('briefing_subscribers', admin.from('briefing_subscribers').delete().in('id', subscribers));
  if (unjoined.length > 0) await gone('people', admin.from('people').delete().in('id', unjoined));

  const { error } = await admin.auth.admin.deleteUser(person.userId);
  if (error) throw new Error(`account: ${error.message}`);
  return { onYourDevice: ON_YOUR_DEVICE };
}

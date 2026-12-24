/**
 * The current number behind pilot gates 1 to 5 (board row 316), for the owner's screen. Counts only:
 * no name, chat id or message text leaves this file, and nothing is logged. A number that cannot be
 * read is null, which the screen shows as "not enough data yet" - never as zero.
 */
import { wasNotDelivered } from '@/lib/messaging/log';
import cases from '../../../lyra-evals/messaging/exam/cases.json';
import { CircleStore } from '@/lib/circle/store';
import { MESSAGE_TYPES, totals, type MessageType, type Totals } from '@/lib/messaging/ledger';
import { PILOT_SETTINGS } from '@/lib/pilot-gates/settings';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

export interface GateLine {
  label: string;
  /** null = not enough data yet. */
  value: string | null;
  note?: string;
}

export interface Gate {
  gate: 1 | 2 | 3 | 4 | 5;
  title: string;
  lines: GateLine[];
}

type Row = Record<string, unknown>;
/** The parts of the database client this reads with, so tests can stand one in. */
export interface PilotDb {
  from(table: string): { select(columns: string): PilotQuery };
}
export interface PilotQuery extends PromiseLike<{ data: unknown; error: unknown }> {
  eq(column: string, value: unknown): PilotQuery;
  gt(column: string, value: unknown): PilotQuery;
  not(column: string, operator: string, value: unknown): PilotQuery;
  gte(column: string, value: unknown): PilotQuery;
  in(column: string, values: unknown[]): PilotQuery;
  order(column: string): PilotQuery;
  range(from: number, to: number): PilotQuery;
}

export interface PilotSources {
  db: PilotDb | null;
  memberIds: () => Promise<string[]>;
  /** One whole UTC day of the ledger, `back` days before today. */
  ledgerDay: (back: number) => Promise<Totals>;
  canaryUserId?: string;
  now?: number;
}

const PAGE = 1000;
/** Ids per `in` filter, so the request address stays short. */
const CHUNK = 100;
const DAY = 86_400_000;
/** Lines no record can answer. */
const BY_HAND = 'checked by hand';

/** Every row, or null if any page could not be read: a part answer would understate the count. */
async function readAll(query: () => PilotQuery, orderBy: string[]): Promise<Row[] | null> {
  const rows: Row[] = [];
  try {
    for (let from = 0; ; from += PAGE) {
      let page = query();
      for (const column of orderBy) page = page.order(column);
      const { data, error } = await page.range(from, from + PAGE - 1);
      if (error || !Array.isArray(data)) return null;
      rows.push(...(data as Row[]));
      if (data.length < PAGE) return rows;
    }
  } catch {
    return null;
  }
}

async function gateOne(sources: PilotSources): Promise<Gate> {
  const covered = new Set((cases as { type: string }[]).map((entry) => entry.type));
  const lines: GateLine[] = [
    { label: 'Message types with an exam case', value: `${MESSAGE_TYPES.filter((type) => covered.has(type)).length} of ${MESSAGE_TYPES.length}` },
  ];

  const window = PILOT_SETTINGS.ledgerDays;
  let days: Totals[] | null = null;
  try {
    days = [];
    for (let back = 1; back <= window; back += 1) days.push(await sources.ledgerDay(back));
  } catch {
    days = null;
  }
  const count = (day: Totals, type: MessageType, metric: 'accepted' | 'failed') =>
    Object.entries(day).reduce((sum, [field, value]) => {
      const [t, , m, tier] = field.split('|');
      return t === type && m === metric && tier === 'all' ? sum + value : sum;
    }, 0);
  const anything = days?.some((day) => MESSAGE_TYPES.some((type) => count(day, type, 'accepted') + count(day, type, 'failed') > 0));

  if (!days || !anything) {
    lines.push({ label: `Sends counted, last ${window} whole days`, value: null, note: days ? 'The ledger holds no send for these days.' : 'The send ledger could not be read.' });
  } else {
    for (const type of MESSAGE_TYPES) {
      const sentDays = days.filter((day) => count(day, type, 'accepted') > 0).length;
      const accepted = days.reduce((sum, day) => sum + count(day, type, 'accepted'), 0);
      const failed = days.reduce((sum, day) => sum + count(day, type, 'failed'), 0);
      if (accepted + failed > 0) {
        lines.push({ label: `${type.replace(/_/g, ' ')}: days with a send`, value: `${sentDays} of ${window}`, note: `${accepted} accepted, ${failed} failed` });
      }
    }
    const silent = MESSAGE_TYPES.filter((type) => days.every((day) => count(day, type, 'accepted') + count(day, type, 'failed') === 0));
    if (silent.length) lines.push({ label: 'Types with no send counted', value: silent.map((type) => type.replace(/_/g, ' ')).join(', '), note: 'Some are not due every day, or are switched off.' });
  }
  lines.push({ label: 'One command menu, buttons under scheduled messages', value: BY_HAND, note: 'Seen in Telegram; nothing records it.' });
  return { gate: 1, title: 'What is in flight has landed', lines };
}

/** Gates 2 and 3 share these reads. */
async function peopleReads(db: PilotDb | null) {
  if (!db) return { people: null, chats: null };
  const [people, chats] = await Promise.all([
    readAll(() => db.from('people').select('id, auth_user_id, is_test'), ['id']),
    readAll(() => db.from('identities').select('person_id, value').eq('kind', 'telegram'), ['id']),
  ]);
  return { people, chats };
}

async function gateTwo(sources: PilotSources, members: string[] | null, people: Row[] | null, chats: Row[] | null): Promise<Gate> {
  const db = sources.db;
  const stored = db ? await readAll(() => db.from('circle_members').select('chat_id, person_id'), ['chat_id']) : null;
  const inDatabase = new Set((stored ?? []).map((row) => String(row.chat_id)));
  const withAccount = new Set((people ?? []).filter((row) => row.auth_user_id).map((row) => row.id));
  const personOfChat = new Map((chats ?? []).map((row) => [String(row.value), row.person_id]));
  const none = !members?.length;
  const note = members === null ? 'The circle store could not be read.' : none ? 'The circle store holds no member.' : undefined;
  return {
    gate: 2,
    title: 'One person',
    lines: [
      { label: 'Circle members (Redis)', value: none ? null : String(members.length), note },
      { label: 'Circle members Lyra also has on file', value: none || !stored ? null : `${members.filter((id) => inDatabase.has(id)).length} of ${members.length}`, note: stored ? undefined : 'Those records could not be read.' },
      { label: 'Circle members joined to an app account', value: none || !people || !chats ? null : `${members.filter((id) => withAccount.has(personOfChat.get(id))).length} of ${members.length}` },
      { label: 'Export and forget cover every kind of record', value: 'checked by tests', note: 'The person-data tests run on every change.' },
      { label: 'Holding and topic added in Telegram show in the app', value: BY_HAND, note: 'With a test member.' },
    ],
  };
}

async function gateThree(sources: PilotSources, members: string[] | null, people: Row[] | null, chats: Row[] | null): Promise<Gate> {
  const title = 'The real book and the reader’s rules';
  const unread = (note: string): Gate => ({
    gate: 3,
    title,
    lines: [
      { label: 'Readers with a real holding', value: null, note },
      { label: 'Readers with at least one rule', value: null, note },
    ],
  });
  const db = sources.db;
  if (!db || !people || !chats || !members) return unread('Accounts, circle members or the test marks could not be read.');

  const [positions, watched, plans] = await Promise.all([
    readAll(() => db.from('portfolio_positions').select('user_id, stop_loss_price, take_profit_price').eq('is_active', true).gt('quantity', 0), ['id']),
    readAll(() => db.from('watchlist_items').select('user_id').eq('is_active', true).not('target_price', 'is', null), ['id']),
    readAll(() => db.from('holding_plans').select('user_id').not('level', 'is', null), ['user_id', 'symbol']),
  ]);
  if (!positions || !watched || !plans) return unread('Holdings or rules could not be read.');

  const testPeople = new Set(people.filter((row) => row.is_test === true).map((row) => row.id));
  const accounts = new Set(
    people.filter((row) => row.auth_user_id && !testPeople.has(row.id) && row.auth_user_id !== sources.canaryUserId).map((row) => String(row.auth_user_id)),
  );
  // A member joined to an account is that account's reader, counted once.
  const accountPeople = new Set(people.filter((row) => row.auth_user_id).map((row) => row.id));
  const personOfChat = new Map(chats.map((row) => [String(row.value), row.person_id]));
  const circleOnly = members.filter((id) => {
    const person = personOfChat.get(id);
    return !person || (!accountPeople.has(person) && !testPeople.has(person));
  }).length;

  const readers = accounts.size + circleOnly;
  const holders = new Set(positions.map((row) => String(row.user_id)).filter((id) => accounts.has(id)));
  const ruled = new Set(
    [...positions.filter((row) => row.stop_loss_price != null || row.take_profit_price != null), ...watched, ...plans]
      .map((row) => String(row.user_id))
      .filter((id) => accounts.has(id)),
  );
  const share = (n: number, threshold: number): Pick<GateLine, 'value' | 'note'> =>
    readers < PILOT_SETTINGS.minReaders
      ? { value: null, note: `${readers} readers; a share is shown from ${PILOT_SETTINGS.minReaders}.` }
      : { value: `${n} of ${readers} (${Math.round((n / readers) * 100)}%)`, note: `Proposed threshold: more than ${Math.round(threshold * 100)}%.` };

  return {
    gate: 3,
    title,
    lines: [
      { label: 'Readers with a real holding', ...share(holders.size, PILOT_SETTINGS.holdingShare) },
      { label: 'Readers with at least one rule', ...share(ruled.size, PILOT_SETTINGS.ruleShare) },
      { label: 'Readers counted', value: `${accounts.size} accounts, ${circleOnly} circle only`, note: 'People marked as test are left out; circle members have no quantities or rules.' },
      { label: 'Readers acting in line with their own rule', value: null, note: 'Waits on the call track record (table call_records, board rows 287 and 288).' },
      { label: 'Import, /level, /why, rule alerts in the reader’s words', value: BY_HAND, note: 'With a test account.' },
    ],
  };
}

/** Accounts marked as test, and the canary: left out of what readers did. null = could not be read. */
function testAccounts(people: Row[] | null, canaryUserId: string | undefined): Set<string> | null {
  if (!people) return null;
  const out = new Set(people.filter((row) => row.is_test === true && row.auth_user_id).map((row) => String(row.auth_user_id)));
  if (canaryUserId) out.add(canaryUserId);
  return out;
}

async function gateFour(sources: PilotSources, people: Row[] | null): Promise<Gate> {
  const { db } = sources;
  const weeks = PILOT_SETTINGS.ratingWeeks;
  const since = new Date((sources.now ?? Date.now()) - weeks * 7 * DAY).toISOString();
  const excluded = testAccounts(people, sources.canaryUserId);
  const ratings = db ? await readAll(() => db.from('content_feedback').select('generation_id, reader_ref, user_id, rating').not('rating', 'is', null).gte('created_at', since), ['id']) : null;

  // Which message each rating was about.
  const agentOf = new Map<string, string>();
  let readable = Boolean(db && ratings && excluded);
  if (readable) {
    const ids = [...new Set(ratings!.map((row) => String(row.generation_id)))];
    for (let from = 0; from < ids.length && readable; from += CHUNK) {
      const runs = await readAll(() => db!.from('ai_runs').select('id, agent_name').in('id', ids.slice(from, from + CHUNK)), ['id']);
      if (!runs) readable = false;
      for (const run of runs ?? []) agentOf.set(String(run.id), String(run.agent_name));
    }
  }

  const real = readable ? ratings!.filter((row) => !excluded!.has(String(row.user_id))) : [];
  const tally = (rows: Row[]) =>
    `${rows.filter((row) => row.rating === 'up').length} up, ${rows.filter((row) => row.rating === 'down').length} down, from ${new Set(rows.map((row) => row.reader_ref)).size} readers`;
  const weekly = real.filter((row) => agentOf.get(String(row.generation_id)) === PILOT_SETTINGS.weeklyReviewAgent);
  const other = real.filter((row) => !weekly.includes(row));
  const unread = readable ? undefined : 'Ratings could not be read.';

  return {
    gate: 4,
    title: 'Goal and review',
    lines: [
      {
        label: `Weekly review ratings, last ${weeks} weeks`,
        value: weekly.length ? tally(weekly) : null,
        note: unread ?? (weekly.length ? `Proposed: more up than down, from at least ${PILOT_SETTINGS.minRaters} readers.` : 'No rating of a weekly review is on record, because it is sent without rating buttons.'),
      },
      { label: `Ratings of other messages, last ${weeks} weeks`, value: other.length ? tally(other) : null, note: unread ?? 'Context only: not the gate’s measure.' },
      { label: 'Goal standing, quiet-day line, message centre, what Lyra knows', value: BY_HAND, note: 'Each seen on screen.' },
      { label: 'Legal view received', value: BY_HAND, note: 'The founder confirms it.' },
    ],
  };
}

const sydneyDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' });

async function gateFive(sources: PilotSources, people: Row[] | null): Promise<Gate> {
  const { db } = sources;
  const days = PILOT_SETTINGS.repeatDays;
  const since = new Date((sources.now ?? Date.now()) - days * DAY).toISOString();
  const excluded = testAccounts(people, sources.canaryUserId);
  const log = db ? await readAll(() => db.from('message_log').select('user_id, cause, channel, sent_at').gte('sent_at', since), ['id']) : null;
  // Scheduled messages only: an alert may rightly go twice a day. The parts of a split read are one message.
  // A send that did not go (its cause ends _not_delivered) is not a send: a failed try then the read is one message.
  const scheduled =
    log && excluded
      ? log.filter((row) => String(row.cause).startsWith('schedule:') && !String(row.cause).endsWith('_part') && !wasNotDelivered(row) && !excluded.has(String(row.user_id)))
      : null;
  const copies = new Set((scheduled ?? []).map((row) => [row.user_id, row.cause, row.channel, sydneyDay.format(new Date(String(row.sent_at)))].join('|')));

  return {
    gate: 5,
    title: 'Depth',
    lines: [
      {
        label: `Scheduled messages sent twice to a person in a day, last ${days} days`,
        value: scheduled?.length ? `${scheduled.length - copies.size} repeats in ${scheduled.length} sends` : null,
        note: scheduled ? 'Accounts only; circle messages are not logged per person.' : 'The message log or the test marks could not be read.',
      },
      {
        label: 'Readers with a trade who opened a reflection',
        value: null,
        note: `Nothing records that a reflection was opened; proposed threshold: more than ${Math.round(PILOT_SETTINGS.reflectionShare * 100)}%.`,
      },
      { label: 'A send forced to retry arrives once', value: BY_HAND, note: 'With a test reader.' },
      { label: 'Broker link, decision journal, semantic recall', value: BY_HAND, note: 'Each walked once.' },
    ],
  };
}

export function liveSources(): PilotSources {
  return {
    db: createSupabaseAdminClient() as unknown as PilotDb | null,
    memberIds: () => new CircleStore().memberIds(),
    ledgerDay: (back) => totals(1, undefined, Date.now() - back * DAY),
    canaryUserId: process.env.CANARY_USER_ID || undefined,
  };
}

export async function loadPilotGates(sources: PilotSources = liveSources()): Promise<Gate[]> {
  const members = await sources.memberIds().catch(() => null);
  const { people, chats } = await peopleReads(sources.db);
  return Promise.all([gateOne(sources), gateTwo(sources, members, people, chats), gateThree(sources, members, people, chats), gateFour(sources, people), gateFive(sources, people)]);
}

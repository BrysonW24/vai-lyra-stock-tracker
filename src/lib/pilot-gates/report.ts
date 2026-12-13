/**
 * The current number behind pilot gates 1 to 3 (board row 316), for the owner's screen. Counts only:
 * no name, chat id or message text leaves this file, and nothing is logged. A number that cannot be
 * read is null, which the screen shows as "not enough data yet" - never as zero.
 */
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
  gate: 1 | 2 | 3;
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
  order(column: string): PilotQuery;
  range(from: number, to: number): PilotQuery;
}

export interface PilotSources {
  db: PilotDb | null;
  memberIds: () => Promise<string[]>;
  /** One whole UTC day of the ledger, `back` days before today. */
  ledgerDay: (back: number) => Promise<Totals>;
  canaryUserId?: string;
}

const PAGE = 1000;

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
  lines.push({ label: 'One command menu, buttons under scheduled messages', value: null, note: 'Checked by eye in Telegram; nothing records it.' });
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
      { label: 'Circle members also in the database', value: none || !stored ? null : `${members.filter((id) => inDatabase.has(id)).length} of ${members.length}`, note: stored ? undefined : 'The database could not be read.' },
      { label: 'Circle members joined to an app account', value: none || !people || !chats ? null : `${members.filter((id) => withAccount.has(personOfChat.get(id))).length} of ${members.length}` },
      { label: 'Export and forget cover every database table', value: null, note: 'Checked by the person-data tests on every change, not counted here.' },
      { label: 'Holding and topic added in Telegram show in the app', value: null, note: 'Walked by hand with a test member.' },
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
      { label: 'Readers counted', value: `${accounts.size} accounts, ${circleOnly} circle only`, note: 'People marked as test are left out. Circle members have no quantities or rules.' },
      { label: 'Import, /level, /why, rule alerts in the reader’s words', value: null, note: 'Walked by hand with a test account.' },
    ],
  };
}

export function liveSources(): PilotSources {
  const day = 86_400_000;
  return {
    db: createSupabaseAdminClient() as unknown as PilotDb | null,
    memberIds: () => new CircleStore().memberIds(),
    ledgerDay: (back) => totals(1, undefined, Date.now() - back * day),
    canaryUserId: process.env.CANARY_USER_ID || undefined,
  };
}

export async function loadPilotGates(sources: PilotSources = liveSources()): Promise<Gate[]> {
  const members = await sources.memberIds().catch(() => null);
  const { people, chats } = await peopleReads(sources.db);
  return Promise.all([gateOne(sources), gateTwo(sources, members, people, chats), gateThree(sources, members, people, chats)]);
}

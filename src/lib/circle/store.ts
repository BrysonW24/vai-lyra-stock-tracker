/**
 * The circle's memory - who is in it, what each person follows, the last few turns of each private
 * conversation, and the feedback people sent. It lives in the Redis that is already attached, so it
 * needs no database (Lyra's is parked).
 *
 * Like the updates store this is a place where the shared store is NOT optional: a member "joined"
 * into one serverless instance's memory would be forgotten by the next request. With no shared store
 * every call throws CircleStoreUnavailable, and the bot says the circle is not switched on here.
 *
 * Keys (all under `lyra:circle:`):
 *   member:<chatId>      one member: name, topics, holdings, read settings         kept until they leave
 *   members              the set of member chat ids (who the reads go to)
 *   owners               the set of owner chat ids (who sees feedback and the member list)
 *   turns:<chatId>       the last TURNS_KEPT turns of their conversation, newest first - each turn is
 *                        read back only within 7 days of when it was said (the key itself expires 7
 *                        days after the last one)
 *   epoch:<chatId>       a counter bumped by /forget and /leave, so an answer still being written
 *                        cannot put back a conversation that was wiped while it was in flight
 *   feedback             the last FEEDBACK_KEPT feedback notes, newest first
 *   ratings:<read>       each reader's thumbs on one read (chat id -> u/d)                kept 90 days
 *   rated:<chatId>       the reads that reader rated, so /leave can take their thumbs out too
 *   requests:<chatId>    what they asked for with /tickers, newest first                  kept until they leave
 *   last-read            the last scheduled read, in parts, for /read                   kept 3 days
 *   (With CIRCLE_STORE=copy member records are also copied to Postgres, and with postgres read from
 *   there too - see members-db.ts. A record marked dbBehind missed that copy and is read from here.)
 *   once:<key>           a "this already happened" marker (a read sent to one member, an update
 *                        answered, a tap handled)
 * A chat id is Telegram's own number for the private chat with that person.
 */
import type { CueSent } from './cues';
import { normaliseCheckIn, type CheckIn } from '@/lib/preferences/check-in';
import type { Learned, Seen } from './learning';
import { sharedStoreConfigured, upstashCommand } from '@/lib/cache';
import { circleDb, type CircleDb } from '@/lib/circle/members-db';
import { SIZE_TICKS, type CapTier } from '@/lib/preferences/profile';
import type { FeedbackKind, StoredRequest } from '@/lib/preferences/requests';

/** One chat's last short read: the message as sent, and what each read of the past week showed. */
export interface ShortReadRecord {
  html: string;
  /** Oldest first. `readId` is the read it was (commands.ts readIdFor), so a second copy of one read is not taken for an earlier read. */
  shown: Array<{ at: number; readId: string; keys: string[] }>;
}

export class CircleStoreUnavailable extends Error {
  constructor() {
    super('circle store: no shared store is configured');
    this.name = 'CircleStoreUnavailable';
  }
}

/** The shared store is set up but did not answer (refused, timed out, over its limit). Nothing was read or written. */
export class CircleStoreUnreachable extends Error {
  constructor() {
    super('circle store: the shared store did not answer');
    this.name = 'CircleStoreUnreachable';
  }
}

/** One Redis command, as the Upstash REST endpoint takes it. Injected so tests can run a fake. */
export type RedisCommand = (command: (string | number)[]) => Promise<unknown>;

export const upstashRedis: RedisCommand = async (command) => {
  if (!sharedStoreConfigured()) throw new CircleStoreUnavailable();
  try {
    return await upstashCommand(command);
  } catch {
    throw new CircleStoreUnreachable();
  }
};

export function circleStoreConfigured(): boolean {
  return sharedStoreConfigured();
}

export const CIRCLE_TOPICS = [
  { id: 'asia', label: 'Asia', emoji: '🌏' },
  { id: 'europe', label: 'Europe', emoji: '🌍' },
  { id: 'us', label: 'US', emoji: '🌎' },
  { id: 'australia', label: 'Australia', emoji: '🇦🇺' },
  { id: 'tech', label: 'Tech and AI', emoji: '🤖' },
  { id: 'chips', label: 'Chips', emoji: '💾' },
  { id: 'small_caps', label: 'Small caps', emoji: '🔬' },
  { id: 'ipos', label: 'IPOs', emoji: '📜' },
  { id: 'macro', label: 'Rates, FX, oil', emoji: '🧭' },
  { id: 'crypto', label: 'Crypto', emoji: '🪙' },
] as const;

export type CircleTopic = (typeof CIRCLE_TOPICS)[number]['id'];
const TOPIC_IDS: ReadonlySet<string> = new Set(CIRCLE_TOPICS.map((topic) => topic.id));

export function isCircleTopic(value: string): value is CircleTopic {
  return TOPIC_IDS.has(value);
}

export type ReadKind = 'morning' | 'evening';

export interface CircleMember extends Learned {
  chatId: string;
  /** Telegram first name as they set it, bounded - for a greeting and the owner's member list. */
  name: string;
  role: 'member' | 'owner';
  joinedAt: string;
  topics: CircleTopic[];
  /** Company sizes they ticked. Absent or empty = no choice made. */
  capTiers?: CapTier[];
  /** Tickers as they typed them (Yahoo style: NVDA, CBA.AX, 005930.KS), at most MAX_HOLDINGS. */
  holdings: string[];
  /** Names they muted: still held, left out of "Your names" in their reads. */
  muted?: string[];
  /** Which scheduled reads they get. Both on when they join. */
  reads: Record<ReadKind, boolean>;
  /** Paused = no scheduled reads; chat still works. */
  paused: boolean;
  /** Set when the pause was Lyra's, because Telegram said the chat had blocked the bot - so they are told once when they are back. */
  pausedBy?: 'blocked' | null;
  /** Set from joining until they tap Looks right: while `awaitingNames`, a bare list of tickers is their names. */
  setup?: { awaitingNames: boolean; at: string } | null;
  /** A /leave or /kick whose database delete has not gone through yet: paused, and cannot resume. */
  removing?: boolean;
  /** The one-time check-in, once it has been sent. */
  checkIn?: CheckIn | null;
  /** The cues sent to them in the last 14 days: so one is never repeated and the next can refer back. */
  cuesSent?: CueSent[];
  /** They tapped Fewer of these: at most one cue message a week. */
  fewerCues?: boolean;
}

export interface Turn {
  role: 'user' | 'lyra';
  text: string;
  at: string;
}

export interface FeedbackNote {
  chatId: string;
  name: string;
  text: string;
  /**
   * Where it came from: an explicit /feedback, a thumbs-down reason, or a reply to a read the member
   * had rated. Always the member's own words or a fixed label - never text a model wrote.
   * 'conversation' is kept only so notes stored by v0.144.0 drafts still render.
   */
  via: 'command' | 'conversation' | 'rating' | 'reply';
  /** The read it was about, when it was about one. */
  readId: string | null;
  at: string;
  /** What kind of note, from the command they used (/bug, /idea, /praise). */
  about?: FeedbackKind;
}

export const MAX_HOLDINGS = 20;
const REQUESTS_KEPT = 50;
export const TURNS_KEPT = 12;
const TURN_CHARS = 800;
const TURNS_TTL = 7 * 86_400;
const FEEDBACK_KEPT = 500;
const FEEDBACK_CHARS = 1_000;
const RATING_TTL = 90 * 86_400;
const LAST_READ_TTL = 3 * 86_400;
/** The reads go Monday to Friday: from Friday evening's last one to Monday morning's is about 63 hours, so two days would forget over every weekend. */
const STOPS_TTL = 3 * 86_400;
/** A day longer than the week a short read looks back over, so nothing is repeated within it. */
const SHORT_READ_TTL = 8 * 86_400;
const PREFIX = 'lyra:circle:';
const copyingToDb = () => process.env.CIRCLE_STORE === 'copy' || process.env.CIRCLE_STORE === 'postgres';

function parseJson<T>(raw: unknown): T | null {
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function asStrings(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((value): value is string => typeof value === 'string') : [];
}

/** A member's record as stored, cleaned of anything a hand edit or an old shape could have left. */
function seen(raw: unknown): Seen[] {
  return Array.isArray(raw) ? raw.filter((entry): entry is Seen => typeof entry?.symbol === 'string' && typeof entry?.at === 'string').slice(-40) : [];
}

function normaliseMember(raw: CircleMember | null): CircleMember | null {
  if (!raw || typeof raw.chatId !== 'string') return null;
  return {
    chatId: raw.chatId,
    name: typeof raw.name === 'string' ? raw.name.slice(0, 64) : '',
    role: raw.role === 'owner' ? 'owner' : 'member',
    joinedAt: typeof raw.joinedAt === 'string' ? raw.joinedAt : new Date(0).toISOString(),
    topics: asStrings(raw.topics).filter(isCircleTopic),
    capTiers: SIZE_TICKS.map((tier) => tier.id).filter((id) => asStrings(raw.capTiers).includes(id)),
    holdings: asStrings(raw.holdings).slice(0, MAX_HOLDINGS),
    muted: asStrings(raw.muted).slice(0, MAX_HOLDINGS),
    reads: { morning: raw.reads?.morning !== false, evening: raw.reads?.evening !== false },
    paused: raw.paused === true,
    pausedBy: raw.pausedBy === 'blocked' ? 'blocked' : null,
    removing: raw.removing === true,
    checkIn: normaliseCheckIn(raw.checkIn),
    cuesSent: Array.isArray(raw.cuesSent) ? raw.cuesSent.filter((cue) => typeof cue?.symbol === 'string' && typeof cue.url === 'string' && typeof cue.date === 'string').slice(-45) : [],
    fewerCues: raw.fewerCues === true,
    asked: seen(raw.asked),
    noticed: seen(raw.noticed),
    learning: raw.learning !== false,
    questionAt: typeof raw.questionAt === 'string' ? raw.questionAt : null,
    setup: raw.setup && typeof raw.setup.at === 'string' ? { awaitingNames: raw.setup.awaitingNames === true, at: raw.setup.at } : null,
  };
}

/** Epoch seconds a read's ratings expire: 90 days after the read's own Sydney date (m20261118 -> 2027-02-16). */
function ratingsExpireAt(readId: string, nowMs: number): number {
  const match = /^[me](\d{4})(\d{2})(\d{2})$/.exec(readId);
  const readDay = match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : nowMs;
  return Math.floor(readDay / 1000) + RATING_TTL + 86_400;
}

export class CircleStore {
  constructor(
    private readonly redis: RedisCommand = upstashRedis,
    private readonly db: CircleDb | null = circleDb(),
  ) {}

  // --- members ---------------------------------------------------------------------------------

  async getMember(chatId: string): Promise<CircleMember | null> {
    return (await this.records([chatId]))[0] ?? null;
  }

  /**
   * Redis says whether someone is in: with no record there they have left, whatever the database
   * holds. With CIRCLE_STORE=postgres the fields the database row holds come from it, unless that copy
   * is missing, behind or unreadable; the rest (noticing, check-in, cues, sign-up step) stay Redis's.
   * With either copy mode on, a record that never said whether noticing is on is read as off.
   */
  private async records(chatIds: readonly string[]): Promise<CircleMember[]> {
    const raw = await Promise.all(chatIds.map(async (id) => parseJson<CircleMember & { dbBehind?: boolean }>(await this.redis(['GET', `${PREFIX}member:${id}`]))));
    const present = raw.filter((record) => record !== null);
    const rows = this.db && process.env.CIRCLE_STORE === 'postgres' && present.length ? await this.db.read(present.map((record) => record.chatId)) : null;
    return present
      .map((record) => {
        const stored = { ...record, ...(record.dbBehind ? null : rows?.get(record.chatId)) };
        return normaliseMember(copyingToDb() ? { ...stored, learning: stored.learning === true } : stored);
      })
      .filter((member): member is CircleMember => member !== null);
  }

  /**
   * Separate REST calls, so the order is the safety: a right is taken away FIRST and given LAST. A
   * write cut off part-way then leaves someone with less than they should have, never with an
   * owner's view they should not (ownerIds also checks each record's own role).
   */
  async saveMember(member: CircleMember): Promise<void> {
    if (member.role !== 'owner') await this.redis(['SREM', `${PREFIX}owners`, member.chatId]);
    await this.redis(['SET', `${PREFIX}member:${member.chatId}`, JSON.stringify(normaliseMember(member))]);
    await this.redis(['SADD', `${PREFIX}members`, member.chatId]);
    if (member.role === 'owner') await this.redis(['SADD', `${PREFIX}owners`, member.chatId]);
    const copy = normaliseMember(member);
    const copying = copyingToDb();
    if (copying && this.db && copy && !(await this.db.save(copy))) {
      await this.redis(['SET', `${PREFIX}member:${member.chatId}`, JSON.stringify({ ...copy, dbBehind: true })]);
    }
  }

  async memberCount(): Promise<number> {
    const count = await this.redis(['SCARD', `${PREFIX}members`]);
    return typeof count === 'number' ? count : Number(count) || 0;
  }

  async memberIds(): Promise<string[]> {
    return asStrings(await this.redis(['SMEMBERS', `${PREFIX}members`])).sort();
  }

  /** The owners: in the owners set AND an owner on their own record - the two are written separately. */
  async ownerIds(): Promise<string[]> {
    const ids = asStrings(await this.redis(['SMEMBERS', `${PREFIX}owners`])).sort();
    const owners = new Set((await this.records(ids)).filter((member) => member.role === 'owner').map((member) => member.chatId));
    return ids.filter((id) => owners.has(id));
  }

  async members(): Promise<CircleMember[]> {
    return this.records(await this.memberIds());
  }

  /**
   * Leaving forgets them entirely: the record, the conversation, their thumbs on every read still
   * kept, and the set entries. Feedback notes they sent stay with the owners (the privacy text says so).
   *
   * False means the database copy is on and its delete failed: the record is then kept here, so
   * asking again finds them and finishes. With CIRCLE_STORE unset nothing is copied, so a failed
   * delete there is not reported.
   */
  async removeMember(chatId: string): Promise<boolean> {
    // Out of the sets first: if a later call fails, they get no read and no note, and their record is
    // still there for a second /leave to finish the job.
    await this.redis(['SREM', `${PREFIX}owners`, chatId]);
    await this.redis(['SREM', `${PREFIX}members`, chatId]);
    await this.redis(['SREM', `${PREFIX}short-told`, chatId]);
    await this.redis(['SREM', `${PREFIX}stops`, chatId]);
    await this.bumpEpoch(chatId);
    const rated = asStrings(await this.redis(['SMEMBERS', `${PREFIX}rated:${chatId}`]));
    for (const readId of rated) await this.redis(['HDEL', `${PREFIX}ratings:${readId}`, chatId]);
    const copying = copyingToDb();
    const failed = copying && this.db !== null && !(await this.db.remove(chatId));
    const key = `${PREFIX}member:${chatId}`;
    const kept = failed ? parseJson<CircleMember>(await this.redis(['GET', key])) : null;
    // Marked, and read from here rather than the row, which still says what it said before.
    if (kept) await this.redis(['SET', key, JSON.stringify({ ...kept, role: 'member', paused: true, pausedBy: null, removing: true, dbBehind: true })]);
    const record = failed ? [] : [key];
    await this.redis(['DEL', ...record, `${PREFIX}turns:${chatId}`, `${PREFIX}rated:${chatId}`, `${PREFIX}requests:${chatId}`, `${PREFIX}short:${chatId}`]);
    if (!copying) await this.db?.remove(chatId);
    return !failed;
  }

  /** Bumped whenever the conversation is wiped; an answer compares it before saving its turns. */
  async epoch(chatId: string): Promise<number> {
    const raw = await this.redis(['GET', `${PREFIX}epoch:${chatId}`]);
    const value = Number(raw);
    return Number.isFinite(value) ? value : 0;
  }

  private async bumpEpoch(chatId: string): Promise<void> {
    await this.redis(['INCR', `${PREFIX}epoch:${chatId}`]);
    await this.redis(['EXPIRE', `${PREFIX}epoch:${chatId}`, TURNS_TTL]);
  }

  // --- conversation ---------------------------------------------------------------------------

  /**
   * The conversation so far, oldest first - only turns said in the last 7 days. The key's own
   * expiry restarts with every message, so without this a busy chat would replay a turn for weeks
   * while the privacy text says 7 days.
   */
  async turns(chatId: string, nowMs: number = Date.now()): Promise<Turn[]> {
    const raw = asStrings(await this.redis(['LRANGE', `${PREFIX}turns:${chatId}`, 0, TURNS_KEPT - 1]));
    const oldest = nowMs - TURNS_TTL * 1000;
    return raw
      .map((entry) => parseJson<Turn>(entry))
      .filter((turn): turn is Turn => Boolean(turn && (turn.role === 'user' || turn.role === 'lyra') && typeof turn.text === 'string'))
      .filter((turn) => {
        const at = Date.parse(turn.at);
        return Number.isFinite(at) && at >= oldest;
      })
      .reverse();
  }

  async appendTurns(chatId: string, turns: Turn[]): Promise<void> {
    const key = `${PREFIX}turns:${chatId}`;
    for (const turn of turns) await this.redis(['LPUSH', key, JSON.stringify({ ...turn, text: turn.text.slice(0, TURN_CHARS) })]);
    await this.redis(['LTRIM', key, 0, TURNS_KEPT - 1]);
    await this.redis(['EXPIRE', key, TURNS_TTL]);
  }

  async forgetTurns(chatId: string): Promise<void> {
    await this.redis(['DEL', `${PREFIX}turns:${chatId}`]);
    await this.bumpEpoch(chatId);
  }

  // --- what people ask Lyra to cover ----------------------------------------------------------

  async addRequests(chatId: string, requests: readonly StoredRequest[]): Promise<void> {
    const key = `${PREFIX}requests:${chatId}`;
    for (const request of requests) await this.redis(['LPUSH', key, JSON.stringify(request)]);
    await this.redis(['LTRIM', key, 0, REQUESTS_KEPT - 1]);
  }

  async requestsFrom(chatId: string): Promise<StoredRequest[]> {
    const raw = asStrings(await this.redis(['LRANGE', `${PREFIX}requests:${chatId}`, 0, REQUESTS_KEPT - 1]));
    return raw.map((entry) => parseJson<StoredRequest>(entry)).filter((request): request is StoredRequest => Boolean(request && Array.isArray(request.symbols)));
  }

  // --- feedback and ratings -------------------------------------------------------------------

  async addFeedback(note: FeedbackNote): Promise<void> {
    const key = `${PREFIX}feedback`;
    await this.redis(['LPUSH', key, JSON.stringify({ ...note, text: note.text.slice(0, FEEDBACK_CHARS) })]);
    await this.redis(['LTRIM', key, 0, FEEDBACK_KEPT - 1]);
  }

  /** How many notes are kept in all, for "N older notes not shown". */
  async feedbackCount(): Promise<number> {
    const count = await this.redis(['LLEN', `${PREFIX}feedback`]);
    return typeof count === 'number' ? count : Number(count) || 0;
  }

  async recentFeedback(limit = 10): Promise<FeedbackNote[]> {
    const raw = asStrings(await this.redis(['LRANGE', `${PREFIX}feedback`, 0, Math.max(0, limit - 1)]));
    return raw.map((entry) => parseJson<FeedbackNote>(entry)).filter((note): note is FeedbackNote => Boolean(note && typeof note.text === 'string'));
  }

  /**
   * One reader's thumbs on one read - a second tap replaces the first. The read's ratings expire on a
   * fixed date (its own date plus 90 days), so a late tap from someone else never keeps one reader's
   * thumbs past that; their own list of rated reads is refreshed by each tap and so always outlives
   * the ratings it points at, which is what lets /leave find and delete every one.
   */
  async rate(readId: string, chatId: string, rating: 'u' | 'd', nowMs: number = Date.now()): Promise<void> {
    await this.redis(['HSET', `${PREFIX}ratings:${readId}`, chatId, rating]);
    await this.redis(['EXPIREAT', `${PREFIX}ratings:${readId}`, ratingsExpireAt(readId, nowMs)]);
    await this.redis(['SADD', `${PREFIX}rated:${chatId}`, readId]);
    await this.redis(['EXPIRE', `${PREFIX}rated:${chatId}`, RATING_TTL + 2 * 86_400]);
  }

  /** One reader's own thumbs on the reads still kept. Asks for their field only, never the whole read's. */
  async ratingsBy(chatId: string): Promise<Array<{ readId: string; rating: 'up' | 'down' }>> {
    const reads = asStrings(await this.redis(['SMEMBERS', `${PREFIX}rated:${chatId}`])).sort();
    const thumbs = await Promise.all(reads.map((readId) => this.redis(['HGET', `${PREFIX}ratings:${readId}`, chatId])));
    return reads.flatMap((readId, i) => (thumbs[i] === 'u' || thumbs[i] === 'd' ? [{ readId, rating: thumbs[i] === 'u' ? ('up' as const) : ('down' as const) }] : []));
  }

  /** How each of these reads was rated, for the owners: counts only, never who. */
  async ratingCounts(readIds: readonly string[]): Promise<Array<{ readId: string; up: number; down: number }>> {
    return Promise.all(
      readIds.map(async (readId) => {
        const raw = await this.redis(['HGETALL', `${PREFIX}ratings:${readId}`]);
        // Upstash answers HGETALL as a flat [field, value, field, value] list.
        const values = Array.isArray(raw) ? raw.filter((_, index) => index % 2 === 1).map(String) : [];
        return { readId, up: values.filter((value) => value === 'u').length, down: values.filter((value) => value === 'd').length };
      }),
    );
  }

  // --- the last read sent, so /read can show it again ----------------------------------------------

  async saveLastRead<T>(read: T): Promise<void> {
    await this.redis(['SET', `${PREFIX}last-read`, JSON.stringify(read), 'EX', LAST_READ_TTL]);
  }

  async lastRead<T>(): Promise<T | null> {
    return parseJson<T>(await this.redis(['GET', `${PREFIX}last-read`]));
  }

  // --- the short read each chat last had (src/lib/circle/short-reads.ts) --------------------------

  /** What the short reads last showed one chat, or null: none yet, or none in the last eight days. */
  async shortRead(chatId: string): Promise<ShortReadRecord | null> {
    const record = parseJson<ShortReadRecord>(await this.redis(['GET', `${PREFIX}short:${chatId}`]));
    return record && typeof record.html === 'string' && Array.isArray(record.shown) ? record : null;
  }

  /** Kept with the member's own record and deleted with it (removeMember): the message holds their names. */
  async saveShortRead(chatId: string, record: ShortReadRecord): Promise<void> {
    await this.redis(['SET', `${PREFIX}short:${chatId}`, JSON.stringify(record), 'EX', SHORT_READ_TTL]);
  }

  /** The chats that have had a short read. It outlives the kept message, so the line about the new look is said to a chat once. */
  async shortTold(): Promise<Set<string>> {
    return new Set(asStrings(await this.redis(['SMEMBERS', `${PREFIX}short-told`])));
  }

  async markShortTold(chatId: string): Promise<void> {
    await this.redis(['SADD', `${PREFIX}short-told`, chatId]);
  }

  // --- the last known answer about a linked account's stop (account-hold.ts) ---------------------

  /**
   * Remember, after a lookup that worked, whether this chat's linked account had stopped. Only the
   * chats that had stopped are kept, by the chat reference the friends list already holds. The record
   * lives three days past the last good lookup, so Friday's answer still stands on Monday morning.
   */
  async rememberStop(chatId: string, stopped: boolean): Promise<void> {
    await this.redis([stopped ? 'SADD' : 'SREM', `${PREFIX}stops`, chatId]);
    await this.redis(['EXPIRE', `${PREFIX}stops`, STOPS_TTL]);
    await this.redis(['SET', `${PREFIX}stops-known`, '1', 'EX', STOPS_TTL]);
  }

  /** Whether this chat had stopped at the last good lookup; null when there is no such lookup in three days. */
  async lastKnownStop(chatId: string): Promise<boolean | null> {
    if ((await this.redis(['GET', `${PREFIX}stops-known`])) === null) return null;
    return asStrings(await this.redis(['SMEMBERS', `${PREFIX}stops`])).includes(chatId);
  }

  // --- once markers -----------------------------------------------------------------------------

  /** True the first time `key` is claimed within `ttlSeconds`; false after that. */
  async claimOnce(key: string, ttlSeconds: number): Promise<boolean> {
    const result = await this.redis(['SET', `${PREFIX}once:${key}`, '1', 'NX', 'EX', ttlSeconds]);
    return result === 'OK';
  }

  /** Add to a running total that lasts two days, and answer the new total. */
  async spend(key: string, amount: number): Promise<number> {
    const total = Number(await this.redis(['INCRBY', `${PREFIX}spend:${key}`, amount]));
    await this.redis(['EXPIRE', `${PREFIX}spend:${key}`, 2 * 86_400]);
    return total;
  }

  async releaseOnce(key: string): Promise<void> {
    await this.redis(['DEL', `${PREFIX}once:${key}`]);
  }

  /** Hold `key` for `ttlSeconds` from now, whether or not it was claimed before (a claim made good). */
  async holdOnce(key: string, ttlSeconds: number): Promise<void> {
    await this.redis(['SET', `${PREFIX}once:${key}`, '1', 'EX', ttlSeconds]);
  }

  /** Whether `key` has been claimed and is still held. */
  async isClaimed(key: string): Promise<boolean> {
    return (await this.redis(['GET', `${PREFIX}once:${key}`])) !== null;
  }
}

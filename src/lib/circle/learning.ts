/**
 * What code notices from a member's own questions. It can only add a name to the order of their
 * reads, never remove anything, and it expires. No model reads these or edits them.
 */
export interface Seen {
  symbol: string;
  at: string;
}

export interface Learned {
  /** Tickers they asked about in the last two weeks. */
  asked?: Seen[];
  /** Names asked about often enough to show in their reads. */
  noticed?: Seen[];
  /** Absent or true = on. */
  learning?: boolean;
  /** When Lyra last asked them to add one: at most one question a week. */
  questionAt?: string | null;
}

/** Off until the owner switches it on: nothing is recorded, sent or added to a read before then. */
export const noticingOn = (): boolean => process.env.NOTICED_INTERESTS_ENABLED?.trim() === '1';

export const ASKS_TO_NOTICE = 3;
export const ASK_DAYS = 14;
export const NOTICE_DAYS = 30;
const QUESTION_GAP_DAYS = 7;
const DAY_MS = 86_400_000;
const ASKED_KEPT = 40;
const NOTICED_KEPT = 5;

const within = (entries: readonly Seen[] | undefined, days: number, nowMs: number): Seen[] =>
  (entries ?? []).filter((entry) => nowMs - Date.parse(entry.at) < days * DAY_MS);

/** The noticed names still current, for a read: not ones already held, never ones they muted. */
export function noticedNames(member: Learned & { holdings: readonly string[]; muted?: readonly string[] }, nowMs: number): string[] {
  if (!noticingOn() || member.learning === false) return [];
  return within(member.noticed, NOTICE_DAYS, nowMs)
    .map((entry) => entry.symbol)
    .filter((symbol) => !member.holdings.includes(symbol) && !member.muted?.includes(symbol));
}

/** Count one question's tickers. `offer` is the name to ask "add it?" about, or null. */
export function learnFrom(
  member: Learned & { holdings: readonly string[] },
  tickers: readonly string[],
  nowMs: number,
): { next: Learned; offer: string | null } {
  if (member.learning === false || !tickers.length) return { next: {}, offer: null };
  const at = new Date(nowMs).toISOString();
  const asked = [...within(member.asked, ASK_DAYS, nowMs), ...tickers.map((symbol) => ({ symbol, at }))].slice(-ASKED_KEPT);
  let noticed = within(member.noticed, NOTICE_DAYS, nowMs);
  let offer: string | null = null;
  const questionDue = !member.questionAt || nowMs - Date.parse(member.questionAt) >= QUESTION_GAP_DAYS * DAY_MS;
  for (const symbol of tickers) {
    if (member.holdings.includes(symbol) || asked.filter((entry) => entry.symbol === symbol).length < ASKS_TO_NOTICE) continue;
    const isNew = !noticed.some((entry) => entry.symbol === symbol);
    noticed = [...noticed.filter((entry) => entry.symbol !== symbol), { symbol, at }].slice(-NOTICED_KEPT);
    if (isNew && questionDue && !offer) offer = symbol;
  }
  return { next: { asked, noticed, ...(offer ? { questionAt: at } : {}) }, offer };
}

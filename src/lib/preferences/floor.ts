/**
 * What Lyra must know before each level of message: 1 context on a subject or size you picked,
 * 2 "take a look" cues on names you hold or watch, 3 a direct call. Below the floor Lyra asks one
 * question and never guesses. An answer counts only if the person tapped it (a pre-filled form value
 * is not an answer) and only for six months. Level 3 is for the founder's own account until a lawyer
 * has said how it can be offered; for anyone else there is no question either.
 */
import type { PreferenceProfile } from './profile';

export type Level = 1 | 2 | 3;

export const ANSWERS = {
  cues: { question: 'Do you want a short "take a look" note when something happens to a name you hold or watch?', options: ['yes', 'no'] },
  calls: { question: 'Do you want direct calls on your own holdings?', options: ['yes', 'no'] },
  risk: { question: 'How much risk are you comfortable with?', options: ['cautious', 'balanced', 'aggressive'] },
  horizon: { question: 'How long do you usually mean to hold?', options: ['days', 'weeks', 'months', 'years'] },
  goal: { question: 'What are you mainly here to do?', options: ['grow', 'income', 'protect', 'learn'] },
  size: { question: 'What is the most you would put into one name, as a share of your money?', options: ['under 5%', '5 to 10%', '10 to 25%', 'over 25%'] },
} as const;

export type AnswerKey = keyof typeof ANSWERS;

export interface Answer {
  value: string;
  /** When they tapped it. */
  at: string;
}

export type Answers = Partial<Record<AnswerKey, Answer>>;

export const ANSWER_FRESH_DAYS = 183;
/** At most one floor question a week. */
export const QUESTION_GAP_DAYS = 7;

const DAY_MS = 86_400_000;
const KEYS = Object.keys(ANSWERS) as AnswerKey[];
const allowed = (key: AnswerKey, value: unknown): value is string => (ANSWERS[key].options as readonly unknown[]).includes(value);

/** Stored or posted answers, cleaned: unknown keys, values and undated answers are dropped. */
export function normaliseAnswers(raw: unknown): Answers {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: Answers = {};
  for (const key of KEYS) {
    const entry = input[key] as { value?: unknown; at?: unknown } | undefined;
    if (entry && allowed(key, entry.value) && typeof entry.at === 'string' && Number.isFinite(Date.parse(entry.at))) out[key] = { value: entry.value, at: entry.at };
  }
  return out;
}

/** One tapped answer, dated now. A value that was not offered changes nothing. */
export function recordAnswer(answers: Answers, key: AnswerKey, value: string, nowMs: number): Answers {
  return allowed(key, value) ? { ...answers, [key]: { value, at: new Date(nowMs).toISOString() } } : answers;
}

function fresh(answers: Answers, key: AnswerKey, nowMs: number): string | null {
  const answer = answers[key];
  return answer && nowMs - Date.parse(answer.at) < ANSWER_FRESH_DAYS * DAY_MS ? answer.value : null;
}

export interface Floor {
  met: boolean;
  /** The one question to put to them, or null when there is nothing to ask. */
  ask: { key: AnswerKey | 'picks' | 'names'; question: string; options: readonly string[] } | null;
}

export interface Reader {
  profile: Pick<PreferenceProfile, 'capTiers' | 'subjects' | 'holdings' | 'answers'>;
  /** Names on their watchlist, where there is one. */
  watched?: readonly string[];
  /** True only for the founder's own account. */
  founder?: boolean;
}

const MET: Floor = { met: true, ask: null };
const CLOSED: Floor = { met: false, ask: null };
const askFor = (key: AnswerKey): Floor => ({ met: false, ask: { key, question: ANSWERS[key].question, options: ANSWERS[key].options } });

export function floorFor(level: Level, reader: Reader, nowMs: number): Floor {
  const { profile } = reader;
  if (level === 3 && !reader.founder) return CLOSED;
  const hasNames = profile.holdings.length > 0 || (reader.watched?.length ?? 0) > 0;
  // Level 1 is met by anything picked; names alone are also a pick.
  if (!profile.capTiers.length && !profile.subjects.length && !hasNames) {
    return { met: false, ask: { key: 'picks', question: 'What should Lyra follow for you: a subject or a company size?', options: [] } };
  }
  if (level === 1) return MET;
  if (!hasNames) return { met: false, ask: { key: 'names', question: 'Which names do you hold or watch?', options: [] } };
  const consents: AnswerKey[] = level === 2 ? ['cues'] : ['cues', 'calls'];
  for (const key of consents) {
    const value = fresh(profile.answers, key, nowMs);
    if (value === null) return askFor(key);
    if (value !== 'yes') return CLOSED;
  }
  if (level === 2) return MET;
  const missing = (['risk', 'horizon', 'goal', 'size'] as const).find((key) => fresh(profile.answers, key, nowMs) === null);
  return missing ? askFor(missing) : MET;
}

export function questionDue(lastAskedAt: string | null, nowMs: number): boolean {
  return !lastAskedAt || nowMs - Date.parse(lastAskedAt) >= QUESTION_GAP_DAYS * DAY_MS;
}

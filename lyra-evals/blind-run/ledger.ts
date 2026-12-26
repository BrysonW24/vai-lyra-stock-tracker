/**
 * The record of a blind Ask run (lyra-evals/ask-blind-run.mjs): one line for each answer given, written as it happens, so
 * a run that stops for any reason carries on at the next question. Calls have a record of their own, one for the whole
 * machine, so a new folder of answers never starts the day's count again. Knows nothing of Ask.
 *
 * Read by the launcher too, which Node runs as it is: no `@/` imports here, and types only where Node can drop them.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';

export const RUNS = 3;
/** The most one morning may use: the free allowance is shared with readers. A run may be started with less, never more. */
export const LIMITS = { questions: 50, calls: 60 };
/** One question is one call, or two when the provider refuses the first form of it. */
const CALLS_A_QUESTION = 2;

export interface BlindQuestion {
  id: string;
  question: string;
  prior?: string;
  book: string;
  evidence: string;
  multi: boolean;
}

export type LedgerLine =
  /** What was asked of what: the same on every line of one review, or the runs cannot be compared. */
  | { kind: 'setup'; at: string; candidate: string; release: string; caseHash: string }
  | { kind: 'call'; at: string }
  /** `text` is empty when the model gave no answer in time (ASK-REVIEW.md). `reply` is all the app sent back. */
  | { kind: 'answer'; at: string; run: number; id: string; text: string; reply: unknown }
  /** The question was not answered and will be asked again. */
  | { kind: 'stopped'; at: string; run: number; id: string; why: string };

export type AnswerLine = Extract<LedgerLine, { kind: 'answer' }>;

/** The limits a run is started with. Throws when they are not whole numbers inside LIMITS. */
export function limitsFrom(given: { questions: string; calls: string }): { questions: number; calls: number } {
  const limits = { questions: Number(given.questions), calls: Number(given.calls) };
  for (const name of ['questions', 'calls'] as const) {
    if (!Number.isInteger(limits[name]) || limits[name] < 1 || limits[name] > LIMITS[name]) throw new Error(`--${name} is a whole number from 1 to ${LIMITS[name]}.`);
  }
  return limits;
}

/** Reads the questions or the world. The parser's own message quotes the line it failed on, so it is never passed on. */
export function readPrivate(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw new Error(`${basename(path)} is missing or is not valid JSON.`);
  }
}

/** Every whole line. One cut short, by a machine that stopped while writing, is left out, and its question is asked again. */
export function readLedger(path: string): LedgerLine[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8').split('\n').flatMap((row) => {
    try {
      return [JSON.parse(row) as LedgerLine];
    } catch {
      return [];
    }
  });
}

export function addLine(path: string, line: LedgerLine): void {
  // A line cut short has no line end: start a new one, or this line is lost with it.
  const cut = existsSync(path) && !/(^|\n)$/.test(readFileSync(path, 'utf8'));
  appendFileSync(path, `${cut ? '\n' : ''}${JSON.stringify(line)}\n`, { mode: 0o600, flush: true });
}

/** The free allowance comes back at 00:00 UTC, 11am in Sydney in summer, so a morning's run sits inside one UTC day. */
const day = (at: string) => at.slice(0, 10);

export function usedOn(lines: readonly LedgerLine[], now: Date): { questions: number; calls: number } {
  const today = lines.filter((line) => day(line.at) === day(now.toISOString()));
  return { questions: today.filter((line) => line.kind === 'answer').length, calls: today.filter((line) => line.kind === 'call').length };
}

/** 9:30 to 10:50am in Sydney: late enough that readers keep the day, early enough to end before the allowance is back. */
export function inTheMorningWindow(now: Date): boolean {
  const [hour = 0, minute = 0] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Australia/Sydney', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now).split(':').map(Number);
  const at = hour * 60 + minute;
  return at >= 9 * 60 + 30 && at < 10 * 60 + 50;
}

/** Why no more may be asked just now, or null. */
export function whyStop(lines: readonly LedgerLine[], now: Date, limits: { questions: number; calls: number }): string | null {
  const used = usedOn(lines, now);
  if (!inTheMorningWindow(now)) return 'It is not between 9:30 and 10:50am in Sydney.';
  if (used.questions >= limits.questions) return `Today's ${limits.questions} questions are done.`;
  if (used.calls + CALLS_A_QUESTION > limits.calls) return `Today's limit of ${limits.calls} calls is reached.`;
  return null;
}

/** The first question with no answer, run by run, in the order of the file. Null when all three runs are whole. */
export function nextQuestion(lines: readonly LedgerLine[], ids: readonly string[]): { run: number; id: string } | null {
  const done = new Set(lines.flatMap((line) => (line.kind === 'answer' ? [`${line.run} ${line.id}`] : [])));
  for (let run = 1; run <= RUNS; run++) for (const id of ids) if (!done.has(`${run} ${id}`)) return { run, id };
  return null;
}

export type Asked = { outcome: 'answer' | 'none'; text: string; reply: unknown } | { outcome: 'stop'; why: string };

/** Asks until something says stop, and returns what it was. Nothing it says holds a question or an answer. */
export async function carryOn(given: {
  ledger: string;
  /** The machine's record of calls. */
  calls: string;
  questions: readonly BlindQuestion[];
  limits: { questions: number; calls: number };
  now: () => Date;
  ask: (question: BlindQuestion, run: number) => Promise<Asked>;
  say: (line: string) => void;
}): Promise<string> {
  const byId = new Map(given.questions.map((question) => [question.id, question]));
  for (;;) {
    const lines = readLedger(given.ledger);
    const next = nextQuestion(lines, [...byId.keys()]);
    if (!next) return 'All three runs are whole.';
    const why = whyStop([...lines, ...readLedger(given.calls)], given.now(), given.limits);
    if (why) return why;
    const got = await given.ask(byId.get(next.id)!, next.run);
    const at = given.now().toISOString();
    if (got.outcome === 'stop') {
      addLine(given.ledger, { kind: 'stopped', at, ...next, why: got.why });
      return `Stopped at ${next.id} of run ${next.run}, which will be asked again: ${got.why}`;
    }
    addLine(given.ledger, { kind: 'answer', at, ...next, text: got.outcome === 'none' ? '' : got.text, reply: got.reply });
    given.say(`run ${next.run}, ${next.id}: ${got.outcome === 'none' ? 'no answer in time' : 'saved'}`);
  }
}

/** Only the two keys of the free provider are ever taken from a file of settings. */
export function freeKeys(settings: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const row of settings.split('\n')) {
    const match = /^\s*(?:export\s+)?(CLOUDFLARE_ACCOUNT_ID|CLOUDFLARE_AI_TOKEN)\s*=\s*(.*?)\s*$/.exec(row);
    if (match?.[2]) found[match[1]!] = match[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return found;
}

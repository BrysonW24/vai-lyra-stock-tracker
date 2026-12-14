/**
 * The daily allowance for circle notes written one person at a time.
 *
 * Groq's free plan gives 200,000 tokens a day per model, shared with everyone who asks Lyra anything,
 * and resets at 00:00 UTC. Personal notes may take at most PERSONAL_NOTE_TOKENS_PER_DAY of the pool,
 * counted on the same UTC day from a deliberately high estimate of each call. Past it, or when the
 * count cannot be kept, a reader gets the shared note. LYRA_PERSONAL_NOTE_TOKENS_PER_DAY changes the
 * figure; 0 switches personal notes off.
 */
import { REASONING_HEADROOM_TOKENS } from '@/lib/ai/free-pool';
import type { NoteWriter } from './reads';
import type { CircleStore } from './store';

export const PERSONAL_NOTE_TOKENS_PER_DAY = 100_000;
/** The note's own reply budget (poolNoteWriter asks for this many). */
const REPLY_TOKENS = 260;

export function personalNoteBudget(): number {
  const raw = process.env.LYRA_PERSONAL_NOTE_TOKENS_PER_DAY?.trim();
  const set = raw ? Number(raw) : Number.NaN;
  return Number.isFinite(set) && set >= 0 ? Math.floor(set) : PERSONAL_NOTE_TOKENS_PER_DAY;
}

/** High on purpose: about 3.5 characters a token, plus all the reply and thinking room the call may use. */
export function estimateNoteTokens(system: string, prompt: string): number {
  return Math.ceil((system.length + prompt.length) / 3.5) + REPLY_TOKENS + REASONING_HEADROOM_TOKENS;
}

/** A writer that asks only while the day's allowance lasts. `write` answers null once it does not. */
export function budgetedWriter(writer: NoteWriter, store: Pick<CircleStore, 'spend'>, nowMs: number): NoteWriter {
  return {
    ready: () => personalNoteBudget() > 0 && writer.ready(),
    write: async (system, prompt) => {
      const day = new Date(nowMs).toISOString().slice(0, 10);
      const spent = await store.spend(`personal-note:${day}`, estimateNoteTokens(system, prompt)).catch(() => Number.POSITIVE_INFINITY);
      return spent <= personalNoteBudget() ? writer.write(system, prompt) : null;
    },
  };
}

import { adviceFindings } from '@/lib/ai/guardrails/engine';
import { guardProse } from '@/lib/ai/guardrails/prose';
import type { Fact } from './types';

/**
 * The guard for the free-model "join" step (PR 2). A model may only make facts read smoothly: it
 * returns sentences, each naming the fact ids it used. A sentence is kept only if every rule holds;
 * otherwise the caller uses the facts' own template text for it.
 */
export interface JoinedSentence {
  text: string;
  factIds: string[];
}

export type Rejection = 'no_fact' | 'unknown_fact' | 'new_number' | 'new_name' | 'cause_without_source' | 'advice' | 'empty';

export interface GuardResult {
  accepted: JoinedSentence[];
  rejected: Array<{ sentence: JoinedSentence; reason: Rejection }>;
}

const CAUSE_WORDS = /\b(because|due to|driven by|as a result|thanks to|owing to|on the back of|after|following|amid|triggered by|caused by|sparked by)\b/i;
/** An upper-case word that looks like a ticker or acronym: it must come from the facts. */
const TICKER_TOKEN = /\b[A-Z]{2,5}\b/g;
const SAFE_WORDS = new Set(['AM', 'PM', 'US', 'UK', 'AI']);

export function guardJoinedSentences(sentences: JoinedSentence[], facts: Fact[]): GuardResult {
  const byId = new Map(facts.map((f) => [f.id, f]));
  const accepted: JoinedSentence[] = [];
  const rejected: GuardResult['rejected'] = [];
  const reject = (sentence: JoinedSentence, reason: Rejection) => rejected.push({ sentence, reason });

  for (const sentence of sentences) {
    const text = sentence.text.trim();
    if (!text) { reject(sentence, 'empty'); continue; }
    if (sentence.factIds.length === 0) { reject(sentence, 'no_fact'); continue; }
    const used = sentence.factIds.map((id) => byId.get(id));
    if (used.some((f) => !f)) { reject(sentence, 'unknown_fact'); continue; }
    const usedFacts = used as Fact[];
    const grounding = usedFacts.map((f) => f.text);

    // Advice, forecasts and any figure not in the facts are blocked by the same guard the read uses.
    const guarded = guardProse(text, grounding);
    if (adviceFindings(text).length > 0) { reject(sentence, 'advice'); continue; }
    if (!guarded.ok) { reject(sentence, 'new_number'); continue; }
    if (guarded.strippedFigures.length > 0 || guarded.text !== text) { reject(sentence, 'new_number'); continue; }

    const groundText = grounding.join(' ') + ' ' + usedFacts.flatMap((f) => f.symbols).join(' ');
    const lowerGround = groundText.toLowerCase();
    const newName = (text.match(TICKER_TOKEN) ?? []).some((tok) => !SAFE_WORDS.has(tok) && !lowerGround.includes(tok.toLowerCase()));
    if (newName) { reject(sentence, 'new_name'); continue; }

    if (CAUSE_WORDS.test(text) && !usedFacts.some((f) => (f.kind === 'headline' || f.kind === 'macro_release') && f.quote && text.includes(f.quote))) {
      reject(sentence, 'cause_without_source');
      continue;
    }
    accepted.push(sentence);
  }
  return { accepted, rejected };
}

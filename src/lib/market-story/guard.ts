import { adviceFindings } from '@/lib/ai/guardrails/engine';
import { moveWording } from '@/lib/ai/guardrails/move-wording';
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
/** The only words of three letters or fewer a join may add: small function words that carry no fact. */
const SHORT_FUNCTION_WORDS = new Set(['a', 'an', 'as', 'at', 'be', 'by', 'if', 'in', 'is', 'it', 'of', 'or', 'so', 'to', 'we', 'and', 'but', 'for', 'are', 'its', 'not', 'the', 'was', 'has', 'had', 'his', 'her', 'you', 'our', 'who', 'did', 'on']);
const SAFE_WORDS = new Set(['AM', 'PM', 'US', 'UK', 'AI']);
/** Plain words that carry no fact: the join may use them to connect facts. */
const CONNECTIVES = new Set([
  'that', 'this', 'with', 'were', 'was', 'have', 'has', 'had', 'been', 'from', 'also', 'while', 'then', 'which', 'said', 'reported',
  'than', 'they', 'their', 'there', 'where', 'when', 'both', 'each', 'into', 'over', 'under', 'more', 'less', 'most', 'some', 'only',
  'still', 'next', 'today', 'meanwhile', 'separately', 'elsewhere', 'overall', 'and', 'but', 'the', 'for', 'are', 'its', 'on', 'day', 'held', 'watch', 'names',
]);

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
    if (guarded.strippedFigures.length > 0 || guarded.text !== moveWording(text)) { reject(sentence, 'new_number'); continue; }

    const groundText = grounding.join(' ') + ' ' + usedFacts.flatMap((f) => f.symbols).join(' ');
    // A cause may only be the outlet's own quoted words. Take every quote out of the sentence: if a
    // cause word is left, the cause is the model's own and the sentence is dropped.
    if (CAUSE_WORDS.test(text)) {
      const quotes = usedFacts.filter((f) => (f.kind === 'headline' || f.kind === 'macro_release') && f.quote).map((f) => f.quote as string);
      if (!quotes.some((q) => text.includes(q))) { reject(sentence, 'cause_without_source'); continue; }
      const outside = quotes.reduce((rest, q) => rest.split(q).join(' '), text);
      if (CAUSE_WORDS.test(outside)) { reject(sentence, 'cause_without_source'); continue; }
    }
    const groundWords = new Set((groundText.toLowerCase().match(/[a-z][a-z'-]*/g) ?? []));
    // The join may reorder and connect. Every word of four letters or more must come from the facts
    // or be a plain connective; a new name ("Tesla"), a new noun ("rate fears") or a new claim fails.
    const words = text.match(/[A-Za-z][A-Za-z'-]*/g) ?? [];
    const newName = words.some((w) => {
      const lower = w.toLowerCase();
      if (SAFE_WORDS.has(w) || CONNECTIVES.has(lower) || groundWords.has(lower)) return false;
      if (w.length >= 4) return true;
      // A short lower-case noun or verb (war, cut, ban) is a claim too: it must come from the facts.
      if (!/^[A-Z]+$/.test(w) && !SHORT_FUNCTION_WORDS.has(lower)) return true;
      return /^[A-Z]{2,5}$/.test(w); // a short upper-case token is a ticker or acronym: it must be in the facts
    });
    if (newName) { reject(sentence, 'new_name'); continue; }

    // Judged as the model wrote it, shown with its move put right. An outlet's own words are never touched.
    const quoting = usedFacts.some((f) => f.quote && text.includes(f.quote));
    accepted.push(quoting ? sentence : { ...sentence, text: moveWording(text) });
  }
  return { accepted, rejected };
}

/**
 * Which fun fact a person gets next - code picks from Lyra's own checked library, never a model.
 * Only a fact with a source and an https link is eligible, it must carry no advice, and nobody gets
 * one twice until they have had them all.
 */
import factsData from '@/lib/generated/finance-facts.json';
import { adviceFindings } from '@/lib/ai/guardrails/engine';
import type { PreferenceProfile } from './profile';

export interface Fact {
  id: string;
  body: string;
  source: string;
  url: string;
  /** Subjects and company sizes it is about, when it has been tagged. */
  subjects?: string[];
  capTiers?: string[];
}

const MAX_FACT_CHARS = 280;

export function eligibleFacts(raw: unknown = factsData): Fact[] {
  return (Array.isArray(raw) ? (raw as Partial<Fact>[]) : [])
    .filter(
      (fact): fact is Fact =>
        typeof fact.id === 'string' && typeof fact.body === 'string' && fact.body.length <= MAX_FACT_CHARS &&
        typeof fact.source === 'string' && typeof fact.url === 'string' && fact.url.startsWith('https://') &&
        adviceFindings(fact.body).length === 0,
    )
    .sort((a, b) => (a.id < b.id ? -1 : 1));
}

export interface PickedFact {
  fact: Fact;
  /** What to store as already seen after sending it. */
  seen: string[];
}

export function nextFact(seen: readonly string[], profile: Pick<PreferenceProfile, 'subjects' | 'capTiers'>, facts: Fact[] = eligibleFacts()): PickedFact | null {
  if (facts.length === 0) return null;
  const had = new Set(seen);
  const unseen = facts.filter((fact) => !had.has(fact.id));
  // All had: start the library again, with a fresh record.
  const pool = unseen.length > 0 ? unseen : facts;
  const matching = pool.find(
    (fact) => fact.subjects?.some((subject) => profile.subjects.includes(subject)) || fact.capTiers?.some((tier) => (profile.capTiers as string[]).includes(tier)),
  );
  const fact = matching ?? pool[0]!;
  return { fact, seen: unseen.length > 0 ? [...seen, fact.id] : [fact.id] };
}

export function factMessage(fact: Fact): string {
  return `Fun fact: ${fact.body}\nSource: ${fact.source} - ${fact.url}`;
}

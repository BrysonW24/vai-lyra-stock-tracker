import factsData from '@/lib/generated/finance-facts.json';

export type FactCategory = 'definition' | 'history' | 'mechanics' | 'concept' | 'au' | 'fun' | 'advice';

export interface FinanceFact {
  id: string;
  term: string;
  body: string;
  category: FactCategory;
  level?: 'beginner' | 'intermediate' | 'advanced' | 'expert';
  educationId?: string;
  /** Where the fact was checked (v0.138.0). Only sourced facts close the evening briefing (workers/stock_scanner/fun_facts.py). */
  source?: string;
  url?: string;
}

/**
 * Finance facts library - the "Good to know" rotating-fact backlog. Agent/human-editable
 * one line at a time in content/finance-facts.jsonl, compiled to importable JSON. Built to
 * grow from this starter set toward 1000+ without touching code - just append lines.
 */
export const FINANCE_FACTS = factsData as FinanceFact[];

/** A fact that says where it was checked. */
export type SourcedFact = FinanceFact & { source: string; url: string };

/**
 * The facts a screen may show a person: only those that carry the page they were checked against, as an https
 * link, and none filed as advice. The evening briefing keeps the same rule (workers/stock_scanner/fun_facts.py):
 * a fact with no source is never shown. In id order, so the server and the browser read the same list.
 */
export function sourcedFacts(facts: readonly FinanceFact[] = FINANCE_FACTS): SourcedFact[] {
  return facts
    .filter((fact): fact is SourcedFact => Boolean(fact.source?.trim()) && Boolean(fact.url?.startsWith('https://')) && fact.category !== 'advice')
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export const SOURCED_FACTS: readonly SourcedFact[] = sourcedFacts();

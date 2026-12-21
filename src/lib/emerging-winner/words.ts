/**
 * Plain words for the Emerging Winner model's output, as explore-emerging-winners.html writes a name
 * opened: its areas in everyday words ("Cash to last", not "Capital / survivability") and each area's
 * strength as Strong, Medium or Weak. Words only: every number is the engine's.
 */

/** Each area the model scores, in everyday words. An area not named here keeps the model's own label. */
const AREA_WORDS: Record<string, string> = {
  accumulation: 'Buying volume',
  adoption: 'Customers taking it up',
  business_quality: 'Business quality',
  capital: 'Cash to last',
  dilution: 'Risk of new shares',
  downside: 'Risk of failure',
  government: 'Government support',
  liquidity: 'Easy to trade',
  manipulation: 'Risk of hype',
  narrative: 'Attention on the story',
  sponsorship: 'Big backers',
  survivability: 'Staying power',
  technical: 'Price trend',
  theme: 'Theme strength',
};

/** An area of the model in everyday words, or its own label when there are none. */
export function areaWords(key: string, label?: string): string {
  return AREA_WORDS[key] ?? label ?? key.replace(/_/g, ' ');
}

/** How strong an area scored, as the render words its factors: Strong from 70, Medium from 40, Weak below. */
export function strengthWord(score: number | null | undefined): string {
  if (score == null || !Number.isFinite(score)) return 'Not assessed';
  if (score >= 70) return 'Strong';
  if (score >= 40) return 'Medium';
  return 'Weak';
}

/** The model's own words for a name it has not typed yet; shown once for the list, never on each row. */
export function isUnclassified(archetype: string): boolean {
  return archetype.startsWith('Unclassified');
}

/** The line under a name: "Company · group" when the scan list knows it, otherwise the model's type, when it has one. */
export function nameLine(archetype: string, name?: string): string | undefined {
  return name ?? (isUnclassified(archetype) ? undefined : archetype);
}

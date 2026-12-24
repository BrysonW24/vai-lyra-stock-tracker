/**
 * Who traded, in words. Kept apart from the feed's reader (flow.ts reads the database on the server) so
 * the page's client side can use it.
 */

/** Who filed, as the form ticks it: an officer (with the title as written), a director, or an owner of more than 10%. */
export interface InsiderRole {
  kind: 'officer' | 'director' | 'large owner';
  title?: string;
}

/** A title beside "chief executive" that still means the head of the whole company. */
const BESIDE_CHIEF = /^(president|(executive )?chair(man|woman|person)?( of the board)?|director|(co-?)?founder|secretary|treasurer)$/;
const CHIEF = /^(chief executive( officer)?|ceo)$/;

/**
 * The word a row leads with for who traded, as explore-flows.html writes it: "Director", "Chief executive".
 * "Chief executive" only when the title as written is that and nothing but company-wide titles beside it
 * ("President and CEO"); "CEO, Cloud division" is an officer. No role stored reads "Insider".
 */
export function insiderWord(who?: InsiderRole): string {
  if (!who) return 'Insider';
  if (who.kind === 'director') return 'Director';
  if (who.kind === 'large owner') return 'Large shareholder';
  const parts = (who.title ?? '').toLowerCase().replace(/\./g, '').split(/\s*(?:,|&|\/|\band\b)\s*/).filter(Boolean);
  return parts.some((part) => CHIEF.test(part)) && parts.every((part) => CHIEF.test(part) || BESIDE_CHIEF.test(part)) ? 'Chief executive' : 'Officer';
}

/** The opened row's line on who traded, in the form's own terms. Null when the filing kept no role. */
export function insiderRoleLine(who?: InsiderRole): string | null {
  if (!who) return null;
  if (who.kind === 'director') return 'A director of the company';
  if (who.kind === 'large owner') return 'Owns more than 10% of the company';
  return who.title ? `An officer of the company: ${who.title}` : 'An officer of the company';
}

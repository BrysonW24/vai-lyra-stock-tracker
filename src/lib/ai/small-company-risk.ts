/**
 * A small company is never named to a reader without what could go wrong with it. The lookups give each one a RISK
 * line (small-company-lookups.ts); when an answer names the company and leaves the risk out, code puts it back in the
 * words Lyra's notes hold. A small company the model was given no RISK line for gets the risk straight from those
 * notes, so an ordinary question need not carry every company's risk in its prompt. Pure.
 */
import { splitSentences } from '@/lib/ai/scan-basis';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { getThemeCompanies, type ThemeCompany } from '@/lib/world-radar';

/** The most risks code adds to one answer: as many as the longest list of small companies Ask is given. */
const MOST_ADDED = 8;

export interface GivenRisk {
  symbol: string;
  name: string;
  source: string;
  risk: string;
}

/** The one shape of a risk line, written here and read back here, so the two cannot drift. */
export const riskLine = ({ symbol, name, source, risk }: GivenRisk): string => `RISK ${symbol} (${name}), ${source}: ${risk}`;

export function risksGiven(system: string): GivenRisk[] {
  const given = [...system.matchAll(/^RISK ([A-Z][A-Z0-9.-]{0,11}) \((.+?)\), ([^:\n]+): (.+)$/gm)].map((m) => ({ symbol: m[1]!, name: m[2]!, source: m[3]!, risk: m[4]! }));
  return given.filter((one, at) => given.findIndex(({ symbol }) => symbol === one.symbol) === at);
}

/** The small and micro companies in Lyra's written research. */
export const smallCompanies = (): ThemeCompany[] => getThemeCompanies().filter((company) => company.sizeBucket === 'small' || company.sizeBucket === 'micro');

/** What Lyra's notes say could go wrong with a company, its two first risks. Null when they name none. */
export function notedRisk({ symbol, name, risks }: Pick<ThemeCompany, 'symbol' | 'name' | 'risks'>): GivenRisk | null {
  return risks.length ? { symbol, name, source: `Lyra's notes of ${RESEARCH_AS_OF}`, risk: `${risks.slice(0, 2).join('; ')}.` } : null;
}

/** The risks the model was given, then the notes' own for every other small company. */
function risksKnown(system: string): GivenRisk[] {
  const given = risksGiven(system);
  const has = new Set(given.map(({ symbol }) => symbol));
  return [...given, ...smallCompanies().flatMap((company) => (has.has(company.symbol) ? [] : (notedRisk(company) ?? [])))];
}

const SAYS_RISK = /\brisk(?:s|y)?\b|\bgo(?:es)? wrong\b|\bdownside\b/i;
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function withSmallCompanyRisk(text: string, system: string): { text: string; added: string[] } {
  const names = ({ symbol, name }: GivenRisk, part: string) =>
    // Two letters alone can be a place: "EU rules" is not enCore Energy.
    (symbol.length > 2 && new RegExp(`(?<![A-Za-z0-9.])${escaped(symbol)}(?![A-Za-z0-9])`).test(part)) || part.toLowerCase().includes(name.toLowerCase());
  const named = risksKnown(system).filter((given) => names(given, text));
  if (!named.length) return { text, added: [] };
  const lines = text.split('\n').flatMap((line) => splitSentences(line));
  // A risk counts for a company when the same sentence names it, or when it is the only one the answer is about.
  const missing = named
    .filter((given) => !text.toLowerCase().includes(given.risk.toLowerCase().replace(/\.$/, '')))
    .filter((given) => !lines.some((line) => SAYS_RISK.test(line) && (named.length === 1 || names(given, line))))
    .slice(0, MOST_ADDED);
  if (!missing.length) return { text, added: [] };
  return {
    text: `${text.trimEnd()}\n\n${missing.map((given) => `Risk for ${given.symbol}, from ${given.source}: ${given.risk}`).join('\n')}`,
    added: missing.map((given) => given.symbol),
  };
}

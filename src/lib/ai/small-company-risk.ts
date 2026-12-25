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

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A two-letter ticker can be a place: "EU rules" is not enCore Energy, "$EU", "EU stock" and "EU scores" are. */
export const meansTicker = (symbol: string, text: string): boolean =>
  symbol.length > 2
    ? new RegExp(`(?<![A-Za-z0-9.])${escaped(symbol)}(?![A-Za-z0-9])`).test(text)
    : new RegExp(`\\$${symbol}\\b|\\(${symbol}\\)|(?<![A-Za-z0-9.])${symbol}(?:'s)? (?:stocks?|shares?|scores?|scored|is scored)\\b`).test(text);

/** First words that are ordinary words, or another person's name: these companies are known by their full name alone. */
const NOT_A_NAME = new Set(['American', 'Applied', 'Energy', 'Frequency', 'Intuitive', 'Lithium', 'Powell', 'Quantum', 'Red', 'Serve', 'Unusual']);

/** Whether a text names a company: by ticker, by full name, or by a first word that is its own ("enCore", "Voyager"). */
export function namesCompany({ symbol, name }: Pick<GivenRisk, 'symbol' | 'name'>, text: string): boolean {
  const first = name.split(' ')[0]!;
  return meansTicker(symbol, text) || text.toLowerCase().includes(name.toLowerCase()) || (!NOT_A_NAME.has(first) && new RegExp(`(?<![A-Za-z0-9])${escaped(first)}(?![A-Za-z0-9])`).test(text));
}

const DENIES = /\b(?:no|not|never|none|nothing|without|little|low|cannot|\w+n['’]t)\b/i;
const ownWords = (text: string) => new Set((text.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((word) => !/^(?:risks?|company|with|from|that|this|into|their|still|have|been|more)$/.test(word)));

/**
 * Whether a sentence gives one of the company's own risks: at least two of its words and half of them, and denying
 * only what the risk itself denies. The word "risk" alone is not enough: "there is little risk" says the opposite.
 * When in doubt the answer is no, since a risk said twice does no harm.
 */
function givesRisk(sentence: string, risk: string): boolean {
  const said = ownWords(sentence);
  return risk.split(';').some((one) => {
    const wanted = [...ownWords(one)];
    const found = wanted.filter((word) => said.has(word)).length;
    return found >= Math.max(2, Math.ceil(wanted.length / 2)) && DENIES.test(sentence) === DENIES.test(one);
  });
}

/** The line code adds for a risk an answer left out. Ask's rows look for exactly this line, so it is written only here. */
export const addedRiskLine = (given: Pick<GivenRisk, 'symbol' | 'source' | 'risk'>): string => `Risk for ${given.symbol}, from ${given.source}: ${given.risk}`;

export function withSmallCompanyRisk(text: string, system: string): { text: string; added: string[] } {
  const named = risksKnown(system).filter((given) => namesCompany(given, text));
  if (!named.length) return { text, added: [] };
  const lines = text.split('\n').flatMap((line) => splitSentences(line));
  // The sentence names the company, or it is the only one the answer is about.
  const missing = named
    .filter((given) => !lines.some((line) => givesRisk(line, given.risk) && (named.length === 1 || namesCompany(given, line))))
    .slice(0, MOST_ADDED);
  if (!missing.length) return { text, added: [] };
  return {
    text: `${text.trimEnd()}\n\n${missing.map(addedRiskLine).join('\n')}`,
    added: missing.map((given) => given.symbol),
  };
}

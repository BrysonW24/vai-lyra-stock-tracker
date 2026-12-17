import type { GovAward } from '@/lib/gov-awards';

/** Short forms that stay in capitals when a shouted source line is put into sentence case. */
const KEEP = new Set([
  'I', 'SBIR', 'STTR', 'SUAS', 'UAS', 'FPV', 'NASA', 'DOE', 'USA', 'US', 'AI', 'RF', 'IT', 'II', 'III', 'IV', 'LLC', 'R&D', 'HALEU',
  'DARPA', 'USAF', 'AFRL', 'IBM', 'GE', 'AWS', 'GPU', 'USSF', 'USN', 'DHS', 'FAA',
]);
/** Short forms with their own mixed case, and the service names that are always proper nouns. */
const SPELLED: Record<string, string> = { DOD: 'DoD', ARMY: 'Army', NAVY: 'Navy' };
/** Large contractors that keep their own spelling wherever an award names them, recipient or not. */
const CONTRACTORS = [
  'Boeing', 'Raytheon', 'Northrop Grumman', 'General Dynamics', 'L3Harris', 'Lockheed Martin', 'Honeywell',
  'Leidos', 'Booz Allen Hamilton', 'SpaceX', 'Palantir', 'Anduril', 'BAE Systems', 'Huntington Ingalls', 'Textron',
];
const contractorPattern = new RegExp(`\\b(${CONTRACTORS.map((name) => name.replace(/\s+/g, '\\s+')).join('|')})\\b`, 'gi');
const byKey = new Map(CONTRACTORS.map((name) => [name.toUpperCase().replace(/\s+/g, ' '), name]));
/** Put each large contractor's name back in its own spelling ("NORTHROP GRUMMAN" reads "Northrop Grumman"). */
const spellContractors = (text: string) =>
  text.replace(contractorPattern, (found) => byKey.get(found.toUpperCase().replace(/\s+/g, ' ')) ?? found);

const isShouting = (text: string) => /[A-Z]/.test(text) && text === text.toUpperCase();
const bareOf = (word: string) => word.replace(/^[^A-Z0-9&]+|[^A-Z0-9&]+$/g, '');
/** "U.S." or "U.S.A.": letters each followed by a full stop. */
const isDotted = (word: string) => /^\(?([A-Z]\.){2,}[,;:)]?$/.test(word);

/**
 * A word that is a code or an initialism, not a word: a known short form, dotted (U.S.), has a digit, is
 * bracketed, joins letters with symbols (IGF::OT::IGF), or is short with no vowel.
 */
function staysUpper(word: string): boolean {
  const bare = bareOf(word);
  return KEEP.has(bare) || isDotted(word) || /^\(?[A-Z]\.$/.test(word) || /\d/.test(bare) || /^\(.*\)[.,;:]?$/.test(word)
    || /[A-Z][:_.]+[A-Z]/.test(bare)
    || (bare.length > 1 && bare.length <= 5 && !/[AEIOUY]/.test(bare));
}

/** Upper-cased word -> how the company or scan name spells it ("LOCKHEED" -> "Lockheed"). */
function nameWords(names: readonly string[]): Map<string, string> {
  const words = new Map<string, string>();
  for (const name of names) {
    for (const raw of nameCase(name).split(/\s+/)) {
      const word = raw.replace(/^[^A-Za-z0-9&]+|[^A-Za-z0-9&]+$/g, '');
      if (word.length > 1) words.set(word.toUpperCase(), word);
    }
  }
  return words;
}

/** Keep the word's edge punctuation and swap its letters for the name's spelling. */
const respell = (word: string, bare: string, spelled: string) => word.replace(bare, spelled);

/** A full stop that ends a sentence, not an initialism or a single letter ("U.S.", "J."). */
const endsSentence = (word: string) => /[.!?]$/.test(word) && !isDotted(word) && !/^\(?[A-Z]\.$/.test(word);

/**
 * Public award records arrive in capitals ("SUAS BUILD COMPONENTS SUPPORTING TRAINING."). Put them
 * into sentence case for reading; text that is already mixed case is left exactly as written. A word
 * that is in a company or scan name keeps that name's spelling, so "LOCKHEED MARTIN" is never
 * "Lockheed martin".
 */
export function sentenceCase(text: string, names: readonly string[] = []): string {
  if (!isShouting(text)) return text;
  const known = nameWords(names);
  const caseWord = (word: string, start: boolean): string => {
    const bare = bareOf(word);
    if (SPELLED[bare]) return respell(word, bare, SPELLED[bare]);
    if (staysUpper(word)) return word;
    if (known.has(bare)) return respell(word, bare, known.get(bare)!);
    return start ? word.charAt(0) + word.slice(1).toLowerCase() : word.toLowerCase();
  };
  let startOfSentence = true;
  const cased = text
    .split(/(\s+)/)
    .map((word) => {
      if (!word.trim()) return word;
      // Each part of a hyphenated word is its own word: "COUNTER-UAS" reads "counter-UAS".
      const out = staysUpper(word) ? word : word.split('-').map((part, i) => caseWord(part, startOfSentence && i === 0)).join('-');
      startOfSentence = endsSentence(word);
      return out;
    })
    .join('');
  return spellContractors(cased);
}

/**
 * The award's own words as a title: its first sentence, never cut after an initialism, and the whole
 * summary when that first sentence is too short to say anything (under 12 characters).
 */
export function firstSentence(text: string): string {
  const words = text.trim().split(/(\s+)/);
  let end = words.length;
  for (let i = 0; i < words.length; i++) {
    if (words[i].trim() && endsSentence(words[i])) {
      end = i + 1;
      break;
    }
  }
  const first = words.slice(0, end).join('').trim();
  const chosen = first.length < 12 ? text.trim() : first;
  return chosen.replace(/[.!?]$/, '');
}

/** Words that end in a full stop without ending a sentence ("Inc.", "No. 2", "approx."). */
const NOT_AN_END = new Set([
  'inc', 'corp', 'co', 'ltd', 'llc', 'plc', 'bros', 'jr', 'sr', 'dr', 'mr', 'mrs', 'ms', 'prof', 'gen', 'col', 'lt', 'adm', 'sen', 'rep', 'gov', 'govt',
  'dept', 'st', 'no', 'nos', 'vs', 'approx', 'est', 'fig', 'etc', 'al', 'ave', 'mt', 'ft', 'vol',
  'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
]);

/**
 * Words in the rest of a text that change what its first sentence means: a cap, a condition, a step
 * not yet taken, a reversal, or another figure (a follow-on or a revised total). Cutting before one of
 * them could turn "up to" into a sure thing, or show a total the rest corrects.
 */
const QUALIFIES =
  /\b(up to|ceiling|proposed?|propos(al|ing)|not|no longer|yet|pending|subject to|conditional|conditions?|contingent|options?|preliminary|letter of intent|non-?binding|tentative|draft|expected|expects?|planned|plans?|awaiting|await|unless|if|could|may|might|would|potential(ly)?|estimated|anticipated|final(ised|ized|ise|ize)?|approv(al|ed|e)|protest(ed)?|cancel(led|ed)?|terminat(ed|ion)|withdr(awn|ew|aw)|rescind(ed)?|revoked|paused|halted|suspended|delayed|reduced|cut|only (a|an|one|part|half|some|partly|partially|\d)|gating|depend(s|ing|ent)?|hinges?|risks?|uncertain|unbuilt|unproven|cost-?shared|milestones?|follow-on|additional|total(led|s)?|brought|comprises?|plus|including|instead|rather than)\b|\$\s?\d|\b\d[\d,.]*\s*(million|billion|thousand|[mbk]\b)/i;

/**
 * The first sentence of a backing note, for a row that has room for one line of it. It returns the
 * whole text instead when a cut would not be safe: no clear sentence end (an initialism such as
 * "U.S.", a name such as "Inc.", or a figure such as "$1.5B" never counts as one), a first sentence
 * too short to say anything, or a rest that qualifies it (see QUALIFIES). The full text always has a
 * home on the company's own page.
 */
export function leadSentence(text: string): string {
  const whole = text.trim();
  const words = whole.split(/(\s+)/);
  for (let i = 0; i < words.length; i += 2) {
    const word = words[i];
    const next = words[i + 2];
    if (!next || !/[.!?]["')]?$/.test(word)) continue;
    const bare = word.replace(/^[^A-Za-z0-9]+/, '').replace(/[.!?]["')]?$/, '').toLowerCase();
    const initialism = isDotted(word) || /^\(?[A-Z]\.$/.test(word) || /^([a-z]\.)+[a-z]$/i.test(bare);
    if (initialism || NOT_AN_END.has(bare)) continue;
    // A sentence starts with a capital, a figure or an opening quote or bracket.
    if (!/^["'(]?[A-Z0-9$]/.test(next)) continue;
    const first = words.slice(0, i + 1).join('');
    const rest = words.slice(i + 2).join('');
    if (first.length < 12 || QUALIFIES.test(rest)) return whole;
    return first;
  }
  return whole;
}

/** "UNUSUAL MACHINES INC" reads as a name: "Unusual Machines Inc". Mixed case is left alone. */
export function nameCase(text: string): string {
  if (!isShouting(text)) return text;
  return text
    .split(/(\s+)/)
    .map((word) => {
      if (!word.trim()) return word;
      const bare = bareOf(word);
      if (SPELLED[bare]) return respell(word, bare, SPELLED[bare]);
      return staysUpper(word) ? word : word.charAt(0) + word.slice(1).toLowerCase();
    })
    .join('');
}

/** A bare "$" on a page that also shows Australian dollars does not say whose dollars: "US$6K". */
export function awardAmount(award: Pick<GovAward, 'amount' | 'region'>): string {
  return award.region === 'US' && award.amount.startsWith('$') ? `US${award.amount}` : award.amount;
}

/** "3 Sep 2026" from the award's ISO date, in UTC so the day does not move with the reader's zone. */
export function awardDate(iso: string): string | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  // Fixed month names: some ICU versions write September as "Sept" in en-AU, beside "Aug" and "Nov".
  return `${at.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][at.getUTCMonth()]} ${at.getUTCFullYear()}`;
}

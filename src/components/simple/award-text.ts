import type { GovAward } from '@/lib/gov-awards';

/** Short forms that stay in capitals when a shouted source line is put into sentence case. */
const KEEP = new Set(['I', 'SBIR', 'STTR', 'SUAS', 'UAS', 'FPV', 'NASA', 'DOD', 'DOE', 'USA', 'US', 'AI', 'RF', 'IT', 'II', 'III', 'IV', 'LLC', 'R&D', 'HALEU']);

const isShouting = (text: string) => /[A-Z]/.test(text) && text === text.toUpperCase();

/** A word that is a code or an initialism, not a word: has a digit, is bracketed, or has no vowel. */
function staysUpper(word: string): boolean {
  const bare = word.replace(/^[^A-Z0-9&]+|[^A-Z0-9&]+$/g, '');
  return KEEP.has(bare) || /\d/.test(bare) || /^\(.*\)[.,;:]?$/.test(word) || (bare.length > 1 && bare.length <= 5 && !/[AEIOUY]/.test(bare));
}

/**
 * Public award records arrive in capitals ("SUAS BUILD COMPONENTS SUPPORTING TRAINING."). Put them
 * into sentence case for reading; text that is already mixed case is left exactly as written.
 */
export function sentenceCase(text: string): string {
  if (!isShouting(text)) return text;
  let startOfSentence = true;
  return text
    .split(/(\s+)/)
    .map((word) => {
      if (!word.trim()) return word;
      const out = staysUpper(word)
        ? word
        : startOfSentence
          ? word.charAt(0) + word.slice(1).toLowerCase()
          : word.toLowerCase();
      startOfSentence = /[.!?]$/.test(word);
      return out;
    })
    .join('');
}

/** "UNUSUAL MACHINES INC" reads as a name: "Unusual Machines Inc". Mixed case is left alone. */
export function nameCase(text: string): string {
  if (!isShouting(text)) return text;
  return text
    .split(/(\s+)/)
    .map((word) => (!word.trim() || staysUpper(word) ? word : word.charAt(0) + word.slice(1).toLowerCase()))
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
  return at.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

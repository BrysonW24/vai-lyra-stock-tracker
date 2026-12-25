/**
 * The score reads price and volume only, so a company's accounts never back it up. An answer that says they do,
 * while a stored check on those accounts failed, hides the failed check from the reader. Such a sentence is replaced
 * with the checks as stored, and the rest of the answer stays.
 *
 * Left alone: a sentence that denies it, a question, and "mostly" or "partly" when the answer names a failed check.
 * With every check passed, or no accounts in front of the model, nothing is changed.
 */
import { HEALTH_NAMES, type HealthId } from '@/lib/sec/health';
import { splitSentences } from '@/lib/sentences';

interface Accounts { symbol: string; yearTo: string; passes: string; failed: HealthId[] }

const DID_NOT: Record<HealthId, string> = {
  profit: 'it did not make a profit',
  cash: 'it did not bring in more cash than it spent',
  debt: 'it cannot cover its long-term debt',
  sales: 'it did not grow its sales',
  shares: 'it did not keep its share count steady',
};
const ABOUT: Record<HealthId, RegExp> = {
  profit: /\bprofit|\bloss(?:es)?\b/i,
  cash: /\bcash\b/i,
  debt: /\bdebt\b/i,
  sales: /\bsales\b|\brevenue\b/i,
  shares: /\bshare count\b|\bdilut|\bmore shares\b/i,
};
const FALLS_SHORT = /\b(?:not|no|cannot|fail(?:s|ed|ing)?|except|but|gap|miss(?:es|ed|ing)?|weak(?:er|ness)?|short|negative|spent|spending|soft|loss(?:es)?)\b|n['’]t\b/i;

/** The checks each company was given with, read from the text the model saw (`companyLines`, `researchText`). */
export function accountsFromGrounding(system: string): Accounts[] {
  const found: Accounts[] = [];
  let symbol = '';
  for (const line of system.split('\n')) {
    if (/^[A-Z][A-Z0-9.-]{0,11}$/.test(line.trim())) symbol = line.trim();
    const read = /^SEC annual accounts, year to (\d{4}-\d\d-\d\d): Passes (\d of \d) checks\b/.exec(line);
    if (!read || !symbol) continue;
    const failed = (Object.keys(HEALTH_NAMES) as HealthId[]).filter((id) => line.includes(`${HEALTH_NAMES[id]}: no.`));
    found.push({ symbol, yearTo: read[1]!, passes: read[2]!, failed });
  }
  return found;
}

const ACCOUNTS = String.raw`\b(?:accounts?|fundamentals?|financials?|finances|financially|balance sheet|filings?|books|checks|company evidence|(?:financial|company|fundamental) (?:position|health|picture|data|metrics|results|strength|performance)|profit(?:s|ab\w+)?|(?:sales|revenue) growth|cash flow|(?:underlying )?business)\b`;
const SCORE = String.raw`\b(?:scores?|setup|signal|rating|scan|technicals?|(?:technical|chart|price) (?:picture|strength|read|move|action))\b`;
const BACKS = String.raw`\b(?:(?:support|confirm(?!\w* checks?)|justif|validat|reinforc|corroborat|underpin|bolster|strengthen|vindicat|substantiat)\w*|back(?:s|ed|ing)?|bears? out|borne out|(?:agree|align|chime|square|fit|line)s?(?:ed)?(?: up)? with|well[- ]founded|(?:is|are) (?:aligned|consistent|in line|in agreement) with|match(?:es)?|adds? (?:weight|support|credibility) to|(?:lend|give)s? .{0,20}(?:weight|support|credibility|footing)(?: to)?|paints? the same)\b`;
/** Up to the next clause: "the score is supported by volume, while its accounts ..." says nothing of the accounts. */
const NEAR = String.raw`(?:(?!\b(?:while|whereas|although|though|but)\b)[^,;:]){0,70}?`;
const SAME = String.raw`\b(?:agree(?! on nothing)|align(?:ed)?|line up|in line|in agreement|consistent|match|point (?:to|in|towards?)|tell the same|same (?:story|direction|way|picture)|(?:are|look) (?:both )?(?:strong|positive|healthy|solid|good))\b`;

/** What the sentence may call the score when the reader asked about it: "They back it up." */
const says = (asked: boolean): RegExp[] => {
  const score = asked ? String.raw`(?:${SCORE}|\b(?:it|that|this)\b)` : SCORE;
  const accounts = asked ? String.raw`(?:${ACCOUNTS}|\b(?:they|the (?:data|evidence|records?|numbers|figures))\b)` : ACCOUNTS;
  return [
    String.raw`${accounts}[^;:]{0,90}?${BACKS}${NEAR}${score}`,
    String.raw`${score},?${NEAR}(?:${BACKS}|\breflects?\b)${NEAR}${ACCOUNTS}`,
    String.raw`^\W*(?:strongly |well |fully )?(?:backed|supported|confirmed|underpinned|reinforced)(?: up)? by${NEAR}${ACCOUNTS}`,
    String.raw`${SCORE} and ${NEAR}${ACCOUNTS}${NEAR}${SAME}`,
    String.raw`${ACCOUNTS} and ${NEAR}${SCORE}${NEAR}${SAME}`,
    ...(asked ? [String.raw`\b(?:both|the two)\b${NEAR}${SAME}`] : []),
  ].map((rule) => new RegExp(rule, 'i'));
};
const DENIED = /\b(?:not|never|cannot|neither|nor|whether|if|unless|rather than|instead of|nothing|independent(?:ly)?|separate(?:ly)?)\b|n['’]t\b|\bno (?:\w+ )?(?:evidence|link|sign|reason|way|connection|support|record)\b/i;
/** "Nothing in the data contradicts the strong signal", "no red flags in its accounts", "it passes every check". */
const NOTHING_AGAINST = [
  // "Pulls against it" or "pulls the other way" only: a pullback is a price move, and "No headline explains the pullback" is a true line.
  /\b(?:nothing|no(?:ne| \w+)?)\b[^.;]{0,60}\b(?:(?:contradict|conflict|undermin|disagree|argu)\w*|go(?:es)? against|pull(?:s|ed|ing)? (?:against|the other way|in (?:the other|another|a different) direction))/i,
  new RegExp(String.raw`\b(?:no|without(?: any)?) (?:\w+ )?(?:red flags?|warning signs?|weak(?:ness(?:es)?| spots?)|concerns?)\b[^.;]{0,60}${ACCOUNTS}|${ACCOUNTS}[^.;]{0,60}\b(?:no|without(?: any)?) (?:\w+ )?(?:red flags?|warning signs?|weak(?:ness(?:es)?| spots?)|concerns?)\b`, 'i'),
  // Not the scan's own confirming checks, which are a different list.
  /\bpass(?:es|ed|ing)? (?:all|every)(?: (?!confirm|entry|prime|scan)\w+){0,3} checks?\b|\b(?:all|every)(?: (?!confirm|entry|prime|scan)\w+){0,4} checks? (?:is |are |was |were )?(?:pass|met|clear)/i,
];
const PARTLY = /\b(?:mostly|partly|partially|largely|broadly|in part|mainly|to a point|\w+ (?:out )?of (?:the )?(?:five|four|three|[345]))\b/i;
/** "Do its company accounts back that up?" */
const ASKS = new RegExp(String.raw`${ACCOUNTS}[^?]{0,60}(?:${BACKS}|\bagree\b)|${BACKS}[^?]{0,60}${ACCOUNTS}`, 'i');

const checksAsStored = ({ symbol, yearTo, passes, failed }: Accounts): string => [
  'The accounts do not back up the score, which reads price and volume only.',
  `${symbol} passes ${passes} checks on its SEC annual accounts for the year to ${yearTo}, and fails ${failed.length === 1 ? 'one' : 'these'}: ${failed.map((id) => DID_NOT[id]).join(', ')}.`,
].join(' ');

export function guardAccountsClaims(text: string, system: string, question: string): { text: string; corrected: boolean } {
  const held = accountsFromGrounding(system);
  if (!held.some((company) => company.failed.length)) return { text, corrected: false };
  const asked = ASKS.test(question) && new RegExp(SCORE, 'i').test(question);
  const rules = says(asked);
  const all = text.split('\n').flatMap((line) => splitSentences(line));
  const names = (id: HealthId) => all.some((sentence) => ABOUT[id].test(sentence) && FALLS_SHORT.test(sentence));

  /** The companies a sentence is about: the ones it names, or every one when it names none. */
  const failing = (sentence: string): Accounts[] => {
    const named = held.filter(({ symbol }) => new RegExp(String.raw`(?<![A-Z0-9.])${symbol.replace(/[.-]/g, '\\$&')}(?![A-Z0-9])`).test(sentence));
    const about = named.length ? named : held;
    return about.every((company) => company.failed.length) || named.length ? about.filter((company) => company.failed.length) : [];
  };
  const claims = (said: string, first: boolean): boolean => {
    const sentence = said.replace(/\bnot only\b(.*?)\bbut\b/i, '$1and');
    if (/\?\s*$/.test(sentence)) return false;
    const about = failing(sentence);
    if (!about.length) return false;
    if (PARTLY.test(sentence) && about.every((company) => company.failed.every(names))) return false;
    if (NOTHING_AGAINST[0]!.test(sentence) && (asked || new RegExp(`${SCORE}|${ACCOUNTS}`, 'i').test(sentence))) return true;
    if (NOTHING_AGAINST.slice(1).some((rule) => rule.test(sentence))) return true;
    if (first && asked && /^\W*(?:(?:broadly|largely|mostly|mainly),? )?(?:yes|yep|absolutely|definitely|correct)\b/i.test(sentence)) return true;
    return rules.some((rule) => {
      const found = rule.exec(sentence);
      return found !== null && !DENIED.test(sentence.slice(0, found.index + found[0].length));
    });
  };

  const told = new Set<string>();
  let seen = 0;
  const lines = text.split('\n').map((line) => {
    const sentences = splitSentences(line).map((sentence) => ({ sentence, claim: claims(sentence, seen++ === 0) }));
    if (!sentences.some(({ claim }) => claim)) return line;
    const kept = sentences.flatMap(({ sentence, claim }) => {
      if (!claim) return [sentence];
      const fresh = failing(sentence).filter(({ symbol }) => !told.has(symbol));
      fresh.forEach(({ symbol }) => told.add(symbol));
      return fresh.length ? [`${/^\s*[-*•] /.test(sentence) ? '- ' : ''}${fresh.map(checksAsStored).join(' ')}`] : [];
    });
    return kept.length ? kept.join(' ') : null;
  });
  return told.size ? { text: lines.filter((line) => line !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim(), corrected: true } : { text, corrected: false };
}

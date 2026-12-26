import { ScoreLabel } from '@/components/track-record/ScoreLabel';

/** The parts of an answer in Ask that can say a score or name a strong setup. */
interface Answer {
  content: string;
  rows?: { score: number }[];
  companies?: { score?: number | null }[];
  chart?: { scores: number[] };
  facts?: { pulse: string };
  /** One name with its evidence, which says whether it is a strong setup. */
  idea?: { symbol: string };
  action?: { score?: number | null };
  actionStatus?: string;
}

/**
 * "score 81", "its score has climbed to 72", "scans as strong at 91", "72/100", "3 strong setups". A number that is a
 * price move or a count of something ("no score yet, +1.2%", "scores 100 names") is not a score. A full stop or a hyphen
 * ends the search unless a letter follows it, as in BHP.AX.
 */
const SAYS_ONE = new RegExp(
  [
    String.raw`\bscor(?:e|es|ed|ing)\b(?!\s+yet)(?:[^\d\n.;+$%-]|[.-](?=[a-z])){0,40}(?:100|\d{1,2}(?:\.\d)?)(?![\d%]|[.,]\d|\s?(?:%|percent|per cent|names?|stocks?|companies|setups?|days?|weeks?|months?|points?|things?)\b)`,
    String.raw`\b\d{1,3}\s?(?:\/|out of)\s?100\b`,
    String.raw`\ban? \d{1,2}(?:\.\d)? score\b`,
    String.raw`\bstrong set-?ups?\b`,
    String.raw`\bscans? as (?:a )?strong at \d`,
  ].join('|'),
  'i',
);

export function saysScore({ content, rows, companies, chart, facts, idea, action, actionStatus }: Answer): boolean {
  if (rows?.length || chart || facts || idea) return true;
  if (companies?.some(({ score }) => typeof score === 'number')) return true;
  if (typeof action?.score === 'number' && actionStatus !== 'dismissed') return true;
  return SAYS_ONE.test(content);
}

/** The one line on what the score is worth, once under an answer that says a score, whoever wrote it. */
export function AnswerScoreLabel({ answer }: { answer: Answer }) {
  return saysScore(answer) ? <ScoreLabel /> : null;
}

import { ScoreLabel } from '@/components/track-record/ScoreLabel';

/** The parts of an answer in Ask that can say a score or name a strong setup. */
interface Answer {
  content: string;
  rows?: { score: number }[];
  chart?: { scores: number[] };
  facts?: { pulse: string };
  /** One name with its evidence, which says whether it is a strong setup. */
  idea?: { symbol: string };
  action?: { score?: number | null };
  actionStatus?: string;
}

/** "score 81", "a score of 95", "scored 64", "72/100", "3 strong setups". */
const SAYS_ONE = /\bscor(?:e|es|ed|ing)\b[^\d\n]{0,12}\d|\b\d{1,3}\/100\b|\bstrong setups?\b/i;

export function saysScore({ content, rows, chart, facts, idea, action, actionStatus }: Answer): boolean {
  if (rows?.length || chart || facts || idea) return true;
  if (typeof action?.score === 'number' && actionStatus !== 'dismissed') return true;
  return SAYS_ONE.test(content);
}

/** The one line on what the score is worth, once under an answer that says a score, whoever wrote it. */
export function AnswerScoreLabel({ answer }: { answer: Answer }) {
  return saysScore(answer) ? <ScoreLabel /> : null;
}

import { changeText, isKnown, NO_SCORE_YET } from '@/lib/score-words';
import type { SignalRow } from '@/types/scanner';

/** Facts already supplied with a scanner row; no reader rule or threshold is inferred here. */
export function actionStateFacts(signal: Pick<SignalRow, 'status' | 'score' | 'scoreDelta'>) {
  return {
    status: signal.status.replaceAll('_', ' '),
    score: isKnown(signal.score) ? `${signal.score}/100` : NO_SCORE_YET,
    // "+3 points", "no change", "first scan" or "no score yet" - never "+0 points".
    change: isKnown(signal.score) && isKnown(signal.scoreDelta) && Math.round(signal.scoreDelta) !== 0
      ? `${changeText(signal.scoreDelta, signal.score)} points`
      : changeText(signal.scoreDelta, signal.score),
  };
}

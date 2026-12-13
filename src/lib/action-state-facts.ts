import { formatSignedNumber } from '@/lib/format';
import type { SignalRow } from '@/types/scanner';

/** Facts already supplied with a scanner row; no reader rule or threshold is inferred here. */
export function actionStateFacts(signal: Pick<SignalRow, 'status' | 'score' | 'scoreDelta'>) {
  return {
    status: signal.status.replaceAll('_', ' '),
    score: Number.isFinite(signal.score) ? `${signal.score}/100` : 'score unavailable',
    change: Number.isFinite(signal.scoreDelta) ? `${formatSignedNumber(signal.scoreDelta, 0)} points` : 'change unavailable',
  };
}

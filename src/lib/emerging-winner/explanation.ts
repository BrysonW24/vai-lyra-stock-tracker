import type { EmergingWinnerResult } from '@/lib/emerging-winner/types';

/**
 * Whether a result's "adds" and "takes off" can be shown. Runs before explanation version 2 left a term out of the
 * sum, which could turn every direction on a name backwards (351 of 740 in the run of 19 Dec 2026), and nothing in
 * the stored result says which names it happened to.
 */
export const directionsKnown = (result: Pick<EmergingWinnerResult, 'explanation_version'>): boolean => (result.explanation_version ?? 1) >= 2;

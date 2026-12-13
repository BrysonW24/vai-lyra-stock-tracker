/**
 * The pilot gates' settings. The thresholds are the founder's: these are the proposals written in
 * lyra-testing/2026-12-07-pilot-gates-and-measures.md, shown beside each number. Nothing reads them to
 * say a gate has passed or failed.
 */
export const PILOT_SETTINGS = {
  /** Gate 1: how many whole UTC days of the send ledger are read. */
  ledgerDays: 7,
  /** Gate 3: proposed share of readers with a real holding ("more than"). */
  holdingShare: 0.5,
  /** Gate 3: proposed share of readers with at least one rule ("more than"). */
  ruleShare: 0.5,
  /** Gate 3: below this many readers a share says too little to show. */
  minReaders: 5,
} as const;

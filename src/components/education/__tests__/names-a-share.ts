/**
 * Whether a lesson's line names a real share. Share symbols are capitals, so any short word in capitals counts as one
 * unless it is listed here. A word joins this list only when it is not a share symbol, and only on Lyra-comms's word.
 */
const NOT_A_SHARE: readonly string[] = ['RSI', 'MACD', 'CFD', 'ASIC'];

/** The words in a line that could be share symbols. */
export const sharesNamed = (line: string): string[] => (line.match(/\b[A-Z]{2,5}\b/g) ?? []).filter((word) => !NOT_A_SHARE.includes(word));

/** Lines that must be refused, each with the share it names, and lines that must pass, whatever the lessons say today. */
export const NAMES_ONE: readonly (readonly [string, string])[] = [
  ['TSLA fell 6% in a day.', 'TSLA'],
  ['A CFD on BHP moves with its price.', 'BHP'],
  ["ASIC's rules cover a trade in CBA too.", 'CBA'],
  ['RSI on NVDA is over 70.', 'NVDA'],
];

export const NAMES_NONE: readonly string[] = [
  'A CFD is a bet on a price move: you never own the share.',
  "For retail clients in Australia, ASIC's rules stop it there.",
  'RSI and MACD both come from the price.',
];

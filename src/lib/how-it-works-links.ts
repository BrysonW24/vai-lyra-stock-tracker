/** The page every screen's "How it works" link opens, and the sections on it a link can land on. */
export const HOW_IT_WORKS_PAGE = '/account/how-it-works';

export const HOW_IT_WORKS_ANCHOR = {
  /** Drawn only where feedback becomes a GitHub issue. */
  feedback: 'feedback',
  pipeline: 'pipeline',
  /** The Track Record's rules: what counts as a win, the days counted and the date it starts from. */
  trackRecord: 'track-record',
  score: 'score',
  watchlistPortfolio: 'watchlist-portfolio',
  /** Bringing holdings in from a broker's file. */
  brokerImport: 'broker-import',
  /** The check before a trade, on Portfolio. */
  tradeCheck: 'trade-check',
  plan: 'plan',
  sent: 'what-gets-sent',
  insiders: 'insider-trades',
} as const;

/** A link to one section of How it works: how feedback works, how often scores update, how the score is built, your lists, planning a trade, what gets sent, or insider trades. */
export const howItWorks = (section: keyof typeof HOW_IT_WORKS_ANCHOR) => `${HOW_IT_WORKS_PAGE}#${HOW_IT_WORKS_ANCHOR[section]}`;

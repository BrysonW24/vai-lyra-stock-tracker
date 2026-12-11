/**
 * What a reader is told when they tap a figure (row 521, D1): where the number comes from, how it is worked out
 * and how old it can be, in plain words. Each key is an id in the figure register
 * (lyra-audits/figure-register/figures.json), and a test fails if one is not - so the explanation always
 * points at a figure the register knows about. Add an entry here when a figure gets the tap.
 */
export interface FigureSourceText {
  /** Where the number comes from. */
  source: string;
  /** How it is worked out, in a sentence. */
  how: string;
  /** How old it can be when it reaches the screen. */
  age: string;
}

export const FIGURE_SOURCES: Record<string, FigureSourceText> = {
  A01: {
    source: 'Yahoo Finance daily prices for this ticker, fetched by our server.',
    how: 'The latest daily close, or the latest price while the US session is still open. Lyra does not adjust it.',
    age: 'Up to 10 minutes old when you see it.',
  },
  A03: {
    source: 'Yahoo Finance daily prices for this ticker, fetched by our server.',
    how: 'The latest price against the previous close, as a percent. While the US session is open it is the move so far today.',
    age: 'Up to 10 minutes old when you see it.',
  },
  A04: {
    source: 'Lyra\'s own score, worked out from Yahoo Finance daily prices and volume.',
    how: 'Five parts added to a score out of 100: the RSI reset, the MACD turn, the price near its recent low, the trend and the volume. It is research, not advice.',
    age: 'Up to 10 minutes old when you see it; it uses finished daily bars.',
  },
};

export function figureSourceText(id: string): FigureSourceText | null {
  return FIGURE_SOURCES[id] ?? null;
}

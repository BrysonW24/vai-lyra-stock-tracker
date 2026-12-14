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
    source: 'Yahoo Finance market prices used by Lyra.',
    how: 'The latest price available to Lyra for this ticker. The price card at the top of the page shows the session and marks older prices.',
    age: 'Timing depends on the available market data and the exchange session.',
  },
  A03: {
    source: 'Yahoo Finance market prices used by Lyra.',
    how: 'The daily change compares the available price with the previous close. If an hourly change is shown, it comes from the hourly price bars.',
    age: 'Timing depends on the available market data and the exchange session.',
  },
  A04: {
    source: 'Lyra\'s score, calculated from Yahoo Finance price and volume bars.',
    how: 'Five parts added to a score out of 100: the RSI reset, the MACD turn, the price near its recent low, the trend and the volume. It is research, not advice.',
    age: 'The score reflects the bars available for the calculation. It can remain unchanged until the next calculation.',
  },
  A08: {
    source: 'Yahoo Finance daily price bars read by Lyra.',
    how: 'Wilder RSI uses the daily closing prices. The change compares this RSI with the previous daily bar.',
    age: 'The data time is when Lyra read the available daily bars, which can remain unchanged between sessions.',
  },
  A09: {
    source: 'Yahoo Finance daily closing prices read by Lyra.',
    how: 'The MACD histogram is the 12- and 26-bar moving-average gap minus its 9-bar signal line. The change compares adjacent daily bars.',
    age: 'The data time is when Lyra read the available daily bars; the calculation can remain unchanged between reads.',
  },
  A10: {
    source: 'Yahoo Finance daily volume bars read by Lyra.',
    how: 'The latest bar volume divided by the average of the last 20 daily bars. During an open session that bar is partial, so the ratio can understate a full day.',
    age: 'The data time is when Lyra read the available daily bars; the current session can still be forming.',
  },
  A11: {
    source: 'Yahoo Finance daily lows and closing prices read by Lyra.',
    how: 'The closing price as a percentage above the lowest low of the last 60 daily bars.',
    age: 'The data time is when Lyra read the available daily bars; the distance changes with price.',
  },
  A12: {
    source: 'Yahoo Finance daily closing prices read by Lyra.',
    how: 'The close compared with simple averages of the last 20, 50 and 200 daily closes, shown as signed percentages.',
    age: 'The data time is when Lyra read the available daily bars; these averages change as bars arrive.',
  },
  A25: {
    source: 'Lyra setup scores calculated from Yahoo Finance daily price and volume bars.',
    how: 'The current score minus the score at the previous daily bar, in points. A missing previous score is displayed as zero change.',
    age: 'The data time is when Lyra read the daily bars used for this calculation.',
  },
};

export const STORED_HOURLY_RSI_SOURCE: FigureSourceText = {
  source: 'Lyra’s stored hourly market bars. The provider and read time were not stored with this RSI.',
  how: 'Wilder RSI uses the hourly closing prices from the last scanner run. The change compares adjacent hourly bars.',
  age: 'The candle time is the bar opening time, so it is not a source read time.',
};

export const STORED_HOURLY_MACD_SOURCE: FigureSourceText = {
  source: 'Lyra’s stored hourly market bars. The original provider and read time were not stored with this MACD figure.',
  how: 'The MACD histogram uses 12- and 26-bar moving averages and a 9-bar signal line on hourly closes. The change compares adjacent hourly bars.',
  age: 'The candle time is the bar opening time, not a source read time.',
};

export type SignalFigureId = 'A10' | 'A11' | 'A12' | 'A25';

export const STORED_HOURLY_SIGNAL_SOURCES: Record<SignalFigureId, FigureSourceText> = {
  A10: {
    source: 'Lyra’s saved hourly market bars. The original provider and read time were not stored with this volume ratio.',
    how: 'The saved hourly bar volume divided by the average of the last 20 hourly bars.',
    age: 'The saved candle time is the bar opening time, not a source read time.',
  },
  A11: {
    source: 'Lyra’s saved hourly market bars. The original provider and read time were not stored with this low-distance figure.',
    how: 'The saved close as a percentage above the lowest low of the last 60 hourly bars, not 60 days.',
    age: 'The saved candle time is the bar opening time, not a source read time.',
  },
  A12: {
    source: 'Lyra’s saved hourly market bars. The original provider and read time were not stored with these averages.',
    how: 'The saved close compared with simple averages of the last 20, 50 and 200 hourly closes.',
    age: 'The saved candle time is the bar opening time, not a source read time.',
  },
  A25: {
    source: 'Lyra’s saved scanner scores from hourly market bars. The original provider and read time were not stored with this change.',
    how: 'The current saved score minus the previous saved scan score, in points. Scans may be more than an hour apart; a missing earlier score can be displayed as zero change.',
    age: 'The saved candle time is the bar opening time, not a source read time.',
  },
};

export function figureSourceText(id: string): FigureSourceText | null {
  return FIGURE_SOURCES[id] ?? null;
}

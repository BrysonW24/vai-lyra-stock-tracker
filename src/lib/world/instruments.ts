/**
 * The world board - every instrument Lyra reads to say how markets moved outside the scanned US
 * technology list: the regional indices of Asia, Europe, the US and Australia, the technology
 * leaders of each region, the sector funds that show a technology or small-cap move, the US index
 * futures that show how New York is set before it opens, and the macro gauges (volatility, the US
 * 10-year yield, the Australian dollar, gold, oil, bitcoin).
 *
 * The list itself lives in contracts/world/instruments.json, which the workers read too
 * (workers/world_sessions records each completed session), so the app and the jobs cannot disagree.
 *
 * This is data, not opinion: the list says what is read, never what to buy. Adding a name there is
 * the whole change - the snapshot, the read, the chat and the recording job all take it from the file.
 */

import contract from '../../../contracts/world/instruments.json';

export type WorldRegion = 'asia' | 'europe' | 'us' | 'australia' | 'macro';

export type InstrumentKind = 'index' | 'stock' | 'fund' | 'future' | 'rate' | 'fx' | 'commodity' | 'crypto' | 'volatility';

export type Continent = 'australia' | 'americas' | 'europe' | 'asia';

export interface WorldInstrument {
  /** Yahoo symbol. */
  symbol: string;
  /** The name a reader knows it by. */
  label: string;
  region: WorldRegion;
  /** The country or market it trades for, for the read's wording. */
  market: string;
  kind: InstrumentKind;
  /** On every index: where it sits in a table split by continent. */
  continent?: Continent;
  /** One of the (at most two) indices a short table shows for its continent. */
  featured?: boolean;
  /** A technology bellwether or technology index - counted in its region's tech pulse. */
  tech?: boolean;
  /** Small companies - the small-cap line of the read. */
  smallCap?: boolean;
  /** What people type when they ask about it (matched case-insensitively). */
  aliases?: readonly string[];
  /** Its row in the contract's `markets`; null or absent = trades round the clock. */
  exchange?: string | null;
  /** Ids from the contract's `themes`. */
  themes?: readonly string[];
  /** Counted in its theme and answered about, but not on the regional board or in the tech pulse. */
  themeOnly?: boolean;
  /**
   * Kept for one table or page alone: an index for the continent table, or a commodity future for the
   * Commodities page. Read and recorded, off the regional board and the circle's reads, in no theme.
   */
  offBoard?: boolean;
}

/** Recorded and answered about, but not on the regional board: theme names and table-only indices. */
export const isOffBoard = (instrument: WorldInstrument): boolean => Boolean(instrument.themeOnly || instrument.offBoard);

export const WORLD_INSTRUMENTS: readonly WorldInstrument[] = contract.instruments as WorldInstrument[];

/** The regional board: every instrument that is not there only for a theme or the continent table. */
export const BOARD_INSTRUMENTS: readonly WorldInstrument[] = WORLD_INSTRUMENTS.filter((instrument) => !isOffBoard(instrument));

/** Theme id -> the name a reader sees, in the order they are listed. */
export const WORLD_THEMES: Readonly<Record<string, string>> = contract.themes;

/**
 * A theme's shorter name, for a place too narrow for its full one (a tile a third of a phone wide). By theme, beside
 * the full names above, so every screen that needs the short one says the same word.
 */
export const WORLD_THEME_SHORT: Readonly<Record<string, string>> = { cybersecurity: 'Cyber' };

/** A theme's label as a narrow place writes it: its shorter name when it has one, otherwise the label itself. */
export function shortThemeLabel(label: string): string {
  const theme = Object.keys(WORLD_THEMES).find((id) => WORLD_THEMES[id] === label);
  return (theme && WORLD_THEME_SHORT[theme]) || label;
}

export const REGION_LABEL: Record<WorldRegion, string> = {
  asia: 'Asia',
  europe: 'Europe',
  us: 'United States',
  australia: 'Australia',
  macro: 'Macro',
};

/** The reading order of a world read: the day begins in Asia. */
export const REGION_ORDER: readonly WorldRegion[] = ['asia', 'europe', 'us', 'australia', 'macro'];

/**
 * Theme-only tickers that are also everyday words ("will it be", "on the day", "the net effect").
 * Typed bare they are words; written with a $ they are tickers. The company's name always matches.
 */
const WORD_SYMBOLS: ReadonlySet<string> = new Set(['ANT', 'BE', 'MOD', 'MP', 'NET', 'ON', 'PONY', 'SAIL']);

/** The instruments a reader means by a word they typed ("how is korea", "tsmc", "semis"). */
export function instrumentsMentioned(text: string): WorldInstrument[] {
  // The Toronto index carries S&P's name: typed in full it is not the S&P 500.
  const lower = ` ${text.toLowerCase().replace(/s&p\s*\/?\s*tsx/g, 'tsx').replace(/[^a-z0-9&.\- ]+/g, ' ')} `;
  // The theme names include words like Meta, Intel and Eaton, so they match whole words only.
  const words = lower.replace(/\.(?= )/g, ' ').replace(/ +/g, ' ');
  return WORLD_INSTRUMENTS.filter((instrument) =>
    instrument.themeOnly
      ? [instrument.label, WORD_SYMBOLS.has(instrument.symbol) ? '' : instrument.symbol].some((name) => name.length >= 2 && words.includes(` ${name.toLowerCase()} `)) ||
        (WORD_SYMBOLS.has(instrument.symbol) && new RegExp(`\\$${instrument.symbol}(?![a-z0-9])`, 'i').test(text))
      : [instrument.label.toLowerCase(), instrument.symbol.toLowerCase(), ...(instrument.aliases ?? [])].some((alias) => {
      const needle = alias.toLowerCase();
      return needle.length >= 2 && lower.includes(` ${needle} `.replace(/\s+/g, ' ')) ? true : needle.length >= 4 && lower.includes(needle);
    }),
  );
}

/**
 * The market story (row 527): one short account of the day - what moved, why, how it touches the
 * reader's names, what is next. Every sentence is a stored FACT built by code from stored data; a
 * model never supplies a fact. A fact carries its origin, so every line can show where it came from.
 */
export type FactKind = 'index_move' | 'regime' | 'cross_asset' | 'name_move' | 'name_read' | 'catalyst' | 'macro_release' | 'headline' | 'crossover' | 'world_event';

export type Beat = 'moved' | 'why' | 'agree' | 'yours' | 'next';

export const BEATS: readonly Beat[] = ['moved', 'why', 'agree', 'yours', 'next'];

export interface FactSource {
  /** Outlet or Lyra page name: "Reuters", "Lyra scan". */
  name: string;
  /** A web link, or an in-app path for Lyra's own pages. Null only for a fact with no page to open. */
  url: string | null;
  /** When Lyra read this source, and when its page was published. Each only where it is stored. */
  readAt?: string;
  publishedAt?: string;
}

export interface Fact {
  /** Stable for the same underlying data, so a story can be re-rendered and compared. */
  id: string;
  kind: FactKind;
  beat: Beat;
  /** The sentence, rendered from `values` by a fixed template. Times are in the reader's zone. */
  text: string;
  values: Record<string, string | number>;
  /**
   * ISO instant Lyra read the fact; empty when no read time is stored. Never the day of an event to come
   * (that is `values.date`) and never when an article was published (that is `source.publishedAt`).
   */
  observedAt: string;
  source: FactSource;
  /** Tickers this fact is about, upper case. */
  symbols: string[];
  /** For headline and macro_release facts: the outlet's own words, kept for quoting. */
  quote?: string;
  /** Further links behind this fact beyond `source` (a crossover has one per source). */
  moreSources?: FactSource[];
}

export interface StoryBeat {
  beat: Beat;
  facts: Fact[];
  /** Said in place of facts when there are none - never a guess. */
  emptyNote: string;
}

export interface Story {
  generatedAt: string;
  timeZone: string;
  beats: StoryBeat[];
  /** Distinct sources the facts drew on, each with its link. */
  sources: FactSource[];
  sourceCount: number;
  /** Gaps in what was read (a day of news that failed, a day cut at the limit). Empty when nothing is missing. */
  notes: string[];
  /** True when at least two beats have facts; otherwise the story says what is missing and tells nothing. */
  enough: boolean;
}

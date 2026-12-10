/**
 * The same checked briefing, cut for one reader: the items that touch their holdings first, then
 * the rest. This is the app-side copy of the worker's `personalise`
 * (workers/stock_scanner/briefing_subscribers.py) - the function that reorders every subscriber's
 * Telegram or email copy - so a reader sees the same order on the device as in their inbox. The two
 * are pinned together by contracts/updates/personalise-vector.json, read by both test suites.
 *
 * It runs on the device, from the book kept there: nothing about the reader leaves the browser,
 * and no model is involved - it is a sort and a sentence.
 */
import type { CapTier } from '@/lib/preferences/profile';
import { BRIEFING_DESK_STYLE, BRIEFING_THEME_STYLE, BRIEFING_THEMES, STANDING_DESKS, type BriefingItem, type StandingDesk } from '@/lib/briefing';

export const HOLDINGS_TOPIC = 'holdings';

export interface Reader {
  /** Symbols the reader holds or watches, upper case. */
  holdings: string[];
  /** Theme ids, standing desks and/or HOLDINGS_TOPIC, in the reader's order. */
  topics: string[];
  /**
   * Company sizes the reader chose, and the size of a symbol (null when unknown). Both are needed;
   * with either missing the order is exactly the order without them. Items about a company of a
   * chosen size come first inside their group - nothing is added, dropped or invented.
   */
  capTiers?: readonly CapTier[];
  sizeOf?: (symbol: string) => CapTier | null;
}

export interface PersonalBriefing {
  holdingsItems: BriefingItem[];
  topicItems: BriefingItem[];
  /** The reader's symbols that tonight's items touch, sorted. */
  matched: string[];
  /** How many shown items are about a company of a size the reader chose; 0 when none were chosen. */
  sizeMatched: number;
  /** One sentence on what the cut did, for the top of the briefing. */
  note: string;
  themesFirst: string[];
  desks: StandingDesk[];
}

const THEME_IDS = new Set<string>(BRIEFING_THEMES);
const DESK_IDS = new Set<string>(STANDING_DESKS);

const topicLabel = (topic: string): string =>
  THEME_IDS.has(topic) ? BRIEFING_THEME_STYLE[topic as keyof typeof BRIEFING_THEME_STYLE].label : BRIEFING_DESK_STYLE[topic as StandingDesk].label;

/** The symbols an item is about: the scanned symbols it names, plus its own ticker. */
export function itemSymbols(item: BriefingItem): Set<string> {
  const symbols = new Set(item.lyraSymbols.filter(Boolean).map((symbol) => symbol.toUpperCase()));
  if (item.ticker) symbols.add(item.ticker.toUpperCase());
  return symbols;
}

const intersects = (a: Set<string>, b: Set<string>): string[] => [...a].filter((value) => b.has(value));

export function personalise(items: BriefingItem[], reader: Reader): PersonalBriefing {
  const holdings = new Set(reader.holdings.map((symbol) => symbol.toUpperCase()));
  const chosen = new Set(reader.capTiers ?? []);
  const sizeOf = reader.sizeOf;
  const sizeWanted = (item: BriefingItem): boolean =>
    chosen.size > 0 && sizeOf !== undefined && [...itemSymbols(item)].some((symbol) => {
      const tier = sizeOf(symbol);
      return tier !== null && chosen.has(tier);
    });
  // A stable sort: the chosen sizes move up, everything else keeps its place.
  const bySize = (list: BriefingItem[]): BriefingItem[] => (chosen.size > 0 && sizeOf ? [...list].sort((a, b) => Number(sizeWanted(b)) - Number(sizeWanted(a))) : list);
  const hits = bySize(items.filter((item) => intersects(itemSymbols(item), holdings).length > 0));
  const rest = bySize(items.filter((item) => !hits.includes(item)));
  const sizeMatched = chosen.size > 0 && sizeOf ? items.filter(sizeWanted).length : 0;
  const themes = reader.topics.filter((topic) => THEME_IDS.has(topic));
  const desks = reader.topics.filter((topic): topic is StandingDesk => DESK_IDS.has(topic));
  const holdingsOnly = reader.topics.includes(HOLDINGS_TOPIC) && themes.length === 0 && desks.length === 0 && holdings.size > 0;
  const matched = [...new Set(hits.flatMap((item) => intersects(itemSymbols(item), holdings)))].sort();

  const parts: string[] = [];
  if (holdings.size > 0 && hits.length > 0) {
    parts.push(`${hits.length} item${hits.length !== 1 ? 's' : ''} touch${hits.length === 1 ? 'es' : ''} your holdings (${matched.join(', ')})`);
  } else if (holdings.size > 0) {
    parts.push(`nothing tonight touches your holdings (${reader.holdings.join(', ')})`);
  }
  if (holdingsOnly) {
    if (rest.length > 0) parts.push(`${rest.length} other item${rest.length !== 1 ? 's' : ''} left out as you asked`);
  } else if (themes.length > 0 || desks.length > 0) {
    const inTopics = rest.filter((item) => themes.includes(item.theme) || (desks as string[]).includes(item.desk)).length;
    const labels = [...themes, ...desks].map(topicLabel).join(', ');
    parts.push(inTopics > 0 ? `${inTopics} in your topics (${labels})` : `nothing in your topics (${labels}) tonight; the rest follows`);
  }
  if (sizeMatched > 0) parts.push(`${sizeMatched} item${sizeMatched !== 1 ? 's' : ''} about the company sizes you chose, first in their group`);
  const note = parts.length > 0 ? `${parts.join('; ')}.` : "Tonight's items, checked against their original sources.";
  return {
    holdingsItems: hits,
    topicItems: holdingsOnly ? [] : rest,
    matched,
    sizeMatched,
    note: note.charAt(0).toUpperCase() + note.slice(1),
    themesFirst: themes,
    desks: holdingsOnly ? [] : desks.length > 0 ? desks : [...STANDING_DESKS],
  };
}

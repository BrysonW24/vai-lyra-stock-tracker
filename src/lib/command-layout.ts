/**
 * Home layout state. Home is one screen for everyone, made of widgets: the page builds every
 * widget in its default order, and this module owns their plain names, which ones are on before
 * the reader has chosen, and the choices saved on the device (order, on or off).
 */
export interface CommandLayoutState {
  order: string[];
  hidden: string[];
}

export const COMMAND_LAYOUT_KEY = 'lyra.commandLayout.v2';
/** The key the old Full view saved under. Read once, so a reader's own order is carried over. */
export const LEGACY_COMMAND_LAYOUT_KEY = 'lyra.commandLayout.v1';

export type HomeWidgetGroup = 'markets' | 'money' | 'setups';

export const HOME_WIDGET_GROUPS: { id: HomeWidgetGroup; title: string }[] = [
  { id: 'markets', title: 'Markets and news' },
  { id: 'money', title: 'Your money' },
  { id: 'setups', title: 'Setups and extras' },
];

export interface HomeWidgetMeta {
  /** The name a reader sees in Customise. Plain words, never a builder's name. */
  label: string;
  /** A few words under the name in the add list, where home-customise.html draws them. */
  hint?: string;
  group: HomeWidgetGroup;
  /** On before the reader has chosen. 'australia' is on only for a reader in Australia. */
  on?: true | 'australia';
  /** Spans both columns on a wide screen (tapes and the wide boards). */
  wide?: boolean;
  /** The stack it sits in on a wide screen, as revision 3's laptop frame places it. Others go to the shorter stack. */
  side?: 'left' | 'right';
}

/**
 * Every widget, in the order Customise lists them to add (home-customise.html): the ones on by default
 * first, then the rest as each group draws them. The order on Home itself is the page's.
 */
export const HOME_WIDGETS: Record<string, HomeWidgetMeta> = {
  'markets-tape': { label: 'Markets tape', group: 'markets', on: true, wide: true },
  'market-map': { label: 'Market map', hint: 'By sector', group: 'markets', on: true, wide: true },
  book: { label: 'Your portfolio', group: 'money', on: true, side: 'left' },
  'needs-you': { label: 'Next for you', group: 'money', on: true, side: 'left' },
  moved: { label: 'What moved your portfolio', group: 'money', on: true, side: 'left' },
  watching: { label: 'Names you watch', group: 'money', on: true, side: 'right' },
  // On the left since 25 Dec: with it on the right that stack ran about 650px past the other on a laptop.
  telegram: { label: 'Lyra on Telegram', group: 'money', on: true, side: 'left' },
  setups: { label: 'Ones to watch', group: 'setups', on: true, side: 'left' },
  world: { label: 'Markets', hint: 'By region', group: 'markets', on: true },
  movers: { label: 'Biggest moves', group: 'markets', on: true, side: 'right' },
  'themes-week': { label: 'Themes this week', group: 'markets', on: true, wide: true },
  'news-tape': { label: 'News tape', group: 'markets', on: true, wide: true },
  'coming-up': { label: 'Coming up', group: 'markets', on: true, side: 'left' },
  'new-this-week': { label: 'New this week', group: 'markets', on: true, side: 'right' },
  alerts: { label: 'Your alerts', group: 'money', on: true, side: 'left' },
  'au-tape': { label: 'Australia tape', group: 'markets', on: 'australia', wide: true },

  'evening-briefing': { label: 'Evening briefing', group: 'markets' },
  'market-story': { label: "Today's market story", group: 'markets' },
  economy: { label: "Australia's economy", group: 'markets' },
  countdown: { label: 'Countdown to big dates', group: 'markets', wide: true },
  government: { label: 'Government money and themes', group: 'markets' },
  'daily-brief': { label: 'Daily brief', group: 'markets', wide: true },

  'goal-cockpit': { label: 'Your goal and cash', group: 'money', wide: true },
  holdings: { label: 'Your holdings in depth', hint: 'Trend and spread', group: 'money', wide: true },
  watchlist: { label: 'Names near your price levels', group: 'money', wide: true },
  'next-best': { label: 'What to check next', group: 'money', wide: true },

  scores: { label: 'Scores at a glance', group: 'setups', wide: true },
  signals: { label: 'Recent setup changes', group: 'setups', wide: true },
  catalysts: { label: 'Events that could move a name', group: 'setups', wide: true },
  insight: { label: 'Tip of the day', group: 'setups', wide: true },
  'paper-bot': { label: 'Practice trading', group: 'setups', wide: true },
  setup: { label: 'Finish setting up', group: 'setups' },
  prime: { label: 'Prime setups', group: 'setups', wide: true },
  'ai-offer': { label: 'Ask Lyra', group: 'setups', wide: true },
  'date-weather': { label: 'Date and weather', group: 'setups' },
};

const LISTED = new Map(Object.keys(HOME_WIDGETS).map((id, at) => [id, at]));

/** Widget ids in the order Customise lists them to add. One this module does not know goes last. */
export function inListOrder(ids: string[]): string[] {
  const at = (id: string) => LISTED.get(id) ?? LISTED.size;
  return [...ids].sort((a, b) => at(a) - at(b));
}

/** The four strips the old layout kept under one "context" entry. Each is its own widget now. */
const LEGACY_CONTEXT_PARTS = ['markets-tape', 'au-tape', 'news-tape', 'insight'];

/** The three boards one holdings card replaced (Lyra-comms, 17 Dec): in depth, by size, at a glance. */
export const OLD_HOLDINGS_PARTS = ['charts', 'portfolio-exposure', 'runners'];
export const HOLDINGS_WIDGET = 'holdings';

/** The three boards one Scores card replaced (Lyra-comms, 18 Dec): the counts strip, the short list and the strongest table. */
export const OLD_SCORES_PARTS = ['metrics', 'compact-feed', 'strongest'];
export const SCORES_WIDGET = 'scores';

/** The three cards one government card replaced (home-widgets-markets.html): the awards, the backed companies, the themes. */
export const OLD_GOVERNMENT_PARTS = ['awards', 'gov-caps', 'themes'];
export const GOVERNMENT_WIDGET = 'government';

export interface HomeStacks {
  /** One or two narrow widgets that lead Home, ahead of the first wide one: side by side on a laptop. */
  lead: string[];
  top: string[];
  left: string[];
  right: string[];
  bottom: string[];
}

/**
 * Home on a wide screen, as revision 3's laptop frame draws it: one or two narrow widgets that lead
 * the page share the first row, then the wide widgets that come before any other narrow one across the top, then two stacks side by side, then the other wide widgets across
 * the foot. A narrow widget sits in its own stack, or in the shorter one if it has none. A widget
 * this module does not know is treated as wide, as the one-column grid treats it.
 */
export function homeStacks(shown: string[]): HomeStacks {
  const isWide = (id: string) => !HOME_WIDGETS[id] || Boolean(HOME_WIDGETS[id].wide);
  // Your book and Needs you come before the Markets tape. They share the first row, so the tape that
  // follows them still runs across under it instead of dropping to the foot of the page.
  const firstWide = shown.findIndex(isWide);
  // Ones to watch is third, ahead of the tapes (25 Dec). With one narrow card between the first two and the first wide
  // one, the first row is still those two: the third waits until the wide cards after it are across the top, then heads
  // its stack. Without this the tapes would follow a narrow card and drop to the foot of the page.
  const lead = firstWide === 1 || firstWide === 2 ? shown.slice(0, firstWide) : firstWide === 3 ? shown.slice(0, 2) : [];
  let after = shown.slice(lead.length);
  if (firstWide === 3) {
    const [held, ...others] = after;
    const narrowAt = others.findIndex((id) => !isWide(id));
    const at = narrowAt === -1 ? others.length : narrowAt;
    after = [...others.slice(0, at), held!, ...others.slice(at)];
  }
  const stacks: HomeStacks = { lead, top: [], left: [], right: [], bottom: [] };
  for (const id of after) {
    const meta = HOME_WIDGETS[id];
    if (!meta || meta.wide) {
      const narrowSeen = stacks.left.length + stacks.right.length > 0;
      (narrowSeen ? stacks.bottom : stacks.top).push(id);
      continue;
    }
    stacks[meta.side ?? (stacks.left.length <= stacks.right.length ? 'left' : 'right')].push(id);
  }
  return stacks;
}

/**
 * The third card where the first row is the two before it, and null where nothing is held back. Until the app has started,
 * a laptop it has not drawn for before gets the cards in one run of rows, with no stacks to hold that card. Next for you can
 * draw nothing there, so this card would slip in beside Your portfolio, halve it, and widen it again a moment later.
 */
export function heldFromFirstRow(shown: string[]): string | null {
  const { lead } = homeStacks(shown);
  const third = shown[lead.length];
  return lead.length === 2 && third && HOME_WIDGETS[third] && !HOME_WIDGETS[third].wide ? third : null;
}

/** Lyra's half-width cards two by two, each beside one of about its own height. */
const HOME_PAIRS: readonly (readonly string[])[] = [['book', 'needs-you'], ['watching', 'coming-up'], ['telegram', 'alerts'], ['setups', 'movers']];
/** Two of these left without a partner share a row. The others are too tall to sit beside a short card. */
const SHORT_CARDS = [...HOME_PAIRS[1]!, ...HOME_PAIRS[2]!];

/** The rows for `cards`, in the order of each row's first card. A card with no partner has a row to itself. */
function homePairs(cards: string[]): string[][] {
  const rows: string[][] = [];
  for (const id of cards) {
    const partners = HOME_PAIRS.find((pair) => pair.includes(id)) ?? [id];
    const row = rows.find(([first]) => partners.includes(first!));
    if (row) row.push(id);
    else rows.push([id]);
  }
  const single = rows.filter((row) => row.length === 1 && SHORT_CARDS.includes(row[0]!));
  for (let at = 0; at + 1 < single.length; at += 2) single[at]!.push(...single[at + 1]!.splice(0));
  return rows.filter((row) => row.length > 0);
}

export interface WideHome {
  stacks: HomeStacks;
  /** Rows drawn where the two stacks would be. Both stacks are then empty. */
  pairs: string[][];
  rest: string[];
}

/**
 * Home on a wide screen for any set of cards. The cards that still stand in Lyra's order, from the top, keep her two
 * stacks while every half-width card of hers is among them. The stacks are only level with all of them there, so with
 * one off, or with Your book in a stack (the Markets tape is off), those cards are in rows of two instead, and a card
 * with nothing beside it takes its row. Whatever follows them (cards added in Customise, or moved) is drawn after them, in
 * the reader's own order. Null when a moved card leaves no stacks to keep: all of Home is then in the reader's order.
 */
export function stacksThenRest(shown: string[], known: string[]): WideHome | null {
  const outOfOrder = shown.findIndex((id, at) => !HOME_WIDGETS[id]?.on || (at > 0 && known.indexOf(id) < known.indexOf(shown[at - 1])));
  const end = outOfOrder === -1 ? shown.length : outOfOrder;
  const lyras = shown.slice(0, end);
  const rest = shown.slice(end);
  const stacks = homeStacks(lyras);
  const opensOnBook = !stacks.lead.length && !stacks.top.length && stacks.left[0] === 'book';
  const canStack = stacks.left.length > 0 && stacks.right.length > 0 && !opensOnBook;
  const hasAll = HOME_PAIRS.flat().every((id) => !known.includes(id) || lyras.includes(id));
  if (canStack && hasAll) return { stacks, pairs: [], rest };
  if (!canStack && rest.some((id) => HOME_WIDGETS[id]?.on)) return null;
  const inStacks = lyras.filter((id) => stacks.left.includes(id) || stacks.right.includes(id));
  return inStacks.length ? { stacks: { ...stacks, left: [], right: [] }, pairs: homePairs(inStacks), rest } : null;
}

export function widgetLabel(id: string): string {
  return HOME_WIDGETS[id]?.label ?? id;
}

/** A reader whose device clock is set to an Australian zone. Device only: nothing is sent. */
export function isAustralianReader(): boolean {
  try {
    return (Intl.DateTimeFormat().resolvedOptions().timeZone ?? '').startsWith('Australia/');
  } catch {
    return false;
  }
}

function offByDefault(id: string, australia: boolean): boolean {
  const meta = HOME_WIDGETS[id];
  // A widget this module does not know is shown: a new card is never silently lost.
  if (!meta) return false;
  if (meta.on === true) return false;
  return !(meta.on === 'australia' && australia);
}

/**
 * Merge a saved id order with the known sections: keep the saved order for ids that
 * still exist, append any new sections (in their default position), drop unknown ids.
 */
export function resolveOrder(saved: string[] | null | undefined, known: string[]): string[] {
  if (!saved || saved.length === 0) return [...known];
  const knownSet = new Set(known);
  // Dedupe as we go so a corrupted saved layout with a repeated id can never render a card twice.
  const ordered: string[] = [];
  const seen = new Set<string>();
  for (const id of saved) {
    if (knownSet.has(id) && !seen.has(id)) {
      ordered.push(id);
      seen.add(id);
    }
  }
  for (const id of known) if (!seen.has(id)) ordered.push(id);
  return ordered;
}

/**
 * The layout before the reader has chosen. With no second argument it is the same on the server
 * and on first paint; the Australia tape joins after mount for a reader in Australia.
 */
export function defaultLayout(known: string[], australia = false, /** Cards that are on for this reader, such as the goal card once they have a goal. */ alsoOn: readonly string[] = []): CommandLayoutState {
  return { order: [...known], hidden: known.filter((id) => offByDefault(id, australia) && !alsoOn.includes(id)) };
}

export interface SavedLayout {
  order?: string[];
  hidden?: string[];
  /** Every widget that existed when this was saved, so one added later starts in its default state. */
  seen?: string[];
  /** Set on every save since Home began with Your book (24 Dec 2026): this order is the reader's own choice, whatever it is. */
  bookFirst?: true;
}

/**
 * Lyra's order of Home as it stood on 23 Dec 2026, the day before Home began with Your book: written
 * down, not worked out from today's order, so it still names the old default after any later card moves.
 */
export const OLD_DEFAULT_ORDER: readonly string[] = [
  'markets-tape', 'book', 'needs-you', 'watching', 'telegram', 'setups', 'movers', 'news-tape', 'coming-up', 'alerts', 'au-tape',
  'goal-cockpit', 'scores', 'paper-bot', 'ai-offer', 'insight', 'date-weather', 'daily-brief', 'market-story', 'world', 'economy',
  'next-best', 'prime', 'countdown', 'evening-briefing', 'holdings', 'signals', 'catalysts', 'watchlist', 'government', 'setup',
];
/** The cards that were on Home by default that day. The Australia tape was on for a reader in Australia only, so it may be either. */
const OLD_DEFAULT_ON: readonly string[] = ['markets-tape', 'book', 'needs-you', 'watching', 'telegram', 'setups', 'movers', 'news-tape', 'coming-up', 'alerts'];

/**
 * True when a saved layout is Lyra's old default and nothing else: the cards in the order of 23 Dec
 * 2026 (the Markets tape ahead of Your book), and the same cards on. Customise used to save the layout
 * as it stood, so this is what a reader has who opened it and moved nothing. It is not a choice
 * anyone made, so Home gives Lyra's order. A layout saved since Home began with Your book carries
 * `bookFirst` and is always the reader's own, this order included; one swap away is kept too.
 * `known` is the cards Home has now: one since retired is passed over, and one added since is not a choice.
 */
export function isOldDefault(saved: SavedLayout, known: readonly string[]): boolean {
  if (saved.bookFirst) return false;
  const has = new Set(known);
  const was = new Set(OLD_DEFAULT_ORDER);
  const order = (saved.order ?? []).filter((id, index, all) => has.has(id) && was.has(id) && all.indexOf(id) === index);
  if (!order.includes('markets-tape') || !order.includes('book')) return false;
  const had = new Set(order);
  if (order.join('|') !== OLD_DEFAULT_ORDER.filter((id) => had.has(id)).join('|')) return false;
  const seen = new Set(saved.seen ?? saved.order ?? []);
  const off = new Set(saved.hidden ?? []);
  const on = new Set(order.filter((id) => seen.has(id) && !off.has(id) && id !== 'au-tape'));
  const wasOn = OLD_DEFAULT_ON.filter((id) => had.has(id));
  return on.size === wasOn.length && wasOn.every((id) => on.has(id));
}

function expandLegacy(ids: string[] | undefined): string[] {
  return (ids ?? []).flatMap((id) => (id === 'context' ? LEGACY_CONTEXT_PARTS : [id]));
}

/**
 * A layout saved with several old boards, read as the one card that replaced them. If any of them was on
 * Home, the card is on once, where the first of those sat; if the reader had all of them off, it stays
 * off. Everything else keeps its order. This only reads: the saved layout is rewritten when the reader
 * next changes something, so opening Home alone never alters it.
 */
export function mergeOldParts(saved: SavedLayout, oldIds: readonly string[], newId: string): SavedLayout {
  const order = saved.order ?? [];
  const seen = saved.seen ?? order;
  const isOld = (id: string) => oldIds.includes(id);
  if (!order.some(isOld) && !seen.some(isOld)) return saved;
  const hidden = new Set(saved.hidden ?? []);
  // On Home: in the saved order and not hidden. An old board the layout never saw took its default, off.
  const shownOld = order.filter((id) => isOld(id) && seen.includes(id) && !hidden.has(id));
  // A layout that already holds the new card keeps the card's own place and state.
  const hasCard = order.includes(newId);
  const anchor = hasCard ? null : shownOld[0] ?? order.find(isOld) ?? null;
  const nextOrder = order.flatMap((id) => (id === anchor ? [newId] : isOld(id) ? [] : [id]));
  const nextHidden = (saved.hidden ?? []).filter((id) => !isOld(id) && (hasCard || id !== newId));
  if (!hasCard && shownOld.length === 0) nextHidden.push(newId);
  const nextSeen = [...seen.filter((id) => !isOld(id) && id !== newId), newId];
  return { ...saved, order: nextOrder, hidden: nextHidden, seen: nextSeen };
}

/** The three old holdings boards, read as the one holdings card. */
export function mergeOldHoldings(saved: SavedLayout): SavedLayout {
  return mergeOldParts(saved, OLD_HOLDINGS_PARTS, HOLDINGS_WIDGET);
}

function readSaved(): SavedLayout | null {
  const raw = window.localStorage.getItem(COMMAND_LAYOUT_KEY);
  if (raw) return JSON.parse(raw) as SavedLayout;
  const legacy = window.localStorage.getItem(LEGACY_COMMAND_LAYOUT_KEY);
  if (!legacy) return null;
  const old = JSON.parse(legacy) as SavedLayout;
  const order = expandLegacy(old.order);
  return { order, hidden: expandLegacy(old.hidden), seen: order };
}

/** `alsoOn` changes the default only: a layout the reader saved is their choice and is read as it was saved. */
export function loadCommandLayout(known: string[], australia = false, alsoOn: readonly string[] = []): CommandLayoutState {
  const base = defaultLayout(known, australia, alsoOn);
  try {
    const read = readSaved();
    if (!read) return base;
    const scored = mergeOldParts(mergeOldHoldings(read), OLD_SCORES_PARTS, SCORES_WIDGET);
    const saved = mergeOldParts(scored, OLD_GOVERNMENT_PARTS, GOVERNMENT_WIDGET);
    if (isOldDefault(saved, known)) {
      // The Australia tape stays as it was saved: its switch may be the one choice the reader made.
      const had = saved.seen ?? saved.order ?? [];
      if (!known.includes('au-tape') || !had.includes('au-tape')) return base;
      const off = (saved.hidden ?? []).includes('au-tape');
      return { order: base.order, hidden: [...base.hidden.filter((id) => id !== 'au-tape'), ...(off ? ['au-tape'] : [])] };
    }
    const seen = new Set(saved.seen ?? saved.order ?? []);
    const hidden = new Set((saved.hidden ?? []).filter((id) => known.includes(id)));
    // A widget added since the reader last saved takes its default state, on or off.
    for (const id of base.hidden) if (!seen.has(id)) hidden.add(id);
    return { order: resolveOrder(saved.order, known), hidden: known.filter((id) => hidden.has(id)) };
  } catch {
    return base;
  }
}

export function saveCommandLayout(state: CommandLayoutState): void {
  try {
    const saved: SavedLayout = { order: state.order, hidden: state.hidden, seen: state.order, bookFirst: true };
    window.localStorage.setItem(COMMAND_LAYOUT_KEY, JSON.stringify(saved));
  } catch {
    /* ignore */
  }
}

/** Reset clears the reader's choices, the carried-over old one included. */
export function clearCommandLayout(): void {
  try {
    window.localStorage.removeItem(COMMAND_LAYOUT_KEY);
    window.localStorage.removeItem(LEGACY_COMMAND_LAYOUT_KEY);
  } catch {
    /* ignore */
  }
}

/** Swap a shown widget with the shown one before (-1) or after (1) it, leaving hidden ones where they are. */
export function moveShown(state: CommandLayoutState, id: string, dir: -1 | 1): CommandLayoutState {
  const hidden = new Set(state.hidden);
  const shown = state.order.filter((x) => !hidden.has(x));
  const at = shown.indexOf(id);
  const other = shown[at + dir];
  if (at < 0 || !other) return state;
  const order = [...state.order];
  const i = order.indexOf(id);
  const j = order.indexOf(other);
  [order[i], order[j]] = [order[j], order[i]];
  return { ...state, order };
}

/** Turn a widget on, at the foot of Home. */
export function addWidget(state: CommandLayoutState, id: string): CommandLayoutState {
  return { order: [...state.order.filter((x) => x !== id), id], hidden: state.hidden.filter((x) => x !== id) };
}

/** Turn a widget off. It stays in the add list. */
export function removeWidget(state: CommandLayoutState, id: string): CommandLayoutState {
  return state.hidden.includes(id) ? state : { ...state, hidden: [...state.hidden, id] };
}

/**
 * The shape of one theme's facts: the ten-part theme page draws any theme from a file of this shape
 * (cybersecurity-third-2026-12-25.html). Every fact names where it came from in `from`, and `from` only
 * takes a name listed in the file's own `sources`, so a fact with no source does not compile.
 *
 * Nothing live goes in here: no price, no move, no "dearer than usual", no one's holdings.
 */
export interface Source {
  name: string;
  url: string;
  /** The date on the page, or the period it covers. */
  dated: string;
  /** Said when the page is not the publisher's own. */
  how?: 'reprinted' | 'news report' | 'second-hand';
}

/** Words to read: one sentence, or a list of them, each drawn on its own line. Two are never joined in one string. */
export type Said = string | readonly string[];

/** At least one source, always. */
export type From<K extends string> = readonly [K, ...K[]];

/** A colour that names a thing in a picture, in the kit's series order (1 to 8), or the quiet grey. */
export type Slot = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 'quiet';

export type FactIcon =
  | 'atom' | 'backup' | 'box' | 'broken-lock' | 'bulb' | 'calendar' | 'car' | 'chip' | 'clock' | 'cloud' | 'cog' | 'cross' | 'disc' | 'down' | 'eye' | 'factory' | 'globe' | 'landmark' | 'laptop' | 'link' | 'lock' | 'mail' | 'medical' | 'memory' | 'page' | 'pen' | 'people' | 'plus' | 'robot' | 'spark' | 'switch' | 'truck' | 'unknown' | 'up' | 'warning' | 'wave';

export type Chart =
  | { kind: 'split'; parts: readonly { name: string; share: number; icon: FactIcon; slot: Slot }[] }
  /** A row whose value is null is a figure nobody gives: an empty outline and its words, never a bar of nought. */
  | { kind: 'bars'; rows: readonly { name: string; value: number | null; text: string; slot: Slot }[] }
  | { kind: 'columns'; rows: readonly { name: string; value: number; text: string; slot: Slot }[] }
  | {
      kind: 'forecast';
      /** The years the picture runs over; everything after `drawnTo` is hatched, because nobody credible draws it. */
      years: readonly [number, number];
      drawnTo: number;
      top: number;
      /** What one step of the scale is written as: 200 is "200B". */
      unit: string;
      lines: readonly { name: string; slot: Slot; points: readonly (readonly [number, number])[] }[];
      /** One forecaster who gives a low and a high for the last year drawn, opening out from its own earlier figure. */
      range?: { name: string; slot: Slot; from: readonly [number, number]; low: number; high: number };
    }
  /** Two figures for one company: its full accounts, and its own figure, which is drawn as an outline. */
  | { kind: 'pair'; full: { value: number; name: string }; own: { value: number; name: string } }
  /** A group with its own colour is neither: a licence paid for, say, which is not a purchase. */
  | { kind: 'bubbles'; groups: readonly { name: string; finished: boolean; slot?: Slot; items: readonly { value: number; text: string; name: string }[] }[] }
  | { kind: 'squares'; count: number; across: number; each: string }
  /** Two amounts as two areas on one scale, for when one is hundreds of times the other. */
  | { kind: 'areas'; big: { value: number; name: string }; small: { value: number; name: string } }
  /** Dates companies set themselves, and what came of each. */
  | { kind: 'marks'; marks: readonly { name: string; year: string; result: 'Met' | 'Missed' | 'Not shown' | 'Changed' }[] }
  /** One dollar sold, and the dollars lost for it. */
  | { kind: 'coins'; lost: number }
  /** Two figures a company, each on its own scale. A word in place of a figure is why there is none. */
  | { kind: 'double'; heads: readonly [string, string]; rows: readonly { name: string; a: Measure; b: Measure | string }[] }
  /** Lost to the left and sold to the right of one line, on one scale. */
  | { kind: 'lost-sold'; unit: string; rows: readonly { name: string; lost: number; sold: number }[] }
  /** How many of a number are done; the rest are outlines. */
  | { kind: 'tally'; count: number; done: number; doneWords: string; restWords: string }
  /** How far prices fell, hanging from a line, in per cent. */
  | { kind: 'falls'; rows: readonly { name: string; when: string; pct: number }[] }
  | { kind: 'drawing'; drawing: 'rented-machine' }
  /** Shares of a whole as blocks: each inner list is one column, as wide as its shares add to. The names are in the rows under it. */
  | { kind: 'shares'; columns: readonly (readonly { name: string; share: number; icon: FactIcon; slot: Slot }[])[] }
  /** One figure a year. A year below the one before is orange. `soFar` is an unfinished year, drawn as an outline. */
  | { kind: 'years'; unit: string; steps: readonly number[]; rows: readonly (readonly [number, number])[]; soFar?: { year: number; value: number; note: string } }
  /** What was sold, what is forecast next, and several guesses for one later year. `older` is a firm's earlier guess, a ring. */
  | {
      kind: 'guesses';
      years: readonly [number, number];
      at: number;
      top: number;
      unit: string;
      sold: readonly (readonly [number, number])[];
      ahead: readonly (readonly [number, number])[];
      /** `short` is the name on a phone narrower than 375, where the full one would run into the scale. */
      guesses: readonly { name: string; short?: string; value: number; older?: true }[];
    }
  /** One company's same figure in two years, per $100 of sales. */
  | { kind: 'swing'; rows: readonly [{ name: string; value: number }, { name: string; value: number }] }
  /** Each year's change on the year before, in per cent, worked out from the yearly figures. */
  | { kind: 'changes'; rows: readonly (readonly [number, number])[] }
  /** Out of the same number each time: in the top five of how many funds. */
  | { kind: 'counts'; of: number; rows: readonly { name: string; count: number; slot: Slot }[] }
  /** A crowd of squares beside a few, each square the same number of things: 86 to 1. */
  | { kind: 'crowd'; many: { name: string; count: number; slot: Slot }; few: { name: string; count: number; slot: Slot }; each: string }
  /** Money by the month it went in, a line a kind. `at` is "2026-02"; `words` is where the name sits so none cover each other. */
  | {
      kind: 'timeline';
      from: string;
      to: string;
      /** The months written under it. */
      marks: readonly string[];
      lanes: readonly { name: string; slot: Slot; items: readonly { at: string; value: number; text: string; name: string; words: 'left' | 'right' | 'over' | 'under'; finished?: false }[] }[];
    }
  /** Growth in per cent against the line it must stay above. A forecast is striped. */
  | { kind: 'growth'; line: number; rows: readonly { name: string; pct: number; forecast?: true }[] }
  | { kind: 'beats'; count: number; words: string };

export interface Measure { value: number; text: string }

export interface FactRow<K extends string> {
  title: string;
  second?: Said;
  icon?: FactIcon;
  /** The colour this row's thing has in the picture above it. */
  slot?: Slot;
  /** So many squares of the row's colour, each worth what a square is in the picture above. */
  squares?: number;
  /** Money that went up or down: an arrow in its own colour before the name, in place of an icon. */
  way?: 'up' | 'down';
  /** A day tile before the name. Not `sure`: expected by then, so its edge is dashed. */
  when?: { top: string; bottom: string; sure: boolean };
  value?: string;
  valueNote?: string;
  tag?: { label: string; kind: 'good' | 'caution' | 'bad' | 'plain' };
  /** Another site, opened in a new tab. */
  url?: string;
  from: From<K>;
}

/** `share` is the company's share of sales from the theme, null where it does not say. `line` is another fact in its place. */
export interface FactCompany<K extends string> {
  /** Left out where no share code was found or there is none: the row then opens nothing. */
  symbol?: string;
  name: string;
  what: string;
  share?: number | null;
  line?: { text: string; loss: boolean };
  from: From<K>;
}

export interface FactPerson<K extends string> { name: string; company: string; role: string; symbol?: string; from: From<K> }

export interface FactFund<K extends string> {
  code: string;
  exchange: 'ASX' | 'US';
  name: string;
  /** What the manager charges a year, in per cent. The page writes it as a cost on each $1,000. */
  costPct: number;
  /** Null where the manager's page does not say. */
  companies: number | null;
  topFivePct?: number;
  /** The day the holdings are for: "23 Dec". */
  holdingsOn: string;
  /** What is in the fund, in its own currency: "A$5.4M". */
  size?: string;
  /** How much of the fund is companies mainly in this theme, where Lyra has added it up. Takes the place of the top five. */
  mainly?: { name: string; pct: number };
  largest: readonly { name: string; pct: number }[];
  from: From<K>;
}

/** `whole`: the figure is for the whole company, which does much more than this theme, so its dot is hollow. */
export interface SpreadDot<K extends string> { company: string; kept: number; was?: string; whole?: true; text?: string; from: From<K> }

export type Block<K extends string = string> =
  | { kind: 'picture'; picture: 'shield' | 'bits' | 'chip' | 'arm'; keys: readonly { name: string; tone: 'bad' | 'ink' | Slot }[]; sentence: Said; from: From<K> }
  /** The two ways on from What it is: who supplies whom, and the longer idea. */
  | { kind: 'ways' }
  | { kind: 'sentence'; text: Said; from: From<K> }
  | { kind: 'card'; title?: string; label?: string; figure?: string; note?: Said; chart?: Chart; line?: Said; foot?: Said; more?: true; from: From<K> }
  /** `label` and `figure`: the rows' own headline, in place of a title. */
  | { kind: 'rows'; title?: string; label?: string; figure?: string; foot?: Said; group?: 'desk' | 'research' | 'practice' | 'learn'; rows: readonly FactRow<K>[]; more?: true }
  | { kind: 'spans'; spans: readonly { label: string; value: string; note: string; found: boolean }[]; from: From<K> }
  | {
      kind: 'spread';
      title: string;
      /** The scale runs this far either side of nought. */
      reach: number;
      /** Every loss sits at one end under "Loss", for when some are bigger than the sales themselves. The scale is then for gains only. */
      losses?: 'edge';
      /** `was` is an earlier year of a company already on the line, drawn as a ring. `text` is said in place of a figure too small to give. */
      rows: readonly { name: string; icon: FactIcon; slot?: Slot; dots: readonly SpreadDot<K>[] }[];
    }
  | { kind: 'companies'; title: string; companies: readonly FactCompany<K>[]; more?: true }
  /** What a claim means beside what it does not, as two small pictures. */
  | { kind: 'means'; title: string; means: string; not: string; foot: Said; from: From<K> }
  | { kind: 'people'; people: readonly FactPerson<K>[]; more?: true }
  | { kind: 'funds'; funds: readonly FactFund<K>[] }
  | { kind: 'notice'; tone: 'info' | 'caution'; title: string; second?: Said; from: From<K> }
  /** The theme's companies as the app itself lists them, with why each is there and who says so. */
  | { kind: 'app-list'; title?: string; reasons?: Readonly<Record<string, { why: string; from: From<K> }>> }
  | { kind: 'tabs'; label: string; tabs: readonly { name: string; blocks: readonly Block<K>[] }[] };

export const PARTS = [
  { id: 'what-it-is', name: 'What it is' },
  { id: 'what-they-sell', name: 'What they sell' },
  { id: 'market-now', name: 'The market now' },
  { id: 'where-it-could-go', name: 'Where it could go' },
  { id: 'where-the-money-is', name: 'Where the money is' },
  { id: 'companies', name: 'Companies' },
  { id: 'who-runs-them', name: 'Who runs them' },
  { id: 'funds', name: 'Funds' },
  { id: 'money-going-in', name: 'Money going in' },
  { id: 'what-could-go-wrong', name: 'What could go wrong' },
] as const;

export type PartId = (typeof PARTS)[number]['id'];

export interface Part<K extends string = string> {
  /** The one line on its tile. Left out for Companies, whose tile counts the app's own list. */
  tile?: string;
  /** The tile's picture is the first chart on the part's longer list, not one on the part itself. */
  tileFromAll?: true;
  /** The tile's picture is the part's first chart, where the tile's line is about that and not the fuller picture under it. */
  tileFromFirst?: true;
  blocks: readonly Block<K>[];
  /** Small print under the part. */
  notes?: readonly string[];
  /** Who the facts came from, in a few words. */
  credit: string;
  /** The longer list one tap further in. `{n}` in the label is the number of companies on the app's list. */
  all?: { label: string; blocks: readonly Block<K>[]; note?: Said; credit?: string };
}

export interface ThemeFacts<K extends string = string> {
  slug: string;
  icon: FactIcon;
  /** The day every page was opened and read, as an ISO date. */
  checked: string;
  sources: Readonly<Record<K, Source>>;
  parts: Readonly<Record<PartId, Part<K>>>;
}

/** Ties every `from` in the parts to a name in `sources`, at compile time. */
export function themeFacts<const S extends Readonly<Record<string, Source>>>(
  facts: { slug: string; icon: FactIcon; checked: string; sources: S; parts: Readonly<Record<PartId, Part<NoInfer<Extract<keyof S, string>>>>> },
): ThemeFacts {
  return facts as unknown as ThemeFacts;
}

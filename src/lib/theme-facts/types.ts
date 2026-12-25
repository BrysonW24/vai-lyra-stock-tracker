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
  | 'backup' | 'box' | 'broken-lock' | 'cloud' | 'down' | 'eye' | 'landmark' | 'laptop' | 'link' | 'lock' | 'mail' | 'page' | 'people' | 'spark';

export type Chart =
  | { kind: 'split'; parts: readonly { name: string; share: number; icon: FactIcon; slot: Slot }[] }
  | { kind: 'bars'; rows: readonly { name: string; value: number; text: string; slot: Slot }[] }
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
    }
  /** Two figures for one company: its full accounts, and its own figure, which is drawn as an outline. */
  | { kind: 'pair'; full: { value: number; name: string }; own: { value: number; name: string } }
  | { kind: 'bubbles'; groups: readonly { name: string; finished: boolean; items: readonly { value: number; text: string; name: string }[] }[] }
  | { kind: 'squares'; count: number; across: number; each: string }
  | { kind: 'beats'; count: number; words: string };

export interface FactRow<K extends string> {
  title: string;
  second?: Said;
  icon?: FactIcon;
  /** Money that went up or down: an arrow in its own colour before the name, in place of an icon. */
  way?: 'up' | 'down';
  /** A day tile before the name. Not `sure`: expected by then, so its edge is dashed. */
  when?: { top: string; bottom: string; sure: boolean };
  value?: string;
  valueNote?: string;
  tag?: { label: string; kind: 'good' | 'caution' };
  /** Another site, opened in a new tab. */
  url?: string;
  from: From<K>;
}

export interface FactPerson<K extends string> { name: string; company: string; role: string; symbol?: string; from: From<K> }

export interface FactFund<K extends string> {
  code: string;
  exchange: 'ASX' | 'US';
  name: string;
  /** What the manager charges a year, in per cent. The page writes it as a cost on each $1,000. */
  costPct: number;
  companies: number;
  topFivePct: number;
  /** The day the holdings are for: "23 Dec". */
  holdingsOn: string;
  largest: readonly { name: string; pct: number }[];
  from: From<K>;
}

export type Block<K extends string = string> =
  | { kind: 'picture'; picture: 'shield'; keys: readonly { name: string; tone: 'bad' | Slot }[]; sentence: Said; from: From<K> }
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
      rows: readonly { name: string; icon: FactIcon; dots: readonly { company: string; kept: number; from: From<K> }[] }[];
    }
  | { kind: 'companies'; title: string; companies: readonly { symbol: string; name: string; what: string; share: number | null; from: From<K> }[]; more?: true }
  | { kind: 'people'; people: readonly FactPerson<K>[]; more?: true }
  | { kind: 'funds'; funds: readonly FactFund<K>[] }
  | { kind: 'notice'; tone: 'info' | 'caution'; title: string; second?: Said; from: From<K> }
  /** The theme's companies as the app itself lists them. Nothing to source here: it is Lyra's own list. */
  | { kind: 'app-list' }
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
  blocks: readonly Block<K>[];
  /** Small print under the part. */
  notes?: readonly string[];
  /** Who the facts came from, in a few words. */
  credit: string;
  /** The longer list one tap further in. `{n}` in the label is the number of companies on the app's list. */
  all?: { label: string; block: Block<K>; note?: Said; credit?: string };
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

/**
 * The one goal message a day: where the reader stands against their own goal, one company worth a look
 * with its evidence, what could go wrong with it, and one next step. Written by code from typed figures.
 *
 * Sent by goal-send.ts, from what goal-read.ts reads, and only while GOAL_MESSAGE_ENABLED is '1'.
 *
 * Written for 10am in Sydney, which is after the US close all year: Wall Street shuts at 6am, 7am or 8am
 * there as the two sides change their clocks.
 *
 * The caller hands over figures, never sentences, so no promise and no instruction to trade can come in
 * from outside. A figure with no source, no real day, a day still to come or an old day is left out. The
 * company is never one the reader holds or watches, so the link names nothing from their own book, and the
 * message carries no other address about a company.
 *
 * The text says where a person stands and what they hold: it is for their own private chat and nowhere else.
 */
import { formatWholeCurrency } from '@/lib/format';
import type { DepositDue } from '@/lib/goal-deposits';
import { moneyNamed } from '@/lib/money-named';
import { escapeHtml as esc, visibleText } from '@/lib/notifications/telegram-templates';
import type { PassMark } from '@/lib/score-test';
import { SCORE_FROM_HOURLY, STRONG_LIST_UNTESTED } from '@/lib/score-words';
import { tradeCurrency } from '@/lib/symbols';
import { UNIVERSE_TICKERS } from '@/lib/universe';
import { sessionLabel } from '@/lib/world/text';

/** An idea is not shown again for four weeks. */
export const REPEAT_DAYS = 28;
/** Prices, totals and the market test's result older than this are not today's, the same limit as the goal line in the weekly report. */
const PRICE_DAYS = 5;
/** Evidence older than a quarter is not a reason to look today. */
const FACT_DAYS = 100;
/** The most lines a reader is given. The test's own line always keeps its place. */
const REASONS = 3;
const RISKS = 2;
/** Home with the goal card's editor open, where a reader sets one. */
export const GOAL_PATH = '/?goal=1#goal';

/** A company's name without its share class or its legal ending: "Alphabet Class A" and "Alphabet Inc." are one. */
export const companyKey = (company: string) =>
  company
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\b(class|cl|series) [a-z]\b/g, ' ')
    .replace(/\b(common stock|ordinary shares?|incorporated|inc|corporation|corp|company|co|limited|ltd|plc|the)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || company.trim().toLowerCase();

/**
 * How a message records the company it showed, beside the filings and stories in its keys. The goal message
 * writes it and skips a company that has it, so a read that does the same never names one twice in a day. It is
 * the company and not its ticker, so two share classes are never two ideas.
 */
export const ideaKey = (company: string) => `idea/${companyKey(company)}`;

/** Where a figure comes from, in a word or two, and the day it is for, as YYYY-MM-DD. */
export interface Dated {
  source: string;
  on: string;
}

/** What a setup like this did next in the pretend-money test, with its count whatever its size. */
export type SetupRecord = Dated & {
  /** How many were up after costs, out of how many. */
  rose: number;
  of: number;
  /** Trading days. */
  days: number;
  /** The worst one's move in percent, when it was a fall. */
  worst: number | null;
  /** What the market test says of the score so far. A fail is told as plainly as a pass. */
  mark: PassMark;
  /** Each one's move in percent, the worst first, for the picture's bars. As many as `of`, or the picture has no bars. */
  moves?: number[];
  /** A move above this, in percent, is counted in `rose`: the cost of a round trip. */
  cost?: number;
};

/** A share's closing price on one trading day, as YYYY-MM-DD, in the share's own currency. */
export interface DayClose {
  on: string;
  close: number;
}

/** How the newest quarter's sales compare with the same quarter a year before. */
type Sales = { kind: 'revenue'; pct: number; quarterTo: string };

/** One reason to look. `key` is the filing or story it came from, as the other reads record what they showed. */
export type Reason = Dated & { key?: string } & (
    | { kind: 'insiders'; people: number; usd: number; /** The day the first of the filings was made. */ since: string }
    | Sales
    | { kind: 'setup'; score: number; word: 'strong setup' | 'watch setup'; record?: SetupRecord }
  );

export type Risk = Dated & (
  | { kind: 'results'; due: string }
  | {
      kind: 'run';
      pct: number;
      days: number;
      /**
       * One closing price a trading day, the oldest first, from the day `pct` is measured from to the day it is
       * for: what a screen draws the run as a line from. Left out when the days could not all be read.
       */
      closes?: DayClose[];
    }
  | Sales
);

export interface Idea {
  symbol: string;
  company: string;
  industry: string | null;
  price: (Dated & { value: number; change: number | null }) | null;
  reasons: Reason[];
  risks: Risk[];
  /** How its sales are going could not be told, so the message says that. */
  salesUnknown?: true;
}

export interface OwnName {
  symbol: string;
  company: string | null;
  industry: string | null;
  held: boolean;
}

/** The goal as set, with the same words for standing as the goal's own path arithmetic. */
export interface GoalSet {
  state: 'set';
  kind: 'amount' | 'yearly_rate';
  /** An amount in `currency`, or percent a year. */
  target: number;
  currency: string;
  by: string | null;
  /** The source and day are those of the closing prices the total rests on. */
  standing: (Dated & {
    status: 'ahead' | 'behind' | 'on_path' | 'reached' | 'date_passed' | 'no_path' | 'no_figure';
    /** The reader's total less the path's figure that day. */
    difference: number | null;
    /**
     * What the total gained or lost on that day from prices alone. Money paid in or taken out must be left out by
     * the caller, or a deposit would read as a gain.
     */
    dayChange: number | null;
    /** They hold no shares: the total is only the cash they entered, so it rests on no closing price. */
    cashOnly?: boolean;
    /** They have saved no cash figure, so the total is of their shares alone. A saved nought is a figure. */
    noCash?: true;
    /** With `no_figure`: how many holdings have no closing price to count. Never which. */
    unpriced?: { holdings: number; of: number };
    /** How much of an amount goal they have, in percent, for a goal with no path to stand against. */
    progress?: number;
  }) | null;
}

export interface GoalNoteInput {
  /** The Sydney day it is written for. */
  date: string;
  /** "unread" is a failed read, which is never told as "no goal". */
  goal: GoalSet | { state: 'not_set' } | { state: 'unread' };
  /** The reader was already asked, once, to set a goal. Null when that could not be read. */
  invited: boolean | null;
  /**
   * The four below are null when they could not be read, which is never told as an empty list: a failed read of
   * their holdings must not show them a company they hold. With any one of them null, no company is shown.
   */
  own: OwnName[] | null;
  /** Companies to choose from, the strongest first. */
  ideas: Idea[] | null;
  /** The keys earlier goal messages saved, with the day each went out. */
  past: Array<{ key: string; on: string }> | null;
  /** The keys of what the morning, midday and evening reads already showed, an `ideaKey` included. */
  shown: string[] | null;
  /** A monthly amount whose day has passed and that they were never told about. The caller says it once and never again. */
  deposit?: DepositDue | null;
}

/**
 * What the picture above the message is drawn from: figures and a few words, never a sentence from outside.
 * It holds the reader's own money, so it is sent as a file to their own chat and never put at an address.
 */
export interface GoalPicture {
  /** "Wed 23 Dec", the day the message is for. */
  day: string;
  standing: {
    /** "Ahead of your path". */
    words: string;
    /** "A$1,700", when the standing is an amount or a share of the way. */
    figure: string | null;
    /** Decides the colour, never the words. */
    tone: 'good' | 'bad' | 'plain';
    /** "Yahoo Finance, Mon 21 Dec close". */
    from: string;
  };
  /** What setups like the company's did next, a bar for each, the worst first. Null when they cannot all be drawn. */
  setups: {
    symbol: string;
    rose: number;
    of: number;
    days: number;
    moves: number[];
    cost: number;
    /** "Track Record, 21 Dec". */
    from: string;
  } | null;
}

export interface GoalNote {
  /** "unread" gives the goal alone, because what a company is chosen from could not be read. */
  kind: 'idea' | 'quiet' | 'unread' | 'invite';
  /** One Telegram message, in its HTML. */
  text: string;
  /** On a day with a company, what the picture is drawn from. Null when the standing cannot be drawn. */
  picture: GoalPicture | null;
  /** The shorter message that goes under the picture: it leaves out what the picture shows. Null with no picture. */
  caption: string | null;
  button: { text: string; url: string } | null;
  /** The company shown, for the next days' `past`. */
  idea: string | null;
  /** What it showed, its company first, so that a later read does not show it again. */
  keys: string[];
}

const DAY = 86_400_000;
/** A Saturday or a Sunday: the markets are shut, so the message is the goal and no company. */
export const isWeekend = (day: string) => [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());
const at = (day: string) => Date.parse(`${day}T12:00:00Z`);
export const isDay = (day: unknown): day is string => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(at(day)) && new Date(at(day)).toISOString().startsWith(day);
const age = (on: string, date: string) => Math.round((at(date) - at(on)) / DAY);
const dated = (f: Dated, date: string, most: number) => Boolean(f.source?.trim()) && isDay(f.on) && age(f.on, date) >= 0 && age(f.on, date) <= most;
const count = (n: number) => Number.isInteger(n) && n > 0;
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

const bold = (text: string) => `<b>${esc(text)}</b>`;
/** "Wed 23 Dec". */
const dayLabel = (day: string) => sessionLabel(day).replace(',', '');
/** "23 Dec": everything here is within a quarter of the message's own day. */
const short = (day: string) => dayLabel(day).split(' ').slice(1).join(' ');
const from = (f: Dated) => ` (${esc(f.source.trim())}, ${short(f.on)})`;
const pct = (n: number) => `${Math.abs(n).toFixed(Math.abs(n) < 10 ? 1 : 0).replace(/\.0$/, '')}%`;
/** Whole money with its currency named: "A$2,300", "US$2,300". */
const money = (value: number, currency: string) => `${currency === 'USD' ? 'US' : ''}${formatWholeCurrency(value, currency)}`;
const millions = (usd: number) => (usd >= 1e6 ? `US$${(usd / 1e6).toFixed(1).replace(/\.0$/, '')}M` : money(usd, 'USD'));

interface GoalLine {
  /** The sentence without its full stop. */
  text: string;
  /** What follows it, when there is more to say. */
  then: string;
  /** Said on a line of its own when the total is of shares alone. */
  shares?: string;
  /** The closing prices it rests on, when it states a standing. */
  close: Dated | null;
  /** The same standing for a picture, when it rests on closing prices. */
  drawn?: Omit<GoalPicture['standing'], 'from'>;
}

/** The goal in one line: how far ahead or behind, and against what. */
function goalLine(goal: GoalSet | { state: 'unread' }, date: string): GoalLine {
  const only = (text: string, then = ''): GoalLine => ({ text, then, close: null });
  if (goal.state === 'unread') return only('Your goal could not be read today');
  const rate = goal.kind === 'yearly_rate';
  const aim = `${rate ? `${pct(goal.target)} a year` : money(goal.target, goal.currency)}${goal.by && isDay(goal.by) ? ` by ${new Date(at(goal.by)).toLocaleDateString('en-AU', { month: 'short', year: 'numeric', timeZone: 'UTC' })}` : ''}`;
  const s = goal.standing;
  if (s?.status === 'no_figure' && s.unpriced && count(s.unpriced.holdings)) {
    const { holdings, of } = s.unpriced;
    const which = of === 1 ? 'your one holding' : holdings === of ? `any of your ${of} holdings` : `${holdings} of your ${of} holdings`;
    return only(`Your goal: ${aim}`, `Your total could not be worked out today: Lyra found no closing price for ${which}.`);
  }
  if (!s || s.status === 'no_figure' || !dated(s, date, PRICE_DAYS)) return only(`Your goal: ${aim}`, 'Your total could not be worked out today.');
  if (s.status === 'date_passed') return only('The date you set for your goal has passed');

  // The word and the sign must agree, or neither is told.
  const gap = (s.status === 'ahead' || s.status === 'behind') && finite(s.difference) ? s.difference : null;
  const path = `your path ${rate ? 'of' : 'to'} ${aim}`;
  const text =
    s.status === 'reached' ? `You have reached your goal of ${aim}`
    : s.status === 'on_path' || (gap !== null && Math.abs(gap) < 0.5) ? `You are on ${path}`
    : s.status === 'no_path' && finite(s.progress) && s.progress >= 0 && s.progress < 100 ? `${s.progress < 1 ? 'Less than 1%' : `${Math.floor(s.progress)}%`} of the way to ${aim}`
    : gap !== null && gap > 0 === (s.status === 'ahead') ? `${money(Math.abs(gap), goal.currency)} ${s.status} ${s.status === 'ahead' ? 'of ' : ''}${path}`
    : null;
  if (!text) return only(`Your goal: ${aim}`);
  const drawn: GoalLine['drawn'] =
    s.status === 'reached' ? { words: 'You have reached your goal', figure: null, tone: 'good' }
    : text.startsWith('You are on') ? { words: 'On your path', figure: null, tone: 'plain' }
    : s.status === 'no_path' ? { words: 'Of the way to your goal', figure: text.split(' of the way')[0]!, tone: 'plain' }
    : { words: s.status === 'ahead' ? 'Ahead of your path' : 'Behind your path', figure: money(Math.abs(gap!), goal.currency), tone: s.status === 'ahead' ? 'good' : 'bad' };
  // Once a day's close has been told it is not told again: over a weekend the last close is not news.
  const moved = finite(s.dayChange) && Math.abs(s.dayChange) >= 1 && age(s.on, date) <= 1;
  if (s.cashOnly) return only(text, 'That counts only the cash you entered, as you have no shares saved.');
  return { text, then: moved ? `${s.dayChange! > 0 ? 'Up' : 'Down'} ${money(Math.abs(s.dayChange!), goal.currency)} on the day.` : '', ...(s.noCash ? { shares: 'You have no cash saved, so this counts only your shares.' } : null), close: s, drawn };
}

/** Null when the quarter it is for makes no sense. */
function revenue({ pct: n, quarterTo }: Sales, date: string): string | null {
  return isDay(quarterTo) && age(quarterTo, date) >= 0 ? `Sales for the quarter to ${short(quarterTo)} ${n > 0 ? 'up' : 'down'} ${pct(n)} on a year before` : null;
}

/** A reason in words, or null when its own figures do not make sense. */
function reasonText(r: Reason, date: string): string | null {
  if (r.kind === 'insiders') {
    if (!count(r.people) || !(finite(r.usd) && r.usd > 0) || !isDay(r.since) || age(r.since, date) < 0 || age(r.since, date) > FACT_DAYS) return null;
    return `${r.people} ${r.people === 1 ? 'insider' : 'insiders'} bought ${millions(r.usd)} of shares, filed since ${short(r.since)}`;
  }
  if (r.kind === 'revenue') return finite(r.pct) && r.pct > 0 ? revenue(r, date) : null;
  return finite(r.score) && r.score >= 0 && r.score <= 100 ? `Lyra score ${Math.round(r.score)} of 100, a ${r.word}` : null;
}

function riskText(r: Risk, date: string): string | null {
  if (r.kind === 'results') return isDay(r.due) && age(r.due, date) <= 0 && age(date, r.due) <= FACT_DAYS ? `Results due ${short(r.due)} can move it sharply either way` : null;
  if (r.kind === 'revenue') return finite(r.pct) && r.pct < 0 ? revenue(r, date) : null;
  if (!finite(r.pct) || !count(r.days) || Math.abs(r.pct) < 0.05) return null;
  return r.pct > 0 ? `Already up ${pct(r.pct)} in ${r.days} days` : `Down ${pct(r.pct)} in ${r.days} days, and it can keep falling`;
}

const goodRecord = (r: SetupRecord | undefined, date: string): r is SetupRecord =>
  Boolean(r) && dated(r!, date, PRICE_DAYS) && count(r!.of) && Number.isInteger(r!.rose) && r!.rose >= 0 && r!.rose <= r!.of && count(r!.days);

const LIMIT: Record<PassMark, string> = {
  passed: 'and past results do not predict the next one',
  not_passed: 'but the score has not passed its market test',
  too_early: 'not yet shown to beat simply holding',
};

/** The same limit as a line of its own, under a picture that already shows the count. */
const BRIEF_LIMIT: Record<PassMark, string> = {
  passed: 'Past results do not predict the next one',
  not_passed: 'The score has not passed its market test',
  too_early: 'Not yet shown to beat simply holding',
};

/** The most a Telegram picture can carry under it, counted as Telegram counts: once the markup is read. */
const CAPTION_LIMIT = 1_024;
/** More bars than this cannot be told apart in a picture, so it is drawn without them and the words carry the count. */
const MOST_BARS = 300;

/** The bars for the test's record: every one of them, or none. */
function barsOf(record: SetupRecord | undefined): { moves: number[]; cost: number } | null {
  const moves = record?.moves;
  if (!record || !moves || moves.length !== record.of || moves.length > MOST_BARS || !moves.every(finite) || !finite(record.cost)) return null;
  const sorted = [...moves].sort((a, b) => a - b);
  // The bars must say what the count says, or neither is drawn.
  return sorted.filter((move) => move > record.cost!).length === record.rose ? { moves: sorted, cost: record.cost } : null;
}

/** The test in one line. It carries its own limit, whichever way the test has gone. */
function recordText({ rose, of, days, mark }: SetupRecord, word: string): string {
  const were = `${rose.toLocaleString('en-AU')} of ${of.toLocaleString('en-AU')} ${word}${of === 1 ? '' : 's'} like this ${of === 1 ? 'was' : 'were'} up after costs ${days} trading days later`;
  return `${were}, ${LIMIT[mark]}`;
}

export interface Line {
  text: string;
  /** The same in fewer words, for under a picture. */
  brief?: string;
  /** What the picture's bars already show: the count of the test, or the worst of it. */
  bars?: 'test' | 'worst';
  /** The test's record, on its own line. */
  record?: SetupRecord;
  from: Dated;
  /** The figure comes from closing prices, so its day may be said once for the whole message. */
  close?: boolean;
  key?: string;
}

export interface Pick {
  symbol: string;
  /** Where its button goes. */
  practice: string;
  idea: Idea;
  peer: OwnName | undefined;
  why: Line[];
  wrong: Line[];
  /** A fall in sales is never left unsaid: when they cannot be told, that is said. */
  salesUnknown: boolean;
}

/** The strongest first: what a company or its insiders did, before what its price did. The newer of two alike. */
const REASON_RANK = { insiders: 0, revenue: 1, setup: 2 };
const RISK_RANK = { revenue: 0, results: 1, worst: 2, run: 3 };
const strongest = (lines: Array<Line & { rank: number }>, most: number): Line[] => [...lines].sort((a, b) => a.rank - b.rank || b.from.on.localeCompare(a.from.on)).slice(0, most);

/** What must all have been read before a company can be shown. */
export type Known = { [K in 'own' | 'ideas' | 'past' | 'shown']: NonNullable<GoalNoteInput[K]> };
const allRead = (input: GoalNoteInput): input is GoalNoteInput & Known => Boolean(input.own && input.ideas && input.past && input.shown);

/** "BRK" for "BRK-B" and "BRK.B": the one part of a ticker that says it is a share class. */
const stem = (symbol: string) => symbol.trim().toUpperCase().replace(/[.-][A-Z]$/, '');

/** The first idea that is new to this reader and has both a reason and a risk, one tied to a name of theirs before any other. */
export function pickIdea(date: string, { own, ideas, past, shown }: Known, practice: PracticeLink): Pick | null {
  const plain = (text: string | null | undefined) => (text ?? '').trim().toLowerCase();
  const symbols = new Set(own.map((n) => stem(n.symbol)));
  // Two share classes are one company.
  const companies = new Set(own.flatMap((n) => {
    // A holding with no company on file is looked up by its ticker.
    const company = n.company?.trim() || UNIVERSE_TICKERS.find((t) => t.symbol === n.symbol.trim().toUpperCase())?.name;
    return company ? [companyKey(company)] : [];
  }));
  const told = new Set([...shown, ...past.filter((p) => !isDay(p.on) || age(p.on, date) < REPEAT_DAYS).map((p) => p.key)]);

  const ready = ideas.flatMap((idea): Pick[] => {
    const symbol = idea.symbol.trim().toUpperCase();
    const link = practice(symbol);
    if (!link || !idea.company.trim() || symbols.has(stem(symbol)) || companies.has(companyKey(idea.company)) || told.has(ideaKey(idea.company))) return [];
    const why: Array<Line & { rank: number }> = [];
    const wrong: Array<Line & { rank: number }> = [];
    let test: Line | null = null;
    // What is new about it: its insiders bought, or a setup whose market test has not failed. Growing revenue only
    // adds to one of those, since it is true of most companies on any day.
    let fresh = false;
    let salesUnknown = idea.salesUnknown === true;
    for (const r of idea.reasons) {
      const text = dated(r, date, FACT_DAYS) && !(r.key && told.has(r.key)) ? reasonText(r, date) : null;
      // Sales too old to tell may have fallen since.
      if (r.kind === 'revenue' && !text && !(r.key && told.has(r.key))) salesUnknown = true;
      // A test that cannot be told may have failed, so its setup is not told either.
      if (!text || (r.kind === 'setup' && r.record && !goodRecord(r.record, date))) continue;
      if (r.kind === 'insiders' || (r.kind === 'setup' && r.record?.mark !== 'not_passed')) fresh = true;
      // With the test beside it, the line that calls it a strong setup is said twice, so the test's is kept.
      if (r.kind !== 'setup' || !goodRecord(r.record, date)) why.push({ text, ...(r.kind === 'insiders' ? { brief: text.split(' of shares')[0]! } : {}), from: r, key: r.key, rank: REASON_RANK[r.kind] });
      else {
        const { of, worst } = r.record;
        test = { text: recordText(r.record, r.word), brief: BRIEF_LIMIT[r.record.mark], bars: 'test', record: r.record, from: r.record, key: r.key };
        if (finite(worst) && worst < 0) wrong.push({ text: `The worst of ${of === 1 ? 'that test' : `those ${of.toLocaleString('en-AU')}`} fell ${pct(worst)}`, bars: 'worst', from: r.record, rank: RISK_RANK.worst });
      }
    }
    for (const r of idea.risks) {
      const text = dated(r, date, FACT_DAYS) ? riskText(r, date) : null;
      if (text) wrong.push({ text, from: r, close: r.kind === 'run', rank: RISK_RANK[r.kind] });
      // A fall that is too old to tell, or makes no sense, is still not nothing.
      else if (r.kind === 'revenue') salesUnknown = true;
    }
    if (!fresh || !wrong.length) return [];
    const peer = own.find((n) => plain(n.industry) && plain(n.industry) === plain(idea.industry));
    return [{ symbol, practice: link, idea, peer, why: [...strongest(why, test ? REASONS - 1 : REASONS), ...(test ? [test] : [])], wrong: strongest(wrong, RISKS), salesUnknown }];
  });
  return ready.find((p) => p.peer) ?? ready[0] ?? null;
}

const priceOf = ({ idea: { price: p } }: Pick, date: string) => (p && finite(p.value) && p.value > 0 && dated(p, date, PRICE_DAYS) ? p : null);

/** "🔺 Harbourline (HLSX) US$118.40 (+1.8%)". */
function nameLine(pick: Pick, date: string, lead?: string): string {
  const name = `${lead ?? ''}${bold(pick.idea.company.trim().slice(0, 40))} (${esc(pick.symbol)})`;
  const p = priceOf(pick, date);
  if (!p) return name;
  const flat = finite(p.change) && Math.abs(p.change) < 0.05;
  // Under a picture the sign of the move says which way, so the line opens with what it is.
  const mark = lead !== undefined || !finite(p.change) ? '' : flat ? '➖ ' : p.change > 0 ? '🔺 ' : '🔻 ';
  const move = !finite(p.change) ? '' : flat ? ' (0.0%)' : ` (${p.change > 0 ? '+' : '-'}${Math.abs(p.change).toFixed(1)}%)`;
  return `${mark}${name} ${moneyNamed(p.value, tradeCurrency(pick.symbol))}${move}`;
}

/**
 * The page that opens the practice form on a company, from the app's own address, or null when the ticker is not one
 * it can open. The sender hands it over, because nothing in this folder may reach the trading code, not even for a link.
 */
export type PracticeLink = (symbol: string) => string | null;

/**
 * The day they chose for their monthly amount has gone by. Lyra cannot see a bank account, so it never says that the
 * amount was missed.
 */
function depositLines(deposit: GoalNoteInput['deposit'], date: string): string[][] {
  if (!deposit || !isDay(deposit.dueOn) || age(deposit.dueOn, date) < 1 || !(finite(deposit.amount) && deposit.amount > 0)) return [];
  const amount = `${money(deposit.amount, deposit.currency)}${deposit.doubled ? ', double the usual' : ''}`;
  return [[`📅 ${dayLabel(deposit.dueOn)} has passed, the day you planned to add ${amount}.`, 'Lyra cannot see your bank, so it says this once.']];
}

/** The message for this reader today, or null when there is none to send. */
export function composeGoalNote(input: GoalNoteInput, app: string, practice: PracticeLink): GoalNote | null {
  const { date, goal } = input;
  if (!isDay(date)) return null;
  const head = `🧭 ${bold('Lyra goal')} · ${dayLabel(date)}`;
  const foot = '<i>Research, not financial advice · You decide</i>';
  const said = (parts: string[][]) => parts.map((lines) => lines.join('\n')).join('\n\n');
  const to = (path: string) => new URL(path, app).href;

  if (goal.state === 'not_set') {
    if (input.invited !== false) return null;
    return {
      kind: 'invite',
      text: said([[head, 'You have not set a goal yet.', 'Set one and Lyra can tell you each day where you stand against it, with one company worth a look.', 'Lyra asks this once.'], [foot]]),
      picture: null,
      caption: null,
      button: { text: 'Set a goal', url: to(GOAL_PATH) },
      idea: null,
      keys: [],
    };
  }

  const known = allRead(input);
  const shut = isWeekend(date);
  // Neither the goal nor a company could be read: there is nothing to tell.
  if ((!known || shut) && goal.state === 'unread') return null;
  const pick = known && !shut ? pickIdea(date, input, practice) : null;
  const standing = goalLine(goal, date);
  const price = pick && priceOf(pick, date);
  // Every figure from closing prices. When they share one close it is said once, at the foot.
  const closes: Dated[] = [standing.close, price, ...(pick?.wrong ?? []).filter((l) => l.close).map((l) => l.from)].filter((d): d is Dated => Boolean(d));
  const one = new Set(closes.map((d) => `${d.source.trim()}/${d.on}`)).size === 1;
  const closeOf = (d: Dated | null) => (d && !one ? ` (${esc(d.source.trim())}, ${short(d.on)} close)` : '');
  const top = [head, [`${standing.text}${closeOf(standing.close)}.`, standing.then].filter(Boolean).join(' '), ...(standing.shares ? [standing.shares] : [])];
  const owed = depositLines(input.deposit, date);
  // The score is the hourly scan's, and its stock page shows one from daily prices. It is given only where the test's
  // record is not, and that record says for itself what the score is worth.
  const scores = pick?.why.some((l) => l.text.startsWith('Lyra score ')) ? [SCORE_FROM_HOURLY, STRONG_LIST_UNTESTED] : [];
  const end = [...scores, ...(one ? [`Prices: ${esc(closes[0]!.source.trim())}, ${dayLabel(closes[0]!.on)} close`] : []), foot];
  if (!pick) {
    // At a weekend nobody looks for one, so it does not say that there was nothing.
    const why = shut && input.ideas?.length !== 0 ? '🌙 Markets are shut for the weekend, so there is no company today.' : known ? '💡 Nothing new worth a look today.' : '💡 Lyra could not look for a company today.';
    return { kind: known || shut ? 'quiet' : 'unread', text: said([top, ...owed, [why], end]), picture: null, caption: null, button: null, idea: null, keys: [] };
  }

  const { peer, why, wrong, salesUnknown } = pick;
  const line = (l: Line) => `• ${l.text}${l.close ? closeOf(l.from) : from(l.from)}`;
  const tie = peer ? [`Same industry as ${esc(peer.company?.trim() || peer.symbol)}, which you ${peer.held ? 'hold' : 'watch'}`] : [];

  // The picture carries the standing and, when every one can be drawn, a bar for each past setup. The words under it
  // leave those out and keep everything else, each figure with its source and day as in the message itself.
  const test = why.find((l) => l.bars === 'test');
  const bars = barsOf(test?.record);
  const picture: GoalPicture | null =
    standing.drawn && standing.close
      ? {
          day: dayLabel(date),
          standing: { ...standing.drawn, from: `${standing.close.source.trim()}, ${dayLabel(standing.close.on)} close` },
          setups: bars && test?.record ? { symbol: pick.symbol, rose: test.record.rose, of: test.record.of, days: test.record.days, ...bars, from: `${test.record.source.trim()}, ${short(test.record.on)}` } : null,
        }
      : null;
  // The count of the test is in the picture only when its bars are: without them the line is said in full.
  const briefly = (l: Line) => (l.bars !== 'test' ? `• ${l.brief ?? l.text}${l.close ? closeOf(l.from) : from(l.from)}` : picture?.setups ? `• ${l.brief}` : line(l));
  // The worst one is the lowest bar. It stays in words when it is the only thing that could go wrong.
  const others = picture?.setups ? wrong.filter((l) => l.bars !== 'worst') : wrong;
  const under = picture
    ? said([
        [head, ...(standing.then ? [standing.then.replace(/\.$/, '')] : []), ...(standing.shares ? [standing.shares] : [])],
        ...owed,
        [`${nameLine(pick, date, '💡 ')}${closeOf(price)}`, ...tie, ...why.map(briefly)],
        [`⚖️ ${bold('What could go wrong')}`, ...(others.length || salesUnknown ? others : wrong).map(line), ...(salesUnknown ? ['• Lyra could not check its latest sales'] : [])],
        end,
      ])
    : null;
  const fits = under !== null && visibleText(under).length <= CAPTION_LIMIT;
  return {
    kind: 'idea',
    picture: fits ? picture : null,
    caption: fits ? under : null,
    text: said([top, ...owed, [`💡 ${bold('Worth a look')}`, `${nameLine(pick, date)}${closeOf(price)}`, ...tie, ...why.map(line)], [`⚖️ ${bold('What could go wrong')}`, ...wrong.map(line), ...(salesUnknown ? ['• Lyra could not check its latest sales'] : [])], end]),
    button: { text: 'Try it with pretend money', url: to(pick.practice) },
    idea: pick.symbol,
    keys: [ideaKey(pick.idea.company), ...why.flatMap((l) => l.key ?? [])],
  };
}

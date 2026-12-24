/**
 * The one goal message a day: where the reader stands against their own goal, one company worth a look
 * with its evidence, what could go wrong with it, and one next step. Written by code from typed figures.
 *
 * Nothing calls this yet: it has no sender, no schedule and no switch.
 *
 * The caller hands over figures, never sentences, so no promise and no instruction to trade can come in
 * from outside. A figure with no source, no real day, a day still to come or an old day is left out. The
 * company is never one the reader holds or watches, so the link names nothing from their own book, and the
 * message carries no other address about a company.
 */
import { formatWholeCurrency } from '@/lib/format';
import { moneyNamed } from '@/lib/money-named';
import { escapeHtml as esc } from '@/lib/notifications/telegram-templates';
import { tradeCurrency } from '@/lib/symbols';
import { paperBotHref, readPaperBotStart } from '@/lib/trading/paper-bot-link';
import { sessionLabel } from '@/lib/world/text';

/** An idea is not shown again for four weeks. */
export const REPEAT_DAYS = 28;
/** Prices and totals older than this are not today's, the same limit as the goal line in the weekly report. */
const PRICE_DAYS = 5;
/** Evidence older than a quarter is not a reason to look today. */
const FACT_DAYS = 100;
/** Home with the goal card's editor open, where a reader sets one. */
export const GOAL_PATH = '/?goal=1#goal';

/** Where a figure comes from and the day it is for, as YYYY-MM-DD. */
export interface Dated {
  source: string;
  on: string;
}

/** What a setup like this did next in the pretend-money test, with its count whatever its size. */
export type SetupRecord = Dated & {
  /** How many were up after costs, out of how many. */
  rose: number;
  of: number;
  days: number;
  /** The worst one's move in percent, when it was a fall. */
  worst: number | null;
  /** True only once the test has shown it does better than simply holding. */
  beatsHolding: boolean;
};

/** One reason to look. `key` is the filing or story it came from, as the other reads record what they showed. */
export type Reason = Dated & { key?: string } & (
    | { kind: 'insiders'; people: number; usd: number; since: string }
    | { kind: 'revenue'; pct: number; period: string }
    | { kind: 'setup'; score: number; word: 'strong setup' | 'watch setup'; record?: SetupRecord }
  );

export type Risk = Dated & (
  | { kind: 'results'; due: string }
  | { kind: 'run'; pct: number; days: number }
  | { kind: 'revenue'; pct: number; period: string }
);

export interface Idea {
  symbol: string;
  company: string;
  industry: string | null;
  price: (Dated & { value: number; change: number | null }) | null;
  reasons: Reason[];
  risks: Risk[];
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
  standing: {
    status: 'ahead' | 'behind' | 'on_path' | 'reached' | 'date_passed' | 'no_path' | 'no_figure';
    /** The reader's total less the path's figure that day. */
    difference: number | null;
    /** What the total gained or lost on that day. */
    dayChange: number | null;
    /** The closing prices the total rests on. */
    on: string;
  } | null;
}

export interface GoalNoteInput {
  /** The Sydney day it is written for. */
  date: string;
  /** "unread" is a failed read, which is never told as "no goal". */
  goal: GoalSet | { state: 'not_set' } | { state: 'unread' };
  /** The reader was already asked, once, to set a goal. */
  invited: boolean;
  /** Everything the reader holds or watches. */
  own: OwnName[];
  /** The best first. */
  ideas: Idea[];
  /** Every company this message showed before, with the day. */
  past: Array<{ symbol: string; on: string }>;
  /** The keys of what the morning, midday and evening reads already showed. */
  shown: string[];
}

export interface GoalNote {
  kind: 'idea' | 'quiet' | 'invite';
  /** One Telegram message, in its HTML. */
  text: string;
  button: { text: string; url: string } | null;
  /** The company shown, for the next days' `past`. */
  idea: string | null;
  /** What it showed, so that a later read does not show it again. */
  keys: string[];
}

const DAY = 86_400_000;
const at = (day: string) => Date.parse(`${day}T12:00:00Z`);
const isDay = (day: unknown): day is string => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(at(day)) && new Date(at(day)).toISOString().startsWith(day);
const age = (on: string, date: string) => Math.round((at(date) - at(on)) / DAY);
const dated = (f: Dated, date: string, most: number) => Boolean(f.source?.trim()) && isDay(f.on) && age(f.on, date) >= 0 && age(f.on, date) <= most;
const count = (n: number) => Number.isInteger(n) && n > 0;
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

const bold = (text: string) => `<b>${esc(text)}</b>`;
/** "Wed 23 Dec". */
const dayLabel = (day: string) => sessionLabel(day).replace(',', '');
const from = (f: Dated) => ` (${esc(f.source.trim())}, ${dayLabel(f.on)})`;
const pct = (n: number) => `${Math.abs(n).toFixed(Math.abs(n) < 10 ? 1 : 0).replace(/\.0$/, '')}%`;
/** Whole money with its currency named: "A$2,300", "US$2,300". */
const money = (value: number, currency: string) => `${currency === 'USD' ? 'US' : ''}${formatWholeCurrency(value, currency)}`;
const millions = (usd: number) => (usd >= 1e6 ? `US$${(usd / 1e6).toFixed(1).replace(/\.0$/, '')}M` : money(usd, 'USD'));
const setups = (n: number, word: string) => `${n.toLocaleString('en-AU')} ${word}${n === 1 ? '' : 's'}`;

/** The goal in one line: how far ahead or behind, against what, at which day's prices. */
function goalLine(goal: GoalSet | { state: 'unread' }, date: string): string {
  if (goal.state === 'unread') return 'Your goal could not be read today.';
  const rate = goal.kind === 'yearly_rate';
  const aim = `${rate ? `${pct(goal.target)} a year` : money(goal.target, goal.currency)}${goal.by && isDay(goal.by) ? ` by ${new Date(at(goal.by)).toLocaleDateString('en-AU', { month: 'short', year: 'numeric', timeZone: 'UTC' })}` : ''}`;
  const plain = `Your goal: ${aim}.`;
  const s = goal.standing;
  if (!s || s.status === 'no_figure' || !dated({ source: 'prices', on: s.on }, date, PRICE_DAYS)) return [plain, 'Your total could not be worked out today.'].join(' ');

  const path = `your path ${rate ? 'of' : 'to'} ${aim}`;
  const when = `, at ${dayLabel(s.on)} closing prices.`;
  const gap = finite(s.difference) ? money(Math.abs(s.difference), goal.currency) : null;
  const where =
    s.status === 'reached' ? `You have reached your goal of ${aim}${when}`
    : s.status === 'on_path' ? `You are on ${path}${when}`
    : s.status === 'date_passed' ? 'The date you set for your goal has passed.'
    : (s.status === 'ahead' || s.status === 'behind') && gap ? `${gap} ${s.status} ${s.status === 'ahead' ? 'of ' : ''}${path}${when}`
    : plain;
  // Once a day's close has been told it is not told again: over a weekend the last close is not news.
  const moved = where.endsWith(when) && finite(s.dayChange) && Math.abs(s.dayChange) >= 1 && age(s.on, date) <= 1;
  return moved ? [where, `${s.dayChange! > 0 ? 'Up' : 'Down'} ${money(Math.abs(s.dayChange!), goal.currency)} that day.`].join(' ') : where;
}

const revenue = (f: { pct: number; period: string }) => `Revenue ${f.pct > 0 ? 'up' : 'down'} ${pct(f.pct)} on a year earlier in ${esc(f.period)}`;

/** A reason in words, or null when its own figures do not make sense. */
function reasonText(r: Reason, date: string): string | null {
  if (r.kind === 'insiders') {
    if (!count(r.people) || !(finite(r.usd) && r.usd > 0) || !isDay(r.since) || age(r.since, date) < 0) return null;
    return `${r.people} company ${r.people === 1 ? 'insider' : 'insiders'} bought ${millions(r.usd)} of its shares since ${dayLabel(r.since)}`;
  }
  if (r.kind === 'revenue') return finite(r.pct) && r.pct > 0 && r.period.trim() ? revenue(r) : null;
  return finite(r.score) && r.score >= 0 && r.score <= 100 ? `Lyra's score is ${Math.round(r.score)} of 100, a ${r.word}` : null;
}

function riskText(r: Risk, date: string): string | null {
  if (r.kind === 'results') return isDay(r.due) && age(r.due, date) <= 0 ? `Results are due ${dayLabel(r.due)} and can move it sharply either way` : null;
  if (r.kind === 'revenue') return finite(r.pct) && r.pct < 0 && r.period.trim() ? revenue(r) : null;
  if (!finite(r.pct) || !count(r.days) || Math.abs(r.pct) < 0.05) return null;
  return r.pct > 0 ? `Already up ${pct(r.pct)} in ${r.days} days, so some of a rise may be behind it` : `Down ${pct(r.pct)} in ${r.days} days, and it can keep falling`;
}

const goodRecord = (r: SetupRecord | undefined, date: string): r is SetupRecord =>
  Boolean(r) && dated(r!, date, FACT_DAYS) && count(r!.of) && Number.isInteger(r!.rose) && r!.rose >= 0 && r!.rose <= r!.of && count(r!.days);

interface Pick {
  symbol: string;
  idea: Idea;
  peer: OwnName | undefined;
  why: string[];
  wrong: string[];
  keys: string[];
}

/** The first idea that is new to this reader and has both a reason and a risk, one tied to a name of theirs before any other. */
function pickIdea({ date, own, ideas, past, shown }: GoalNoteInput): Pick | null {
  const plain = (text: string | null | undefined) => (text ?? '').trim().toLowerCase();
  const symbols = new Set(own.map((n) => n.symbol.trim().toUpperCase()));
  // Two share classes are one company.
  const companies = new Set(own.map((n) => plain(n.company)).filter(Boolean));
  const recent = new Set(past.filter((p) => !isDay(p.on) || age(p.on, date) < REPEAT_DAYS).map((p) => p.symbol.trim().toUpperCase()));
  const told = new Set(shown);

  const ready = ideas.flatMap((idea): Pick[] => {
    const symbol = readPaperBotStart({ symbol: idea.symbol })?.symbol;
    if (!symbol || !idea.company.trim() || symbols.has(symbol) || companies.has(plain(idea.company)) || recent.has(symbol)) return [];
    const why: string[] = [];
    const wrong: string[] = [];
    const keys: string[] = [];
    for (const r of idea.reasons) {
      const text = dated(r, date, FACT_DAYS) && !(r.key && told.has(r.key)) ? reasonText(r, date) : null;
      if (!text) continue;
      why.push(`• ${text}${from(r)}`);
      if (r.key) keys.push(r.key);
      if (r.kind !== 'setup' || !goodRecord(r.record, date)) continue;
      const { rose, of, days, worst, beatsHolding } = r.record;
      why.push(
        `• Pretend-money test: ${rose.toLocaleString('en-AU')} of ${setups(of, r.word)} ${of === 1 ? 'was' : 'were'} up after costs ${days} days later${from(r.record)}`,
        ...(beatsHolding ? [] : ['• That is not yet shown to beat simply holding']),
        '• Past results do not predict the next one',
      );
      if (finite(worst) && worst < 0) wrong.push(`• The worst of ${of === 1 ? 'that test' : `those ${of.toLocaleString('en-AU')}`} fell ${pct(worst)}${from(r.record)}`);
    }
    const against = idea.risks.flatMap((r) => {
      const text = dated(r, date, FACT_DAYS) ? riskText(r, date) : null;
      return text ? [`• ${text}${from(r)}`] : [];
    });
    wrong.unshift(...against);
    if (!why.length || !wrong.length) return [];
    return [{ symbol, idea, peer: own.find((n) => plain(n.industry) && plain(n.industry) === plain(idea.industry)), why, wrong, keys }];
  });
  return ready.find((p) => p.peer) ?? ready[0] ?? null;
}

/** "🔺 Harbourline (HLSX) US$118.40 (+1.8%)", then the day and source of the price. */
function nameLine({ symbol, idea }: Pick, date: string): string {
  const name = `${bold(idea.company.trim().slice(0, 40))} (${esc(symbol)})`;
  const p = idea.price;
  if (!p || !finite(p.value) || p.value <= 0 || !dated(p, date, PRICE_DAYS)) return name;
  const flat = finite(p.change) && Math.abs(p.change) < 0.05;
  const mark = !finite(p.change) ? '' : flat ? '➖ ' : p.change > 0 ? '🔺 ' : '🔻 ';
  const move = !finite(p.change) ? '' : flat ? ' (0.0%)' : ` (${p.change > 0 ? '+' : '-'}${Math.abs(p.change).toFixed(1)}%)`;
  return `${mark}${name} ${moneyNamed(p.value, tradeCurrency(symbol))}${move}\n${esc(p.source.trim())}, ${dayLabel(p.on)} close`;
}

/** The message for this reader today, or null when there is none to send. */
export function composeGoalNote(input: GoalNoteInput, app: string): GoalNote | null {
  const { date, goal } = input;
  if (!isDay(date)) return null;
  const head = `🧭 ${bold('Lyra goal')} · ${dayLabel(date)}`;
  const foot = '<i>Research, not financial advice · You decide</i>';
  const said = (parts: string[][]) => parts.map((lines) => lines.join('\n')).join('\n\n');
  const to = (path: string) => new URL(path, app).href;

  if (goal.state === 'not_set') {
    if (input.invited) return null;
    return {
      kind: 'invite',
      text: said([[head, 'You have not set a goal yet.', 'Set one and Lyra can tell you each day where you stand against it, with one company worth a look.', 'Lyra asks this once.'], [foot]]),
      button: { text: 'Set a goal', url: to(GOAL_PATH) },
      idea: null,
      keys: [],
    };
  }

  const top = [head, goalLine(goal, date)];
  const pick = pickIdea(input);
  if (!pick) return { kind: 'quiet', text: said([top, ['💡 Nothing new worth a look today.'], [foot]]), button: null, idea: null, keys: [] };

  const { peer, idea } = pick;
  const tie = peer ? [`Same industry as ${esc(peer.company?.trim() || peer.symbol)}, which you ${peer.held ? 'hold' : 'watch'}: ${esc(idea.industry!.trim())}.`] : [];
  return {
    kind: 'idea',
    text: said([top, [`💡 ${bold('Worth a look')}`, nameLine(pick, date), ...tie, ...pick.why], [`⚖️ ${bold('What could go wrong')}`, ...pick.wrong], [foot]]),
    button: { text: 'Try it with pretend money', url: to(paperBotHref(pick.symbol)) },
    idea: pick.symbol,
    keys: pick.keys,
  };
}

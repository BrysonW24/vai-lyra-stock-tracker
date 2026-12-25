/**
 * A goal message read back from the words it was sent in. The message is kept as its words and nothing else, so this
 * is the only place its figures can come from: a figure the words do not give is left out, never worked out again and
 * shown as if it had been said. Pure. The words are `composeGoalNote`'s (lib/circle/goal-note.ts); the test beside this
 * reads back a real one, so a change to its wording that this cannot follow fails there.
 */

/** A line of the message, with the source and day it was given. */
export interface SaidLine {
  text: string;
  source: string | null;
  /** "22 Dec", as it was said. */
  on: string | null;
}

export interface SaidIdea {
  symbol: string;
  company: string;
  price: string | null;
  /** The move on the day of that price, in percent. */
  move: number | null;
  /** Where the price was from, and the day of that close as YYYY-MM-DD. */
  priceSource: string | null;
  closeOn: string | null;
  tie: { company: string; how: 'held' | 'watched' } | null;
  setups: { rose: number; of: number; days: number; limit: string; source: string | null; on: string | null } | null;
  /** How far the worst of those setups fell, in percent, as a positive number. */
  worst: number | null;
  insiders: { people: number; bought: string; since: string; source: string | null } | null;
  /** The run before the message: negative for a fall. `on` is the close it ends at, which can differ from the price's. */
  run: { pct: number; days: number; on: string | null } | null;
  /** The reasons and the risks with no picture of their own, as they were said. */
  why: SaidLine[];
  wrong: SaidLine[];
}

export type SaidMessage =
  | { kind: 'idea'; idea: SaidIdea }
  /** Lyra could not look for a company that day. */
  | { kind: 'unread'; lines: string[] }
  /** No company: a weekend, nothing new, or words this cannot read. The words are shown as they were sent. */
  | { kind: 'words'; lines: string[] };

const HEAD = 'Lyra goal · ';
const WORTH = '💡 Worth a look';
const WRONG = '⚖️ What could go wrong';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "21 Dec" as YYYY-MM-DD: the last day of that name that is not after the message. */
export function dayBefore(said: string, message: string): string | null {
  const [, day, month] = /(\d{1,2}) ([A-Za-z]{3})/.exec(said) ?? [];
  const at = MONTHS.indexOf((month ?? '').toLowerCase());
  if (!day || at < 0) return null;
  const year = Number(message.slice(0, 4));
  return [year, year - 1].map((y) => `${y}-${String(at + 1).padStart(2, '0')}-${day.padStart(2, '0')}`).find((iso) => iso <= message) ?? null;
}

/** "• 2 insiders bought (SEC Form 4, 22 Dec)" without its bullet, its source or its day. */
function saidLine(line: string): SaidLine {
  const [, text, source, on] = /^• (.+?)(?: \(([^()]+), (\d{1,2} [A-Za-z]+)(?: close)?\))?$/.exec(line) ?? [];
  return { text: text ?? line.replace(/^• /, ''), source: source ?? null, on: on ?? null };
}

const whole = (text: string) => Number(text.replace(/,/g, ''));
/** The emoji a phone message opens a line with is not drawn on a page. */
const plain = (line: string) => line.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '');

function readIdea(sections: string[], symbol: string, day: string): SaidIdea | null {
  const [, nameLine = '', ...under] = (sections.find((s) => s.startsWith(`${WORTH}\n`)) ?? '').split('\n');
  const risks = sections.find((s) => s.startsWith(`${WRONG}\n`))?.split('\n').slice(1) ?? [];
  // The ticker is kept beside the words, so the name is what comes before it, whatever brackets it has of its own.
  const at = nameLine.lastIndexOf(` (${symbol})`);
  if (at < 1 || !risks.length) return null;
  const figures = nameLine.slice(at + symbol.length + 3);
  const [, price, , moved] = /^ (\S+)( \(([+-]?[\d.]+)%\))?/.exec(figures) ?? [];
  const foot = sections.flatMap((s) => /^Prices: (.+), \S+ (\d{1,2} [A-Za-z]+) close$/m.exec(s)?.slice(1) ?? []);
  const own = /\(([^()]+), (\d{1,2} [A-Za-z]+) close\)$/.exec(figures)?.slice(1) ?? [];
  const [priceSource, closeSaid] = own.length ? own : foot;

  const idea: SaidIdea = {
    symbol, company: plain(nameLine.slice(0, at)), price: price ?? null, move: moved === undefined ? null : Number(moved),
    priceSource: priceSource ?? null, closeOn: closeSaid ? dayBefore(closeSaid, day) : null,
    tie: null, setups: null, worst: null, insiders: null, run: null, why: [], wrong: [],
  };
  for (const line of under) {
    const tie = /^Same industry as (.+), which you (hold|watch)$/.exec(line);
    if (tie) {
      idea.tie = { company: tie[1]!, how: tie[2] === 'hold' ? 'held' : 'watched' };
      continue;
    }
    const said = saidLine(line);
    const setups = /^([\d,]+) of ([\d,]+) .+ like this (?:was|were) up after costs (\d+) trading days later, (?:and |but )?(.+)$/.exec(said.text);
    const insiders = /^(\d+) insiders? bought (\S+) of shares, filed since (.+)$/.exec(said.text);
    if (setups) idea.setups = { rose: whole(setups[1]!), of: whole(setups[2]!), days: Number(setups[3]), limit: setups[4]!.charAt(0).toUpperCase() + setups[4]!.slice(1), source: said.source, on: said.on };
    else if (insiders) idea.insiders = { people: Number(insiders[1]), bought: insiders[2]!, since: insiders[3]!, source: said.source };
    else idea.why.push(said);
  }
  for (const line of risks) {
    const said = saidLine(line);
    const worst = /^The worst of .+ fell ([\d.]+)%$/.exec(said.text);
    const run = /^(Already up|Down) ([\d.]+)% in (\d+) days/.exec(said.text);
    if (run) idea.run = { pct: Number(run[2]) * (run[1] === 'Down' ? -1 : 1), days: Number(run[3]), on: said.on ? dayBefore(said.on, day) : idea.closeOn };
    else {
      if (worst) idea.worst = Number(worst[1]);
      idea.wrong.push(said);
    }
  }
  return idea;
}

/** `symbol` is the company kept beside the words, null on a day with none. `day` is the message's own, in Sydney. */
export function readSaid(body: string, symbol: string | null, day: string): SaidMessage {
  const sections = body.split('\n\n').map((section) => section.trim()).filter(Boolean);
  const idea = symbol ? readIdea(sections, symbol, day) : null;
  if (idea) return { kind: 'idea', idea };
  // The page names the message and its day itself, and carries the last line of every message in its own foot.
  const lines = sections.flatMap((section) => section.split('\n')).map(plain).filter((line) => !line.startsWith(HEAD) && !line.startsWith('Research, not financial advice'));
  return { kind: lines.some((line) => line.startsWith('Lyra could not look for a company')) ? 'unread' : 'words', lines };
}

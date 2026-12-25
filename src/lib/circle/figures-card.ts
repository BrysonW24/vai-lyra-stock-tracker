/**
 * The chat's reply when no model can write an answer: the figures for what was asked about, in the short
 * look of the other chat messages (the "Cannot write an answer" frame of the 21 Dec mock). Code only: every
 * figure is one the world board or the price read worked out, and each row says the day it is for.
 */
import { RESEARCH_SUFFIX } from '@/lib/notifications/templates';
import { escapeHtml } from '@/lib/notifications/telegram-templates';
import { tickerWords } from '@/lib/ticker-words';
import type { InstrumentMove } from '@/lib/world/compute';
import { WORLD_INSTRUMENTS, WORLD_THEMES } from '@/lib/world/instruments';
import { dayPeriod, formatChange, sessionLabel, unfinishedWords } from '@/lib/world/text';

/**
 * Why no answer can be written. Each is its own message: "in a few minutes" alone is only true of `busy`.
 * `unsure` is when the providers did not say which it is, so the reply covers both, in the app's words (ai/failures.ts).
 */
export type CannotWrite = 'busy' | 'used_up' | 'unsure' | 'off';

const HEAD: Record<CannotWrite, string> = {
  busy: "I can't write an answer just now",
  used_up: "Today's free answers are used up for everyone",
  unsure: "Lyra's free answers are busy or used up for the moment",
  off: "I can't write answers yet",
};

const WHEN: Record<CannotWrite, string> = {
  busy: 'Ask again in a few minutes.',
  used_up: 'They come back at 11am Sydney (10am in winter).',
  unsure: 'Try again in a few minutes - the daily allowance resets at 11am Sydney time (10am in winter).',
  off: "Lyra's free AI isn't switched on yet.",
};

/** The line in place of figures, when nothing asked about could be read. */
const NO_FIGURES = '/world shows every market right now.';

export const MAX_FIGURE_ROWS = 6;

export interface FiguresCard {
  /** For Telegram, HTML mode. */
  html: string;
  /** The same words with no markup: what is kept as the chat's own turn. */
  text: string;
  /** A second try can help: not once the day is used up, or while the free AI is off. */
  askAgain: boolean;
}

/** A code a reader would know: NVDA, not 005930.KS. */
const PLAIN_CODE = /^[A-Z]{1,5}$/;

/** A few words on what a company does: Lyra's own words for it, else the first plain theme it sits in. */
function whatItDoes(symbol: string): string | null {
  const known = tickerWords(symbol).what;
  if (known) return known;
  const themes = WORLD_INSTRUMENTS.find((entry) => entry.symbol === symbol)?.themes ?? [];
  const theme = themes.map((id) => WORLD_THEMES[id]).find((label) => label && !label.includes(':'));
  if (!theme) return null;
  return theme === theme.toUpperCase() ? theme : theme.toLowerCase();
}

/** What is said of a figure that is not a close yet, or null when it is one. */
const goingOn = (move: InstrumentMove): string | null => (move.trading ? 'still trading' : unfinishedWords(move));

function row(move: InstrumentMove, day: string | null): string | null {
  if (move.change1d === null || !Number.isFinite(move.change1d)) return null;
  const figure = formatChange(move.change1d, move.unit);
  // A change that prints as zero is not marked as a rise.
  const mark = /[1-9]/.test(figure) ? (move.change1d > 0 ? '🔺 ' : '🔻 ') : '';
  const going = goingOn(move);
  const ownDay = !going && day !== null && move.session !== day ? ` · ${sessionLabel(move.session)}` : '';
  const when = escapeHtml(`${dayPeriod(move)}${going ? `, ${going}` : ''}${ownDay}`);
  if (move.kind === 'index') return `${mark}<b>${escapeHtml(`${move.market} (${move.label}) ${figure}`)}</b> ${when}`;
  if (move.kind !== 'stock' && move.kind !== 'fund') return `${mark}<b>${escapeHtml(`${move.label} ${figure}`)}</b> ${when}`;
  const name = tickerWords(move.symbol).name ?? move.label;
  const about = [PLAIN_CODE.test(move.symbol) && name.toUpperCase() !== move.symbol ? move.symbol : null, whatItDoes(move.symbol)].filter(Boolean).join(', ');
  return `${mark}<b>${escapeHtml(name)}</b>${about ? ` (${escapeHtml(about)})` : ''} ${escapeHtml(figure)} ${when}`;
}

/** The day most of the finished rows are for; on a tie, the later one. A row for another day says its own. */
function sharedDay(moves: InstrumentMove[]): string | null {
  const tally = new Map<string, number>();
  for (const move of moves) if (!goingOn(move) && move.change1d !== null) tally.set(move.session, (tally.get(move.session) ?? 0) + 1);
  return [...tally.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1))[0]?.[0] ?? null;
}

const plain = (html: string): string =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

/** The reply for these moves, in the order given, one row a name. */
export function figuresCard(moves: InstrumentMove[], why: CannotWrite): FiguresCard {
  const seen = new Set<string>();
  const unique = moves.filter((move) => (seen.has(move.symbol) ? false : Boolean(seen.add(move.symbol))));
  const day = sharedDay(unique);
  const rows = unique
    .map((move) => row(move, day))
    .filter((line): line is string => line !== null)
    .slice(0, MAX_FIGURE_ROWS);
  const dated = rows.length > 0 && day !== null ? `${escapeHtml(sessionLabel(day))} close · ` : '';
  // The head and the lines under the rows are this file's own words: no markup in them to escape.
  const html = [`<b>${HEAD[why]}</b>`, '', ...(rows.length ? rows : [NO_FIGURES]), WHEN[why], `<i>${dated}${RESEARCH_SUFFIX}</i>`].join('\n');
  return { html, text: plain(html), askAgain: why === 'busy' || why === 'unsure' };
}

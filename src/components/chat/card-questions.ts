/**
 * What each card's "Ask about this" row asks, in one place (ask-next-steps-v3.html). A question is here only when Ask
 * is given what answers it, and a card with nothing to ask gets null, so it has no row. None is about the score.
 *
 * Not here: "Why am I ahead of the S&P 500?". Ask is not given that comparison, so it could not answer.
 *
 * `answers` is whether Ask has this reader's real figures: never on example data. The two about what a reader owns or
 * follows are only for a signed-in account, since a list kept on the device stays there until its owner says yes.
 */
import type { CardAsk, CardFacts } from '@/lib/launcher-events';
import type { DayParts } from '@/lib/portfolio-figures';
import type { DashboardData } from '@/types/scanner';

type Page = Pick<DashboardData, 'mode' | 'lookAround'>;

const answers = ({ mode }: Page) => mode !== 'demo';
const signedIn = ({ mode, lookAround }: Page) => mode === 'supabase' && lookAround !== true;

/** Ones to watch: about the first name on it. `facts` is the answer, when the card holds it. */
export const askOnesToWatch = (page: Page, first: string | undefined, facts?: CardFacts): CardAsk | null =>
  first && answers(page) ? { card: 'Ones to watch', question: `Why is ${first} on this list?`, about: first, ...(facts ? { facts } : {}) } : null;

/** Biggest moves in what Lyra scans. */
export const askWhatMoved = (page: Page): CardAsk | null =>
  answers(page) ? { card: 'Biggest moves', question: 'What moved the market today?', about: 'the market' } : null;

export const askNamesYouWatch = (page: Page): CardAsk | null =>
  signedIn(page) ? { card: 'Names you watch', question: 'What changed on my watchlist?', about: 'your watchlist' } : null;

export const askComingUp = (page: Page): CardAsk | null =>
  answers(page) ? { card: 'Coming up', question: 'What is on the calendar this week?', about: 'this week' } : null;

/** Past your limit, on Home: about one holding, by the two figures on the card. Never what to do with it. */
export const askPastLimit = (page: Page, symbol: string): CardAsk | null =>
  signedIn(page) ? { card: 'Past your limit', question: `How much of my portfolio is ${symbol}, and what limit did I set?`, about: symbol } : null;

/**
 * A stock page: what came after its last results. With no dated results held, why it is one to watch, if it is. With
 * neither, what Lyra has on record: Ask is given every scanned name's own row, so each of their pages has a question.
 */
export function askStock(page: Pick<Page, 'mode'>, symbol: string, { results, reasons }: { results: boolean; reasons: boolean }): CardAsk | null {
  if (!answers(page)) return null;
  if (!results && !reasons) return askOnRecord(symbol, symbol);
  return { card: symbol, question: results ? 'What changed since its last results?' : `Why is ${symbol} one to watch?`, about: symbol };
}

/** One name in Model Lab's list, the name a finding is about, or a stock with nothing newer to ask: what Lyra holds on it. Never on an example. */
export const askOnRecord = (card: string, symbol: string): CardAsk => ({ card, question: `What does Lyra have on record for ${symbol}?`, about: symbol });

/**
 * What moved your day: about the holding that moved it most. `dayOf` gives a scanned name's day in words ("today",
 * "on Thursday"), or null for a name the scan does not read: Ask has no move for that one, so it is not asked about.
 */
export function askYourDay(page: Page, card: string, pushes: DayParts['pushes'], dayOf: (symbol: string) => string | null): CardAsk | null {
  const most = [...pushes].sort((a, b) => Math.abs(b.money) - Math.abs(a.money))[0];
  const day = most && most.money !== 0 ? dayOf(most.symbol) : null;
  return most && day && signedIn(page) ? { card, question: `Why did ${most.symbol} move ${day}?`, about: most.symbol } : null;
}

'use client';

import type { CompanyResearch } from '@/lib/ai/company-research';
import { AnswerMade as AnswerMadeFold } from '@/components/chat/AnswerMade';
import { readAnswerMade, type AnswerMade } from '@/lib/ai/answer-made';
import { ResearchNotes } from './ResearchNotes';
import { dayInWords, localDayIso } from '@/lib/local-day';
import { clockIn, deviceTimezone, nextUtcMidnightClock, zonePlace } from '@/lib/timezone';
import { Suspense, lazy, useEffect, useRef, useState, type ComponentType, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { accountSave } from '@/lib/account-save';
import { bumpAiUsage } from '@/lib/usage-store';
import Link from 'next/link';
import { X, ArrowUp, ArrowUpRight, Check, ChevronRight, FlaskConical, KeyRound, Loader2, Newspaper, NotebookPen, RotateCcw, SquarePen, Star, TrendingUp, Undo2 } from 'lucide-react';
import { AiCompanies } from '@/components/AiCompanies';
import { BrandLogo } from '@/components/BrandLogo';
import { Action, GroupLabel, ICON, IconTile, ListCard, Notice, PlainRow, TextAction, TickerRow, kitLabelClass } from '@/components/ScreenKit';
import { PageHeader, SwitchRow, TextField } from '@/components/ScreenKitForms';
import { TickerLogo } from '@/components/TickerLogo';
import { useKeyboardSize } from '@/components/practice/PinnedFoot';
import { loadAi, loadProfile, loadAgent, type AiSettings } from '@/lib/account';
import { addLocalWatchItem, loadLocalWatchlist, removeLocalWatchItem } from '@/lib/local-watchlist';
import { addLocalHolding, loadLocalHoldings, removeLocalHolding } from '@/lib/local-portfolio';
import { addLocalTradeLog, undoLocalTradeLog, LOCAL_TRADE_ID_PREFIX } from '@/lib/local-trades';
import { markLocalChangeUndone, noteLocalChange } from '@/lib/local-changes';
import { tradeCurrency } from '@/lib/symbols';
import { listingProblem, NOT_COVERED } from '@/lib/request-quote';
import { panelClass } from '@/lib/ui';
import { Sentences } from '@/components/Sentences';
import { AnswerCard, LineChart, NextSteps, type NextStep } from '@/components/ScreenKitCards';
import { AskFeedback, OpenIssue, type FeedbackDraft } from '@/components/feedback/AskFeedback';
import { useModalDialog } from '@/components/useModalDialog';
import { askAgain, feedbackAsked } from '@/lib/feedback/asked';
import { readChannel } from '@/lib/feedback/channel';
import { rememberAccount } from '@/lib/feedback/own';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';
import { loadSavedPrompts, toggleSavedPrompt } from '@/lib/saved-prompts';
import type { ChatProfile } from '@/lib/ai/chat-context';
import { usePathname } from 'next/navigation';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { loadShareBook, saveShareBook } from '@/lib/ai/share-book';
import { FREE_MODEL_HOSTS } from '@/lib/ai/companies';
import { whoAnswersReader } from '@/lib/ai/who-answers';
import { soloHoldingsForModel, soloWatchForModel } from '@/lib/ai/solo-book';
import { withoutTradeTurns } from '@/lib/ai/trade-turns';
import { isTypedPair } from '@/lib/trading/trade-intent';
import { explicitlyAsked, offerText } from '@/lib/ai/action-offer';
import { RichText } from '@/components/chat/RichText';
import { AnswerScoreLabel } from '@/components/chat/AnswerScoreLabel';
import { cardChatReader, forgetCardChat, keepCardChat, keptCardChat, sameAsk } from '@/components/chat/card-answers';
import { ASK_PATH, rememberPage } from '@/components/chat/ask-from';
import type { CameFrom } from '@/components/chat/came-from';
import { forgetChat, joinChat, keepChat, keptChat, newChatId, onKeptChat, reopenChat, settleChat, withLate, type KeptChat } from '@/components/chat/kept-chat';
import { figureStarters, pageStarters, starterQuestions } from '@/components/chat/starters';
import { ASK_WAIT_MS, STATUS_WAIT_MS, askBody, failureLines, lostReason, refusedReason, type AskFailure } from '@/components/chat/ask-request';
import { factsAsText } from '@/components/chat/card-facts';
import { CompanyRows } from '@/components/chat/CompanyRows';
import { IdeaEvidence } from '@/components/chat/IdeaEvidence';
import { priceLines, scoreDays, wordsBesideRows } from '@/components/chat/row-words';
import type { CompanyRow } from '@/lib/ai/small-company-rows';
import { PretendTradeSheet } from '@/components/practice/PretendTradeSheet';
import type { IdeaAnswer } from '@/lib/ai/idea-question';
import type { CardAsk, CardFacts } from '@/lib/launcher-events';

interface ProposedAction {
  type: 'add_watchlist' | 'add_portfolio' | 'log_trade' | 'set_level';
  symbol: string;
  /** set_level: the price Lyra checks, and the watch row it changes with the level it has now (absent: not watched yet). */
  level?: number;
  watch?: { id: string; level: number | null };
  /** set_level: the reader's settings send no alert at it, so it is called a level, not an alert. */
  silent?: boolean;
  /** The card's name row: company and industry, and the scan's score (null: not scored). */
  company?: string;
  score?: number | null;
  /** The day of the close the score is from. */
  scoredDay?: string;
  /** 'sell': a sale the reader says they made. It always carries the typed shares and price. */
  side?: 'buy' | 'sell';
  notional?: number;
  typedShares?: number;
  typedPrice?: number;
  typedFee?: number;
  typedDate?: string;
  estShares?: number;
  estPrice?: number;
  /** ISO instant of that price. */
  estPriceAsOf?: string;
  /** Who the price came from, as the quote gave it. */
  estPriceSource?: string;
}

/**
 * A link inside a 12px line, as the kit's SourceLine draws it: blue and underlined (WCAG 1.4.1), 44px to
 * tap by padding with the same margin taken back, so the line keeps its height.
 */
const INLINE_LINK = 'inline-block py-[calc((44px-1lh)/2)] -my-[calc((44px-1lh)/2)] text-blue-info underline underline-offset-2 hover:text-ink';

/** Said when an account undo's reply is missing or unreadable: the server may have done it, so nothing is claimed. */
// What Ask says when a reader asks to send feedback about Lyra, a sentence to a line.
const FEEDBACK_OFFER = ['I can post that on GitHub for you.', 'This is the text.'];
const FEEDBACK_WHAT = ['What should it say?', 'Type it like this: "Feedback: show the price before the market opens".', 'You see the exact post before anything goes up.'];
const FEEDBACK_ELSEWHERE = ['I cannot send feedback from here.', 'Open Explore, then tap Send feedback.'];
const MOST_FEEDBACK = 4000;
const FEEDBACK_TOO_LONG = ['That is too long for one post.', `It can be up to ${MOST_FEEDBACK.toLocaleString('en-AU')} characters.`];
const LOG_LABEL = 'Log a trade I made';
const UNDO_UNCONFIRMED = ["Lyra couldn't confirm the undo.", 'Check your trade log.'].join(' ');

const figure = (n: number, digits = 4) => n.toLocaleString('en-US', { maximumFractionDigits: digits });
/** Dollars in a sentence: whole as typed, "$180", and with its cents in full once it has any, "$182.40". */
const dollars = (n: number) => `$${Number.isInteger(n) ? figure(n) : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
/** A recorded price with its currency named: "US$180", "A$40.5", "70 GBP", or no symbol when Lyra could not tell the currency. */
const priceIn = (n: number, currency?: string) =>
  currency === 'USD' ? `US$${figure(n)}`
    : currency === 'AUD' ? `A$${figure(n)}`
      : currency && /^[A-Z]{3}$/.test(currency) ? `${figure(n)} ${currency}`
        : `${figure(n)} (currency not known)`;
/** A price level as the price alert card writes it, always with cents: "US$150.00". */
const levelIn = (n: number, currency?: string) =>
  priceIn(n, currency).replace(figure(n), n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 }));
/** A figure as a reader would type it into a box: no grouping, never an exponent. */
const typedForm = (n: number) => n.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 10 });

/** The quote's time in the reader's own zone, from their browser. */
function quoteTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'time unknown';
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(d);
}

/** What Confirm will write to the trade log, said before it is pressed. */
export function willRecord(action: ProposedAction, held?: { purchaseDate?: string; fee?: number } | null, entered?: { shares: number; price: number } | null): string {
  const shares = action.typedShares ?? entered?.shares;
  const price = action.typedPrice ?? entered?.price;
  if (action.side === 'sell') {
    if (!(shares && price && isTypedPair(shares, price))) return 'Enter the shares you sold and the price of each before confirming.';
    const fee = action.typedFee ? `, less a $${figure(action.typedFee, 2)} fee` : '';
    const day = action.typedDate ? `dated ${dayInWords(action.typedDate)}` : "with today's date";
    return `Records a sale of ${figure(shares, 4)} shares at ${dollars(price)}${fee}, ${day}: a sale you made, and no order is placed.`;
  }
  if (shares && price && isTypedPair(shares, price)) {
    const base = `Records ${figure(shares, 4)} shares at ${dollars(price)}`;
    // The trade row is always written with the TYPED day; a held name keeps the EARLIER of its own day and the typed one, or none when it has none (migration 131).
    const keepsHeld = Boolean(held?.purchaseDate && action.typedDate && action.typedDate > held.purchaseDate);
    const day = action.typedDate ? `dated ${dayInWords(action.typedDate)}` : "with today's date";
    const fee = action.typedFee ? `, plus a $${figure(action.typedFee, 2)} fee${held ? ' (added to the fees on this holding)' : ''}` : '';
    const note = keepsHeld ? ` You already hold ${action.symbol} from ${dayInWords(held!.purchaseDate!)}, so that holding keeps its earlier date.`
      : held && !held.purchaseDate && action.typedDate ? ` You already hold ${action.symbol} with no purchase day saved, so that holding still has none until you add it on Portfolio.` : '';
    return `${base}${fee}, ${day}.${note}`;
  }
  const reference = action.estShares && action.estPrice && action.estPriceSource && action.estPriceAsOf && !Number.isNaN(Date.parse(action.estPriceAsOf))
    ? ` Quote reference: about ${figure(action.estShares, 2)} shares at $${figure(action.estPrice)} (${action.estPriceSource}, ${quoteTime(action.estPriceAsOf)}). This is not the recorded fill.`
    : '';
  return `Enter the shares and actual fill price you paid before confirming. The record will use those entries with today's date.${reference}`;
}

const positiveDraft = (value?: string): number | null => {
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value?.trim() ?? '')) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};

interface AnswerRow {
  symbol: string;
  company?: string;
  score: number;
  /** The day of the close the score is from. */
  scoredDay?: string;
}

/** Which close the scores in an answer's rows are from. A small company's row says its own. */
const daysUnder = ({ rows }: Pick<ChatMessage, 'rows'>) => scoreDays((rows ?? []).map(({ scoredDay }) => scoredDay));

/** The small lines under an answer's rows, where their figures are from first. Undefined when there are none. */
function notesUnder(m: ChatMessage): string[] | undefined {
  if (m.idea || m.facts) return m.idea?.note ?? m.note;
  const { line } = daysUnder(m);
  const lines = [...priceLines(m.companies), ...(line ? [line] : []), ...(m.note ?? [])];
  return lines.length ? lines : undefined;
}

/** The Do and Go steps the chat route built by code for an answer. */
export interface CodeNext {
  doStep?: { type: 'add_watchlist'; symbol: string; label: string };
  goStep?: { label: string; href: string };
  /** The pretend trade an answer about one name offers first, and the reader's own trade after it. */
  tryStep?: { symbol: string; label: string };
  logStep?: { symbol: string; company?: string; score: number | null; scoredDay?: string };
}

/*
 * No "Sample data" tag on answers: no answer is built from sample data. The chat route answers nothing
 * in demo mode (provider_unavailable) and drops every sample row before grounding, figures-only
 * replies included, so there is nothing for the tag to mark.
 */

/**
 * The Learn links load with the first answer, not with every page: they bring the lessons and topics with
 * them. A load that fails (offline, or an old tab after a release) draws nothing and leaves the chat as it is.
 */
const LearnLinks = lazy(async (): Promise<{ default: ComponentType<{ question: string | null | undefined }> }> => {
  try {
    return { default: (await import('@/components/chat/LearnLinks')).LearnLinks };
  } catch {
    return { default: () => null };
  }
});

export interface ChatMessage {
  /** No answer yet to the question above, in a chat another has since joined: the chat it comes to, or 'lost' when none came. */
  waiting?: number | 'lost';
  commandGuide?: boolean;
  rows?: AnswerRow[];
  /** The small companies the answer names, each with what could go wrong. */
  companies?: CompanyRow[];
  research?: CompanyResearch[];
  /** A card's own answer: a row for each fact with its source, the last for what could go wrong. */
  facts?: CardFacts;
  /** One name with its price and what speaks for it and against it, written by code. */
  idea?: IdeaAnswer;
  /** How the answer was made, as the server's code says it: what was read, and what was not checked. */
  made?: AnswerMade;
  /** Code's lines on the names in the answer that got no row. */
  note?: string[];
  /** The first name's score at each close over 30 days, worked out by the engine. */
  chart?: { symbol: string; scores: number[]; lastDay: string };
  role: 'user' | 'assistant';
  content: string;
  /** The answer in full, when the rows took over part of it: sent back with the next question, never drawn. */
  said?: string;
  /** The reader asked to send feedback: the post they approve, and what became of it. */
  feedback?: FeedbackDraft;
  /** Keep feedback local even after dismissal, editing or posting. */
  feedbackTurn?: boolean;
  action?: ProposedAction;
  actionStatus?: 'proposed' | 'running' | 'done' | 'undone' | 'failed' | 'demo' | 'dismissed';
  /** Why it failed, when there is more to say than "try again". */
  actionError?: string;
  /** A page that fixes why it failed, drawn as a link row. */
  actionLink?: { href: string; label: string };
  undoId?: string;
  /** The share count and price the log took, once a trade is confirmed. */
  recorded?: { shares: number; price: number; currency?: string };
  /** What an undo said: its refusal, or what it left alone. Kept apart, so the logged line ("Took ... from your cash") stays. */
  undoNote?: string;
  /** What else happened to a logged trade, such as the cash being left alone. */
  actionNote?: string;
  qty?: string;
  price?: string;
  /** No model wrote this reply: it is the engine's own figures, printed when the free pool could not answer. */
  figuresOnly?: boolean;
  /** The hosted model could not answer, so Lyra's free model did - said under the reply, since the sheet promised otherwise. */
  freeStandIn?: boolean;
}

interface AiRuntimeStatus {
  hostedOpenAi: boolean;
  hostedOpenAiModel: string;
  sharedGoogle: boolean;
  // Per-user facts from /api/ai/status (2026-07-27 audit V5 fix). hostedAvailable = the deployment
  // has a hosted key AND this caller is included (every signed-in account is, with no trial).
  // Optional: the anonymous status shape omits them.
  hostedAvailable?: boolean;
  hostedKeyOnDeployment?: boolean;
  aiIncluded?: boolean;
  // The free pool of open models is on for this deployment (v0.140.0): anyone can chat with no key.
  freeAvailable?: boolean;
  // Whether a session exists (the signed-in status shape). With the fields above it is what
  // whoAnswersReader() needs to say, before anything is sent, who will answer this reader.
  authenticated?: boolean;
  // Whether a signed-in reader watches anything. Absent when it could not be read.
  watches?: boolean;
  // The day's free answers are spent. Then also the names the scan has figures for, one of them the reader watches, and
  // whether they hold any of them, for what figures can still say.
  freeUsedUp?: boolean;
  scanned?: string[];
  watched?: string;
  holds?: boolean;
  /** The UTC day this was read on: the free answers come back with the next one, page open or not. */
  readOn?: string;
}

const ACTION_LABEL: Record<ProposedAction['type'], string> = {
  add_watchlist: 'Add to watchlist',
  add_portfolio: 'Add to portfolio',
  log_trade: 'Log a trade · bought',
  set_level: 'Set a price alert',
};

interface ChatWidgetProps {
  open: boolean;
  onClose: () => void;
  /** The question of the card that opened Ask. It is asked once: the same card again shows the answer already given. */
  ask?: CardAsk;
  /** This page's own figures are among what Ask answers from (the economy pages), so the source line names them. */
  pageFigures?: boolean;
  /** Ask as a page of its own (/ask) and not a panel over one. */
  page?: AskPageSetting;
}

export interface AskPageSetting {
  /** The address sent with a question: the page the reader came from, or null when there is none. Never this page's own. */
  screen: string | null;
  /** The page Ask was opened from, or null. */
  from: CameFrom | null;
  /** Takes that page out of the question. */
  onForgetFrom: () => void;
}

type Status = 'idle' | 'sending' | 'error';

/** Browse-and-tap question categories - every prompt is answerable from the user's dashboard. */
/** With the book kept on the device the model cannot see it, so only questions the scan can answer are offered. */
const BOOK_FREE_CATEGORIES: { label: string; questions: string[] }[] = [
  { label: 'Start here', questions: ['What does the score mean?', 'Which names are strongest today?', 'Are any prime setups forming?'] },
  { label: 'Scores', questions: ['What are the top signals right now?', 'Which signals improved the most this scan?'] },
  { label: 'Coming up', questions: ['Any catalysts I should watch this week?', "What's the next big event on the calendar?"] },
  { label: 'Economy', questions: ["What's the market regime right now?"] },
];

const CATEGORIES: { label: string; questions: string[] }[] = [
  {
    label: 'Watchlist',
    questions: [
      "What's strongest in my watchlist right now?",
      'Which watchlist names are closest to their target?',
      'Are any of my watchlist setups confirming today?',
    ],
  },
  {
    label: 'Portfolio',
    questions: [
      'Summarise the risk in my portfolio.',
      'Which of my holdings has the lowest score?',
      'How is my portfolio doing overall?',
      'Where am I most concentrated?',
    ],
  },
  {
    label: 'Scores',
    questions: [
      'What are the top signals right now?',
      'Which signals improved the most this scan?',
      'Are any prime setups forming?',
      'What does the score mean?',
    ],
  },
  {
    label: 'Coming up',
    questions: [
      'Any catalysts I should watch this week?',
      "What's the next big event on my radar?",
      'Which of my names has a catalyst coming up?',
    ],
  },
  {
    label: 'Risk',
    questions: [
      "What's my biggest risk right now?",
      'Are any of my holdings looking overextended?',
      'How exposed am I to one theme?',
    ],
  },
  {
    label: 'Economy',
    questions: ["What's the market regime right now?", 'How does the economy affect my portfolio?'],
  },
];

/** What a kept conversation says of a change that was being saved when its page went: what became of it is not known here, so no card says it is waiting. */
const settled = (messages: ChatMessage[]): ChatMessage[] => messages.map((m) => (m.actionStatus === 'running' ? { ...m, actionStatus: 'dismissed' } : m));

/** Why a kept conversation's last question got no answer. An allowance used up on another day has come back since, so that one may be tried again. */
const stillFailed = (chat: KeptChat | null): AskFailure | null =>
  chat?.failed === 'budget' && localDayIso(new Date(chat.startedAt), 'UTC') !== localDayIso(new Date(), 'UTC') ? 'provider_unavailable' : (chat?.failed ?? null);

/**
 * Ask Lyra - a grounded research copilot. Reads the local AI settings (BYOK) and the
 * onboarding profile, posts the conversation to /api/ai/chat where it's joined to the
 * deterministic dashboard, and renders the reply. When no model is connected it shows a
 * calm "connect a model" state rather than a dead box. Lyra phrases; it never invents a
 * number and never gives advice - that guardrail lives server-side.
 */
export function ChatWidget({ open, onClose, ask, pageFigures = false, page }: ChatWidgetProps) {
  const onPage = page !== undefined;
  // The Ask page's conversation, where the reader left it. Memory only, so a page the server drew never has one.
  const [left] = useState(() => (onPage ? reopenChat() : null));
  const [ai, setAi] = useState<AiSettings | null>(null);
  const pathname = usePathname();
  // A post drawn here later must still know this page was opened for an account.
  useEffect(rememberAccount, []);
  const [runtime, setRuntime] = useState<AiRuntimeStatus | null>(null);
  const [profile, setProfile] = useState<ChatProfile>({});
  const [messages, setMessages] = useState<ChatMessage[]>(() => settled(left?.messages ?? []));
  /** Actions running now, by message index: the double-tap guard (state lags a fast second tap). */
  const runningActions = useRef(new Set<number>());
  /** Undos running now, by message index: a second tap must not replace the first one's message. */
  const runningUndos = useRef(new Set<number>());
  // The dock under the conversation, whose fold (How it works) closes when the box takes focus or a question goes.
  const dockRef = useRef<HTMLDivElement>(null);
  const closeFold = () => dockRef.current?.querySelectorAll('details[open]').forEach((fold) => fold.removeAttribute('open'));
  /** The question whose two choices (save it, start a new chat) are open, by message index. */
  const [openAsked, setOpenAsked] = useState<number | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>(left?.suggestions ?? []);
  // The Do and Go steps code built for the newest answer (never the model's): see codeSteps in the chat route.
  const [codeNext, setCodeNext] = useState<CodeNext>(left?.codeNext ?? {});
  /** The name whose pretend trade is open over Ask. */
  const [trying, setTrying] = useState<string | null>(null);
  /** A page the last answer points to (a chat reply cannot turn a path into a link). */
  const [nextLink, setNextLink] = useState<{ href: string; label: string } | null>(left?.nextLink ?? null);
  const [saved, setSaved] = useState<string[]>([]);
  const [input, setInput] = useState('');
  /** Whether the last answer had this page's figures. The server says: its own read can miss what the page's got. */
  const [answeredWithFigures, setAnsweredWithFigures] = useState<boolean | null>(null);
  const [status, setStatus] = useState<Status>(left?.reading ? 'sending' : left?.failed ? 'error' : 'idle');
  const [errorReason, setErrorReason] = useState<AskFailure | null>(() => stillFailed(left));
  const [shareBook, setShareBook] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  // Whether this conversation has carried the reader's device-held book (a no-account reader, with
  // their own key or with "Include my book" on). Earlier turns travel with every question, so a
  // conversation that carried the book is never continued by a request that withholds it.
  const bookInChat = useRef(left?.bookInChat ?? false);
  /** The card whose question opened this conversation, named under the title until a new chat. */
  const [card, setCard] = useState<CardAsk | null>(null);
  /** The tap already dealt with, so a redraw never asks its question again. */
  const answeredTap = useRef<CardAsk | null>(null);
  /** Which conversation an answer belongs to: one that comes back after another has started is not drawn in it. */
  const chatNo = useRef(0);
  /** Whose conversation this is, so one begun before a sign-out is never kept for the next person (card-answers). */
  const began = useRef(cardChatReader());
  /** This conversation among those kept, so its answer finds it after the reader has left the page (kept-chat). */
  const chatId = useRef(left?.id ?? 0);
  if (chatId.current === 0) chatId.current = newChatId();
  /** An answer asked for before the reader left is still on its way, and lands in the kept chat. */
  const awaited = useRef(left?.reading ?? false);
  const [startedAt, setStartedAt] = useState(left?.startedAt ?? 0);
  /** The first turn sent with a question. Any before it are another conversation's, kept on screen (kept-chat). */
  const sendFrom = useRef(left?.sendFrom ?? 0);
  /** Asked on the page before Lyra knew who is reading, and so who answers: it goes as soon as that is known. */
  const [queued, setQueued] = useState<string | null>(null);
  /** Typing on the Ask page: a phone's keyboard may cover the bottom of it. */
  const [typing, setTyping] = useState(false);
  const { covered, height: keyboard } = useKeyboardSize(onPage && typing);

  /** Clears the conversation. What the reader is typing is left alone. */
  const startOver = () => {
    chatNo.current += 1;
    began.current = cardChatReader();
    setMessages([]);
    setOpenAsked(null);
    setSuggestions([]);
    setCodeNext({});
    setNextLink(null);
    setStatus('idle');
    setErrorReason(null);
    setCard(null);
    setAnsweredWithFigures(null);
    bookInChat.current = false;
    chatId.current = newChatId();
    awaited.current = false;
    sendFrom.current = 0;
    setQueued(null);
    setStartedAt(0);
    if (onPage) forgetChat();
  };

  const newChat = () => {
    // The reader's way to ask a card's question afresh.
    if (card) forgetCardChat(card);
    startOver();
    setInput('');
  };

  const toggleSave = (q: string) => setSaved(toggleSavedPrompt(q));

  useEffect(() => {
    if (!open) return;
    setAi(loadAi());
    setRuntime(null);
    setSaved(loadSavedPrompts());
    setShareBook(loadShareBook());
    const acct = loadProfile();
    const summary = loadOnboardingSummary();
    setProfile({
      displayName: acct.displayName || undefined,
      experienceLevel: summary?.experienceLevel,
      tradedBefore: summary?.tradedBefore,
      riskComfort: summary?.riskComfort,
    });

    let cancelled = false;
    fetch('/api/ai/status', { signal: AbortSignal.timeout(STATUS_WAIT_MS) })
      .then((res) => res.json())
      .then((data: AiRuntimeStatus) => {
        if (!cancelled) setRuntime({ ...data, readOn: localDayIso(new Date(), 'UTC') });
      })
      .catch(() => {
        if (!cancelled) setRuntime({ hostedOpenAi: false, hostedOpenAiModel: '', sharedGoogle: false });
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!onPage) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, status, onPage]);

  // The page scrolls as any page does. A new question, and its answer, bring that question under the top bar, so the
  // answer is read from its first line. A box being filled in or a change being saved moves nothing.
  const turnCount = messages.length;
  useEffect(() => {
    if (!onPage || turnCount === 0) return;
    [...(scrollRef.current?.querySelectorAll('[data-question]') ?? [])].pop()?.scrollIntoView?.({ block: 'start' });
  }, [turnCount, status, onPage]);

  // The Ask page's conversation as it stands, for when the reader comes back to it.
  useEffect(() => {
    if (!onPage || awaited.current || runtime == null) return;
    if (messages.length === 0) {
      // Its only question was taken back to be changed.
      if (keptChat()?.id === chatId.current) forgetChat();
      return;
    }
    // Not this reader's: it is cleared below, and never kept again under their name.
    if (chatId.current === left?.id && left.signedIn !== (runtime.authenticated === true)) return;
    keepChat({
      id: chatId.current, messages, suggestions, codeNext, nextLink, startedAt, bookInChat: bookInChat.current, sendFrom: sendFrom.current,
      signedIn: runtime.authenticated === true, reading: status === 'sending', failed: status === 'error' ? (errorReason ?? 'provider_unavailable') : null,
    }, began.current);
  }, [onPage, messages, suggestions, codeNext, nextLink, startedAt, status, errorReason, runtime, left]);

  // An answer asked for on an earlier visit to the page, drawn as it comes.
  useEffect(() => {
    if (!onPage) return;
    const draw = () => {
      const chat = keptChat();
      setMessages((now) => (now.some((m) => typeof m.waiting === 'number') ? withLate(now) : now));
      if (!awaited.current || !chat || chat.id !== chatId.current || chat.reading) return;
      awaited.current = false;
      setMessages(chat.messages);
      setSuggestions(chat.suggestions);
      setCodeNext(chat.codeNext);
      setNextLink(chat.nextLink);
      setErrorReason(chat.failed);
      setStatus(chat.failed ? 'error' : 'idle');
    };
    draw();
    return onKeptChat(draw);
  }, [onPage]);

  // With the keyboard up on a phone the bar at the top steps aside too: the one at the bottom is behind the keyboard.
  // By its height, not by what it covers: Safari's view can slide until little is covered, with the keyboard still open.
  const keyboardUp = keyboard > 120;
  useEffect(() => {
    if (!keyboardUp) return;
    document.documentElement.dataset.asking = '';
    return () => {
      delete document.documentElement.dataset.asking;
    };
  }, [keyboardUp]);

  // The keyboard takes half of a small phone. What was said last comes up with the box, so a follow-up is written with it
  // in view. Again if the keyboard grows, as one that opens in steps does, and never when it shrinks: the reader may be scrolling.
  // Safari also slides its view over the page as the reader scrolls, which changes what is covered and not the keyboard's
  // height. So it is the height that is compared, or scrolling up would throw the reader back down.
  const tallest = useRef(0);
  useEffect(() => {
    if (!keyboardUp) tallest.current = 0;
    if (keyboard <= tallest.current || !keyboardUp) return;
    tallest.current = keyboard;
    const bringUp = () => {
      const said = [...(scrollRef.current?.querySelectorAll('[data-answer]') ?? [])].pop()?.getBoundingClientRect();
      const box = dockRef.current?.getBoundingClientRect();
      if (said && box && said.bottom + 8 > box.top) window.scrollBy(0, said.bottom + 8 - box.top);
    };
    bringUp();
    // The bar at the top has just gone, and a browser may move the page to make up for it.
    const next = requestAnimationFrame(bringUp);
    return () => cancelAnimationFrame(next);
  }, [keyboard, keyboardUp]);

  // Dialog lifecycle (shared with every other panel that covers the page): focus moves in on
  // open and back to the launcher on close, Tab stays inside the sheet, Escape closes, and the
  // page behind stops scrolling.
  useModalDialog({ open: open && !onPage, container: sheetRef, initialFocus: closeBtnRef, onEscape: onClose });

  // The first question moves the box from the top of the sheet to its foot, and the one being typed in is gone: the
  // keyboard's place would fall to the page behind. With a mouse it goes to the new box, ready for a follow-up. On a
  // touch screen it goes to the conversation, so the phone's keyboard does not open over the answer.
  // After the dialog's own step above, which notes what to give the place back to.
  const started = messages.length > 0;
  useEffect(() => {
    if (!open || (document.activeElement && document.activeElement !== document.body)) return;
    const box = window.matchMedia?.('(pointer: fine)').matches ? sheetRef.current?.querySelector('textarea') : null;
    // The Ask page opens as any page does: on a phone nothing takes the keyboard's place until a chat is there.
    if (onPage && !started && !box) return;
    (box ?? scrollRef.current)?.focus({ preventScroll: true });
  }, [open, started, onPage]);

  // Closed, Ask forgets the pretend trade over it: opened again, it shows the conversation.
  useEffect(() => {
    if (!open) setTrying(null);
  }, [open]);

  // Ask closes itself when the page changes, so a link inside it (a kit row or button) needs no close
  // handler of its own. A tap on a link to the page already open is caught at the sheet below.
  const lastPath = useRef(pathname);
  useEffect(() => {
    const moved = lastPath.current !== pathname;
    lastPath.current = pathname;
    if (open && moved && !onPage) onClose();
  }, [open, pathname, onClose, onPage]);

  // Still waiting for the /api/ai/status response (fetch in-flight). Without a key of their own
  // everyone waits for it now - no-account mode included - because it says whether the free pool is on.
  const soloMode = !isSupabaseConfigured();
  // A visitor to a deployment with accounts who has not signed in has no book to read: the sheet must not offer one.
  const visitor = !soloMode && runtime != null && runtime.authenticated === false;
  const freeOnly = ai?.mode === 'free';
  const answerer = whoAnswersReader(runtime, ai);
  const hasOwnKey = answerer === 'own';
  const checkingRuntime = ai != null && !hasOwnKey && runtime == null;
  const usingFree = answerer === 'free';
  /** Said before anything is typed (21). The box stays open: a question still brings figures. */
  const freeSpent = onPage && usingFree && runtime?.freeUsedUp === true && runtime.readOn === localDayIso(new Date(), 'UTC');
  const figuresAvailable = runtime != null && answerer === 'none';
  const bookChoice = soloMode && (usingFree || figuresAvailable);
  const bookWithheld = bookChoice && !shareBook;
  const bookless = bookWithheld || visitor;
  const categories = bookless ? BOOK_FREE_CATEGORIES : CATEGORIES;
  const chooseShareBook = (value: boolean) => {
    setShareBook(value);
    saveShareBook(value);
    // Switching it OFF mid-conversation starts a new chat: the earlier turns are sent with every
    // question, and answers already given may quote the book.
    if (!value && messages.length > 0) newChat();
  };

  const connected = ai != null && (hasOwnKey || runtime != null);
  const signedIn = runtime?.authenticated === true;
  /** Who answers, and whether anyone is signed in: a card's question waits for both, its own key or not. */
  const known = ai != null && runtime != null;
  const refusedForDay = status === 'error' && errorReason === 'budget';

  /** Sends a question. A retry keeps whatever the reader has typed in the box meanwhile, and so does a card's question, `from`. */
  const send = async (text: string, base: ChatMessage[] = messages, keepDraft = false, from?: CardAsk) => {
    const trimmed = text.trim();
    // A card's question starts a conversation of its own, so an answer another one waits for does not hold it.
    if (!trimmed || (status === 'sending' && !from)) return;
    // On the page a question waits until Lyra knows who is reading, their own key or not. Until then a kept chat may be
    // somebody else's, and its turns would go with it.
    if (onPage && (!known || held)) {
      setQueued(trimmed);
      return;
    }
    if (!ai || !connected) return;
    // Without a key of their own, who answers - and so what may be sent - is only known once the
    // status call has come back. Nothing goes out before the sheet can say where it is going.
    if (checkingRuntime) return;
    // A conversation that carried the book is not continued by a question that withholds it: the
    // earlier turns (and the answers that quoted the book) would go with it. Start afresh instead.
    const prior = bookWithheld && bookInChat.current ? [] : base;
    bookInChat.current = soloMode && !bookWithheld ? true : prior.length === 0 ? false : bookInChat.current;
    if (prior.length === 0) sendFrom.current = 0;
    const chat = chatNo.current;
    const id = chatId.current;
    const askedBy = began.current;
    const asker = from ?? card;
    const carried = bookInChat.current;
    const feedback = feedbackAsked(trimmed, [...prior].reverse().find((m) => m.role === 'user')?.content);
    const next: ChatMessage[] = [...prior, { role: 'user', content: trimmed, feedbackTurn: Boolean(feedback) }];
    setMessages(next);
    if (prior.length === 0) setStartedAt(Date.now());
    setOpenAsked(null);
    closeFold();
    if (!keepDraft) setInput('');
    setSuggestions([]);
    setCodeNext({});
    setNextLink(null);
    setStatus('sending');
    setErrorReason(null);
    // Read from what the reader just typed, by code: no model can start a public post, and none is asked here.
    if (feedback) {
      const repo = (await readChannel())?.publicRepo ?? null;
      const ready = repo !== null && feedback.message !== '' && feedback.message.length <= MOST_FEEDBACK;
      const content = (repo === null ? FEEDBACK_ELSEWHERE : ready ? FEEDBACK_OFFER : feedback.message ? FEEDBACK_TOO_LONG : FEEDBACK_WHAT).join('\n');
      const reply: ChatMessage = { role: 'assistant', content, feedbackTurn: true, feedback: ready ? { ...feedback, repo, status: 'proposed' } : undefined };
      settleChat(id, reply);
      if (chatNo.current !== chat) return;
      setMessages((m) => [...m, reply]);
      setStatus('idle');
      return;
    }
    try {
      const agentActions = loadAgent().actionsEnabled;
      // Solo's own book/watchlist live in localStorage, while the server dataset is an
      // illustrative scan. Forward a minimal transient snapshot so answers ground on what this
      // user actually entered. The route validates it and audit logs only its hash. With the free
      // model it travels only when the reader has switched on "Include my book"; otherwise the
      // request says the book was withheld and carries none of it.
      const summary = loadOnboardingSummary();
      const soloContext = !isSupabaseConfigured()
        ? bookWithheld
          ? { withheld: true as const, holdings: [], watchlist: [] }
          : {
              holdings: await soloHoldingsForModel(loadLocalHoldings()),
              watchlist: await soloWatchForModel(loadLocalWatchlist()),
              capital: summary?.capital,
            }
        : undefined;
      // Turns that logged a trade stay on screen but are not sent, unless the reader has their own
      // key, an account, or has switched on "Include my book". The route applies the same rule.
      const tradesShared = hasOwnKey || runtime?.authenticated === true || (soloMode && !bookWithheld);
      const conversation = next.slice(sendFrom.current).filter((message) => !message.feedbackTurn);
      const turns = tradesShared ? conversation : withoutTradeTurns(conversation, deviceTimezone(), soloMode ? loadLocalHoldings().map((h) => h.symbol) : []);
      const body = askBody(turns, (kept) =>
        JSON.stringify({ messages: kept.map(({ role, content, said }) => ({ role, content: said ?? content })), ai: freeOnly ? { ...ai, apiKey: '' } : ai, profile, agentActions, soloContext, timezone: deviceTimezone(), screen: (page ? page.screen : pathname) ?? undefined }));
      if (chatNo.current !== chat) return;
      if (body === null) {
        settleChat(id, null, { failed: 'too_long' });
        setErrorReason('too_long');
        setStatus('error');
        return;
      }
      if (!figuresAvailable) bumpAiUsage();
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        signal: AbortSignal.timeout(ASK_WAIT_MS),
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      const data = (await res.json()) as {
        ok?: boolean;
        text?: string;
        reason?: string;
        suggestions?: string[];
        link?: { href: string; label: string };
        rows?: AnswerRow[];
        companies?: CompanyRow[];
        research?: CompanyResearch[];
        made?: unknown;
        note?: string[];
        chart?: { symbol: string; scores: number[]; lastDay: string };
        said?: string;
        action?: ProposedAction | null;
        figuresOnly?: boolean;
        answeredBy?: string;
        guide?: string;
        pageFigures?: boolean;
        doStep?: CodeNext['doStep'];
        goStep?: CodeNext['goStep'];
        tryStep?: CodeNext['tryStep'];
        logStep?: CodeNext['logStep'];
        idea?: IdeaAnswer;
      };
      if (data.ok && data.text) {
        // A watchlist kept on this device is often not sent, so the server cannot see the name is on it.
        // Adding it again would replace its row, and the price level with it: say so, and offer no card.
        const watched = soloMode && data.action?.type === 'add_watchlist' && loadLocalWatchlist().some((item) => item.symbol === data.action?.symbol) ? data.action.symbol : null;
        const action =
          !watched && data.action && (data.action.type === 'add_watchlist' || data.action.type === 'add_portfolio' || data.action.type === 'log_trade' || (data.action.type === 'set_level' && typeof data.action.level === 'number' && data.action.level > 0))
            ? data.action
            : undefined;
        // A trade the reader stated arrives with their figures already in the card's boxes; an edit there wins.
        const typed = action?.type === 'log_trade'
          ? { qty: action.typedShares ? typedForm(action.typedShares) : undefined, price: action.typedPrice ? typedForm(action.typedPrice) : undefined }
          : {};
        const answer: ChatMessage = {
            role: 'assistant',
            content: watched ? `${watched} is already on your watchlist.` : (data.text as string),
            commandGuide: data.guide === 'telegram',
            rows: Array.isArray(data.rows) ? data.rows.slice(0, 3) : undefined,
            companies: Array.isArray(data.companies) && !action ? data.companies : undefined,
            note: Array.isArray(data.note) ? data.note : undefined,
            research: data.research,
            idea: data.idea,
            made: readAnswerMade(data.made),
            chart: data.chart && Array.isArray(data.chart.scores) && data.chart.scores.length > 1 ? data.chart : undefined,
            said: data.said,
            action,
            actionStatus: action ? 'proposed' : undefined,
            ...typed,
            figuresOnly: data.figuresOnly === true,
            // The sheet said the hosted model would answer; it could not, and the free one did.
            freeStandIn: data.answeredBy === 'free_pool' && !usingFree && data.figuresOnly !== true,
        };
        const asks = Array.isArray(data.suggestions) ? data.suggestions.slice(0, 3) : [];
        const steps: CodeNext = {
          ...(data.doStep?.type === 'add_watchlist' ? { doStep: data.doStep } : {}),
          ...(data.goStep?.href?.startsWith('/tickers/') ? { goStep: data.goStep } : {}),
          ...(data.tryStep ? { tryStep: data.tryStep } : {}),
          ...(data.logStep ? { logStep: data.logStep } : {}),
        };
        const link = data.link && data.link.href.startsWith('/') ? data.link : null;
        // Kept here as well as below: the page may have changed while Lyra answered, and that sheet is gone.
        if (asker) keepCardChat(asker, signedIn, { messages: [...next, answer], suggestions: asks, codeNext: steps, nextLink: link, failed: null, bookInChat: carried }, askedBy);
        settleChat(id, answer, { suggestions: asks, codeNext: steps, nextLink: link });
        if (chatNo.current !== chat) return;
        setMessages((m) => [...m, answer]);
        // A figures-only reply is the engine's alone.
        if (data.pageFigures !== undefined || data.figuresOnly) setAnsweredWithFigures(data.pageFigures === true);
        setSuggestions(asks);
        setCodeNext(steps);
        setNextLink(link);
        setStatus('idle');
      } else {
        settleChat(id, null, { failed: refusedReason(data.reason) });
        if (chatNo.current !== chat) return;
        setErrorReason(refusedReason(data.reason));
        setStatus('error');
      }
    } catch (error) {
      settleChat(id, null, { failed: lostReason(error) });
      if (chatNo.current !== chat) return;
      setErrorReason(lostReason(error));
      setStatus('error');
    }
  };

  /** A card's question: the answer already given to it today, or the question asked now, in a conversation of its own. */
  const askFromCard = (asked: CardAsk) => {
    const before = keptCardChat(asked, signedIn);
    startOver();
    setCard(asked);
    // The card holds the answer: it is drawn at once from the same figures, and no model is asked.
    if (!before && asked.facts) {
      const { facts } = asked;
      setMessages([{ role: 'user', content: asked.question }, { role: 'assistant', content: facts.pulse, said: factsAsText(facts), facts }]);
      setSuggestions(facts.asks);
      setNextLink(facts.open);
      return;
    }
    if (!before) {
      void send(asked.question, [], true, asked);
      return;
    }
    setMessages(settled(before.messages));
    setSuggestions(before.suggestions);
    setCodeNext(before.codeNext);
    setNextLink(before.nextLink);
    setStatus(before.failed ? 'error' : 'idle');
    setErrorReason(before.failed);
    bookInChat.current = before.bookInChat;
  };

  // A kept conversation given while signed in is not for someone signed out, nor the other way round. Until Lyra knows
  // which this reader is, nothing of it is drawn; then it is shown, or forgotten.
  const fromBefore = left !== null && chatId.current === left.id;
  const held = fromBefore && (runtime == null || left.signedIn !== signedIn);
  useEffect(() => {
    if (!held || runtime == null) return;
    startOver();
    // Asked while the chat was being checked: it goes by itself, with none of that chat.
    setQueued(queued);
  });
  useEffect(() => {
    if (queued === null || !known || held) return;
    setQueued(null);
    void send(queued);
  });

  // One tap on a card asks once, as soon as it is known who answers. No list of what it depends on: `answeredTap` is the guard.
  useEffect(() => {
    if (!open || !ask || answeredTap.current === ask || !known) return;
    answeredTap.current = ask;
    // This card's conversation is still on the sheet. A question refused for the day got no answer, so it may be asked again.
    if (sameAsk(ask, card) && began.current === cardChatReader() && messages.length > 0 && !(refusedForDay && messages.length === 1)) return;
    askFromCard(ask);
  });

  // The conversation a card started, as it stands now, for the next time its question is tapped (see card-answers).
  useEffect(() => {
    if (!card || !known || messages.length === 0) return;
    if (refusedForDay && messages.length === 1) {
      forgetCardChat(card);
      return;
    }
    // Still reading: kept as a question with no answer yet, so that tapping it again on another page does not ask twice.
    // A follow-up refused for the day is left out: the refusal is over tomorrow, and the answers before it stand.
    const failed = status === 'idle' || refusedForDay ? null : (errorReason ?? 'provider_unavailable');
    keepCardChat(card, signedIn, { messages: refusedForDay ? messages.slice(0, -1) : messages, suggestions, codeNext, nextLink, failed, bookInChat: bookInChat.current }, began.current);
  }, [card, known, messages, suggestions, codeNext, nextLink, status, errorReason, refusedForDay, signedIn]);

  /** Confirm-to-act: the user explicitly approved, so deterministic code performs the reversible action. */
  const runAction = async (i: number) => {
    const msg = messages[i];
    if (!msg.action || msg.actionStatus === 'running' || msg.actionStatus === 'done') return;
    // A ref, not the message state: a second tap before the re-render would still read the old status.
    if (runningActions.current.has(i)) return;
    runningActions.current.add(i);
    try {
      await runActionOnce(i, msg);
    } finally {
      runningActions.current.delete(i);
    }
  };

  const runActionOnce = async (i: number, msg: ChatMessage) => {
    if (!msg.action) return;
    const { type, symbol } = msg.action;
    const quantity = Number(msg.qty);
    const averageBuyPrice = Number(msg.price);
    // The figures in the card's boxes are the record. Confirm stays dim until they are valid, so these
    // two guards only stop a press that slips past it; the line under each box says what is missing.
    const tradeShares = positiveDraft(msg.qty);
    const tradePrice = positiveDraft(msg.price);
    if (type === 'log_trade' && (!tradeShares || !tradePrice || !isTypedPair(tradeShares, tradePrice))) return;
    if (type === 'add_portfolio' && (
      !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(msg.qty?.trim() ?? '') ||
      !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(msg.price?.trim() ?? '') ||
      !Number.isFinite(quantity) || quantity <= 0 ||
      !Number.isFinite(averageBuyPrice) || averageBuyPrice <= 0
    )) return;

    setMessages((m) => m.map((x, j) => (j === i ? { ...x, actionStatus: 'running' } : x)));
    try {
      const watch = type === 'set_level' ? msg.action.watch : undefined;
      const endpoint = type === 'add_watchlist' || type === 'set_level' ? '/api/watchlist' : type === 'add_portfolio' ? '/api/portfolio' : '/api/trades';
      const payload =
        type === 'add_watchlist'
          ? { symbol, source: 'chat' }
          : type === 'set_level'
          ? watch
            ? { id: watch.id, levelOnly: true, targetPrice: msg.action.level, whileLevel: watch.level }
            : { symbol, targetPrice: msg.action.level, source: 'chat' }
          : type === 'add_portfolio'
            ? { symbol, quantity, averageBuyPrice, source: 'chat' }
            : { side: msg.action.side ?? 'buy', symbol, notional: msg.action.notional ?? 0, shares: tradeShares, price: tradePrice, fee: msg.action.typedFee, tradedOn: msg.action.typedDate, timezone: deviceTimezone(), source: 'chat' };
      const res = await accountSave(endpoint, { method: watch ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = (await res.json()) as { ok?: boolean; demo?: boolean; data?: { id?: string; quantity?: number; fillPrice?: number }; error?: string; code?: string };
      let outcome: Pick<ChatMessage, 'actionStatus' | 'undoId' | 'actionError' | 'actionLink' | 'recorded' | 'actionNote'>;
      if (data.ok) {
        const { quantity, fillPrice } = data.data ?? {};
        const recordedIn = (data.data as { currency?: string } | undefined)?.currency ?? tradeCurrency(symbol);
        outcome = { actionStatus: 'done', undoId: data.data?.id, recorded: quantity && fillPrice ? { shares: Number(quantity), price: Number(fillPrice), currency: recordedIn } : undefined };
      } else if (data.demo && type === 'set_level') {
        // Offered only to a signed-in account, so this is a session that ended meanwhile.
        outcome = { actionStatus: 'demo' };
      } else if (data.demo) {
        // Solo/demo deployment - there is no server store AT ALL, so "sign in to save" would
        // point at accounts that do not exist. Save to the browser-local twins instead; the
        // local- undo ids route undoAction to the same stores.
        if (type === 'add_watchlist') {
          // The device list checks only how a ticker is spelt, so a made-up name is stopped here, as the Watchlist's own form does.
          const refused = await listingProblem(symbol);
          outcome = refused
            ? { actionStatus: 'failed', actionError: refused }
            : addLocalWatchItem({ symbol })
            ? { actionStatus: 'done', undoId: `${LOCAL_TRADE_ID_PREFIX}${symbol}` }
            : { actionStatus: 'failed' };
          if (outcome.actionStatus === 'done') noteLocalChange({ kind: type, symbol });
        } else if (type === 'add_portfolio') {
          outcome = addLocalHolding({ symbol, quantity, averageBuyPrice })
            ? { actionStatus: 'done', undoId: `${LOCAL_TRADE_ID_PREFIX}${symbol}` }
            : { actionStatus: 'failed' };
          if (outcome.actionStatus === 'done') noteLocalChange({ kind: type, symbol, quantity, price: averageBuyPrice });
        } else {
          let refused: string | undefined;
          let note: string | undefined;
          const log = await addLocalTradeLog({ side: msg.action.side ?? 'buy', symbol, notional: msg.action.notional ?? 0, shares: tradeShares ?? undefined, price: tradePrice ?? undefined, fee: msg.action.typedFee, tradedOn: msg.action.typedDate, source: 'chat', onRefused: (reason) => { refused = reason; }, onNotice: (words) => { note = words; } });
          // null = no notional or no live quote - refusing beats logging a made-up fill.
          outcome = log ? { actionStatus: 'done', undoId: log.id, recorded: { shares: Math.abs(log.quantity_delta), price: log.fill_price, currency: log.currency }, actionNote: note } : { actionStatus: 'failed', actionError: refused };
        }
      } else if (res.status === 401) {
        // Configured deploy, signed out: accounts DO exist here, so "sign in to save" is right.
        outcome = { actionStatus: 'demo' };
      } else {
        outcome = data.code === 'currency_not_set'
          ? { actionStatus: 'failed', actionError: "Your currency isn't set, so this trade was not logged.", actionLink: { href: '/onboarding?beat=capital&only=1', label: 'Set your currency' } }
          : // A sale's refusal is written for the reader (not held, more than held, a share split in the way), so it is shown as it came.
            { actionStatus: 'failed', actionError: data.error === NOT_COVERED || type === 'set_level' || (type === 'log_trade' && msg.action.side === 'sell') ? data.error : undefined };
      }
      setMessages((m) => m.map((x, j) => (j === i ? { ...x, ...outcome } : x)));
    } catch {
      setMessages((m) => m.map((x, j) => (j === i ? { ...x, actionStatus: 'failed' } : x)));
    }
  };

  /** Reversibility: undo the action via the matching soft-delete endpoint (or local store). */
  const undoAction = async (i: number) => {
    const msg = messages[i];
    if (!msg.action || !msg.undoId) return;
    // Local- ids came from the browser-local twins (Solo/demo mode) - undo there directly.
    if (msg.undoId.startsWith(LOCAL_TRADE_ID_PREFIX)) {
      if (msg.action.type === 'add_watchlist') removeLocalWatchItem(msg.action.symbol);
      else if (msg.action.type === 'add_portfolio') removeLocalHolding(msg.action.symbol);
      else {
        if (runningUndos.current.has(i)) return;
        runningUndos.current.add(i);
        // Say what undo did: a refusal keeps the trade, and a cash left alone is said. Either goes in
        // its own line, so the logged line ("Took ... from your cash") is never overwritten.
        try {
          const undone = undoLocalTradeLog(msg.undoId);
          setMessages((m) => m.map((x, j) => (j === i ? (undone.ok ? { ...x, actionStatus: 'undone', undoNote: undone.note } : { ...x, undoNote: undone.error }) : x)));
        } finally {
          runningUndos.current.delete(i);
        }
        return;
      }
      markLocalChangeUndone(msg.action.type, msg.action.symbol);
      setMessages((m) => m.map((x, j) => (j === i ? { ...x, actionStatus: 'undone' } : x)));
      return;
    }
    const { type, watch, level } = msg.action;
    const putBack = type === 'set_level' && watch ? { id: watch.id, levelOnly: true, targetPrice: watch.level ?? '', whileLevel: level } : null;
    const endpoint = type === 'add_watchlist' || type === 'set_level' ? '/api/watchlist' : msg.action.type === 'add_portfolio' ? '/api/portfolio' : '/api/trades';
    setMessages((m) => m.map((x, j) => (j === i ? { ...x, actionStatus: 'running' } : x)));
    // Undone only when the reply says so: a refused undo keeps the action and says why, and an undo's
    // note (a lot changed since, say) is shown, never dropped.
    try {
      const res = await fetch(endpoint, { method: putBack ? 'PATCH' : 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(putBack ?? (msg.action.type === 'log_trade' ? { id: msg.undoId } : { id: msg.undoId, source: 'chat' })) });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; data?: { note?: unknown } } | null;
      const note = typeof data?.data?.note === 'string' ? data.data.note : undefined;
      // "Nothing was changed" only for a refusal the server sent. A reply that is missing or unreadable
      // may follow an undo the server did, so it says to check rather than claim nothing changed.
      const refused = data?.ok === false;
      setMessages((m) => m.map((x, j) => (j !== i ? x : res.ok && data?.ok
        ? { ...x, actionStatus: 'undone', undoNote: note }
        : { ...x, actionStatus: 'done', undoNote: refused ? data?.error || 'Undo failed, so nothing was changed.' : UNDO_UNCONFIRMED })));
    } catch {
      setMessages((m) => m.map((x, j) => (j === i ? { ...x, actionStatus: 'done', undoNote: UNDO_UNCONFIRMED } : x)));
    }
  };

  if (!open) return null;

  const commandGuide = (
    <Link href="/telegram#commands" prefetch={false} className="flex min-h-11 items-center justify-between gap-2 text-sm font-semibold text-blue-info hover:underline">
      Browse Telegram commands <ArrowUpRight size={ICON.small} aria-hidden />
    </Link>
  );

  // A card's question shows at once, being read, while Ask finds out who answers. One already answered shows its answer.
  const opening = ask && !known && !(sameAsk(ask, card) && messages.length > 0) ? ask : null;
  const shown: ChatMessage[] = opening ? [{ role: 'user', content: opening.question }] : held ? [] : messages;
  const reading = opening !== null || status === 'sending' || queued !== null;
  const onCard = opening ?? card;
  const empty = shown.length === 0 && !held;
  // The source line names the book whenever it goes with the question: a signed-in reader's account
  // book, or a no-account reader's own book (with their own key, or with Include my book on).
  const bookGoes = runtime?.authenticated === true || (soloMode && !bookWithheld);
  // An economy page's figures go with it too, once they loaded; with no model to answer, only the engine's do.
  const figuresGo = !figuresAvailable && (answeredWithFigures ?? pageFigures);
  const goes = ["today's scan", ...(bookGoes ? ['your book'] : []), ...(figuresGo ? ["this page's figures"] : [])];
  const answersFrom = onPage ? 'Answers come from what Lyra has read' : `Answers come from ${goes.length > 1 ? `${goes.slice(0, -1).join(', ')} and ${goes[goes.length - 1]}` : goes[0]}`;
  // The dock's one source line, as ask.html draws it: these words, then How it works after a space.
  const sourceWords = (
    <>
      <span>{answersFrom}</span>. Research, not advice.
    </>
  );
  // Three to start with, five on the Ask page; the rest of the questions, and the saved ones, sit in the How it works fold. An account
  // whose watchlist could not be read is still offered that question: "nothing watched" is never assumed.
  // Only a name the scan has figures for is offered: a small company's page can be open, watched or held, and has none.
  const scanned = runtime?.scanned ?? [];
  const inScan = (symbol: string | null | undefined) => Boolean(symbol && scanned.includes(symbol.toUpperCase()));
  // A book kept on this device is not looked at when the reader has left it out of their questions.
  const deviceBook = freeSpent && soloMode && !bookWithheld;
  const canAskHoldings = deviceBook ? loadLocalHoldings().some(({ symbol }) => inScan(symbol)) : runtime?.holds === true;
  const watchedInScan = deviceBook ? loadLocalWatchlist().find(({ symbol }) => inScan(symbol))?.symbol : runtime?.watched;
  const starters = freeSpent ? figureStarters({
    symbol: [page?.from?.symbol, watchedInScan, 'NVDA', scanned[0]].find(inScan) ?? null,
    holds: canAskHoldings,
  }) : (onPage ? pageStarters : starterQuestions)(
    bookless
      ? { watches: false }
      : soloMode
        ? { watches: loadLocalWatchlist().length > 0 }
        : { watches: runtime?.watches !== false },
  );
  // Under the title: the card a question came from, else what Ask can be asked about, once that is known.
  const under = onCard ? `From ${onCard.card}` : runtime == null ? null : `About any name or ${bookless ? 'the market' : 'your portfolio'}`;
  const topics = categories
    .map((c) => ({ label: c.label, questions: c.questions.filter((q) => !starters.some((s) => s.q === q)) }))
    .filter((c) => c.questions.length > 0);

  // One gradient control at a time: the newest open confirm card's Confirm, otherwise Send.
  const openCard = messages.reduce((at, m, i) => ((m.action && (m.actionStatus === 'proposed' || m.actionStatus === 'running')) || (m.feedback && m.feedback.status !== 'posted') ? i : at), -1);

  /**
   * A Do step is the reader's own sentence ("Add NVDA to my watchlist"): tapping it says it, and the
   * card is offered in the app's words, under the same guard a typed request meets. Nothing changes
   * until Confirm. The name row comes from the answer the step was built from.
   */
  const offerDo = (step: NonNullable<CodeNext['doStep']>) => {
    const action = { type: step.type, symbol: step.symbol };
    if (!explicitlyAsked(step.label, action)) return;
    const row = [...messages].reverse().flatMap((m) => [...(m.rows ?? []), ...(m.companies ?? [])]).find((r) => r.symbol === step.symbol);
    setSuggestions([]);
    setCodeNext({});
    setNextLink(null);
    setMessages((m) => [
      ...m,
      { role: 'user', content: step.label },
      { role: 'assistant', content: offerText(action), action: { ...action, company: row?.company, score: row?.score ?? null, scoredDay: row?.scoredDay }, actionStatus: 'proposed' },
    ]);
  };
  /** "Log a trade I made": the card a typed trade opens, with its shares and price left for the reader to fill in. */
  const offerLog = ({ symbol, company, score, scoredDay }: NonNullable<CodeNext['logStep']>) => {
    setSuggestions([]);
    // The pretend trade stays the first step while the card is open.
    setCodeNext(({ tryStep, goStep }) => ({ tryStep, goStep }));
    setMessages((m) => [
      ...m,
      { role: 'user', content: LOG_LABEL },
      { role: 'assistant', content: `I can log a trade you have made in ${symbol}.\nEnter the shares and the price you paid, then confirm.`, action: { type: 'log_trade', side: 'buy', symbol, company, score, scoredDay }, actionStatus: 'proposed' },
    ]);
  };
  // Up to three, in the render's order: Ask, then Do (or a second Ask), then Go. A Do step is left out
  // while a card is open, and on Solo when this device already watches the name.
  const doStep = codeNext.doStep && openCard < 0 && !(soloMode && loadLocalWatchlist().some((item) => item.symbol === codeNext.doStep?.symbol))
    ? codeNext.doStep
    : undefined;
  // A price alert card is drawn with nothing between it and the box: its one link, Open alert settings, sits
  // under the green line once the alert is set.
  const levelCardLast = messages[messages.length - 1]?.action?.type === 'set_level';
  // A page the reply points to wins: it is the one step that helps (Set your currency on a declined trade).
  const goStep = nextLink ?? codeNext.goStep;
  const asks: NextStep[] = suggestions.map((label) => ({ kind: 'ask', label, onClick: () => void send(label) }));
  const { tryStep, logStep } = codeNext;
  // An answer about one name puts the pretend trade first, then the reader's own trade or a question, then its page.
  const ideaSteps: (NextStep | undefined)[] | null = tryStep || logStep ? [
    tryStep && { kind: 'do', label: tryStep.label, icon: FlaskConical, onClick: () => setTrying(tryStep.symbol) },
    logStep && openCard < 0 ? { kind: 'do', label: LOG_LABEL, icon: NotebookPen, onClick: () => offerLog(logStep) } : asks[0],
    codeNext.goStep && { kind: 'go', label: codeNext.goStep.label, icon: ArrowUpRight, href: codeNext.goStep.href },
  ] : null;
  const nextSteps = (ideaSteps ?? [
    asks[0],
    doStep ? ({ kind: 'do', label: doStep.label, icon: Star, onClick: () => offerDo(doStep) } satisfies NextStep) : asks[1],
    // Go: the page the reply points to, else the name's page.
    goStep ? ({ kind: 'go', label: goStep.label, icon: ArrowUpRight, href: goStep.href } satisfies NextStep) : doStep ? asks[1] : asks[2],
  ]).filter((step): step is NextStep => Boolean(step));

  // The shared daily allowance is spent. Free-pool readers never reach this: the chat route answers
  // them with the engine's own figures instead. Both allowances come back at 00:00 UTC.
  const limitReached = refusedForDay;
  const zone = deviceTimezone();
  const backAt = nextUtcMidnightClock(new Date(), zone);
  const ownKey = (
    <Action quiet wide href="/account/ai">
      Use my own AI key
    </Action>
  );
  /** What needs no AI, when the AI cannot answer. */
  const stillOpen = (
    <>
      <GroupLabel>Still open</GroupLabel>
      <ListCard label="Still open">
        <PlainRow name="Today's scan" second="The same scores, without AI" href="/radar" icon={TrendingUp} group="discover" chevron />
        <PlainRow name="Updates" second="The day, already written" href="/updates" icon={Newspaper} group="desk" chevron />
      </ListCard>
    </>
  );
  // The question that failed stays on screen; Try again sends it once more without a second copy,
  // and keeps anything typed in the box meanwhile.
  const lastQuestion = [...messages].reverse().find((m) => m.role === 'user')?.content;
  const retry = () => {
    if (!lastQuestion) return;
    void send(lastQuestion, messages.slice(0, messages.map((m) => m.role).lastIndexOf('user')), true);
  };
  /** Puts the last question back in the box, ahead of anything typed there since, and the reader in the box with it. */
  const changeQuestion = () => {
    if (!lastQuestion) return;
    // Drawn before the box is focused: a first question moves the box back to the top of the sheet. Focused inside
    // the press, or a phone does not open its keyboard.
    flushSync(() => {
      setMessages(messages.slice(0, messages.map((m) => m.role).lastIndexOf('user')));
      setInput((typed) => [lastQuestion, typed.trim()].filter(Boolean).join('\n'));
      setErrorReason(null);
      setStatus('idle');
    });
    sheetRef.current?.querySelector('textarea')?.focus();
  };

  // While Lyra answers, and once the allowance is spent, the box is dimmed and cannot send.
  const resting = reading || limitReached;
  const composer = (
    <div
      className={`flex gap-[8px] rounded-panel border bg-panel p-[6px] pl-[16px] transition-opacity ${
        page?.from ? 'items-end border-transparent pl-[8px]' : empty && !onPage ? 'min-h-[60px] items-center border-blue-focus ring-[3px] ring-blue-tint' : 'items-end border-line-strong focus-within:border-blue-focus'
      } ${resting ? 'opacity-[.55]' : ''}`}
    >
      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        // Typing wants the room: an open fold in the dock gives it back (walk 21 Dec, a short screen).
        onFocus={() => {
          closeFold();
          setTyping(true);
        }}
        onBlur={() => setTyping(false)}
        onKeyDown={(e) => {
          // Enter also picks a word in a Japanese or Chinese keyboard: that one is not a send.
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send(input);
          }
        }}
        rows={1}
        disabled={limitReached}
        aria-label="Message to Lyra"
        placeholder={limitReached ? `Back at ${backAt}` : freeSpent ? 'Ask for figures' : page?.from?.symbol ? `Ask about ${page.from.symbol}` : page?.from?.pageFigures ? 'Ask about this page' : empty ? 'Ask a question' : 'Ask a follow-up'}
        className="max-h-28 min-h-11 min-w-0 flex-1 resize-none bg-transparent py-2.5 text-body leading-snug text-ink outline-none placeholder:text-body placeholder:text-ink-3 disabled:cursor-not-allowed"
      />
      {/* In the gradient as ask.html, this screen's own render, draws it (ruled 21 Dec), unless a confirm card holds it. */}
      <button
        type="button"
        onClick={() => send(input)}
        disabled={!input.trim() || reading || (checkingRuntime && !onPage) || limitReached}
        aria-label="Send"
        className={`grid h-11 w-11 shrink-0 place-items-center rounded-cell transition disabled:cursor-not-allowed ${resting ? 'disabled:opacity-50' : ''} ${
          openCard < 0 ? 'bg-[image:var(--lyra-brand-gradient)] text-[color:var(--lyra-on-brand)] hover:brightness-105' : 'border border-line-strong bg-panel text-ink-2 hover:text-ink'
        }`}
      >
        {reading ? <Loader2 size={ICON.body} className="motion-safe:animate-spin" /> : <ArrowUp size={ICON.body} />}
      </button>
    </div>
  );

  const bookSwitch = (
    <SwitchRow
      name="Include my book"
      second={shareBook ? 'On: your book goes with each question.' : 'Off: your book stays on this device.'}
      checked={shareBook}
      onChange={chooseShareBook}
    />
  );

  const questionRow = (q: string) => {
    const isSaved = saved.includes(q);
    return (
      <li key={q} className="flex items-center gap-1 border-b border-line last:border-b-0">
        <button type="button" onClick={() => send(q)} className="min-h-11 min-w-0 flex-1 py-2 text-left text-sm text-ink transition hover:text-blue-info">
          {q}
        </button>
        <button type="button" onClick={() => toggleSave(q)} aria-label={isSaved ? 'Unsave prompt' : 'Save prompt'} className="grid h-11 w-11 shrink-0 place-items-center">
          <Star size={ICON.small} className={isSaved ? 'fill-accent text-accent' : 'text-ink-3'} />
        </button>
      </li>
    );
  };

  // ask.html draws neither the rest of the questions nor what else Lyra can do, so both sit in the fold its
  // How it works opens (walk 21 Dec): the reader's saved questions, the rest under their topics, then what
  // Lyra can do and its Telegram commands.
  const questionLists = (
    <>
      {saved.length > 0 && (
        <div>
          <p className={kitLabelClass}>Saved</p>
          <ul>{saved.map(questionRow)}</ul>
        </div>
      )}
      {topics.map((topic) => (
        <div key={topic.label}>
          <p className={kitLabelClass}>{topic.label}</p>
          <ul>{topic.questions.map(questionRow)}</ul>
        </div>
      ))}
    </>
  );
  const moreQuestions = (
    <>
      {/* The Ask page has the questions in its own card, under the ones to start with. */}
      {onPage ? null : (
        <>
          <GroupLabel>More questions</GroupLabel>
          {questionLists}
        </>
      )}
      <div className="text-sm leading-relaxed text-ink-2">
        <p className={kitLabelClass}>What can I do?</p>
        <p className="mt-1">Explore signals, understand a score or check upcoming events.</p>
        <p className="mt-2">On Telegram, read market updates, connect alerts or join a friend’s private circle.</p>
        {commandGuide}
      </div>
    </>
  );

  /** Moves a feedback card on. A new chat may have started while it posted, so only the same post is touched. */
  const setFeedback = (i: number, next: FeedbackDraft | undefined) =>
    setMessages((mm) => mm.map((x, j) => {
      if (j !== i || !x.feedback || (next && x.feedback.message !== next.message)) return x;
      return { ...x, feedback: next, content: !next ? 'Not posted.' : next.issue ? `Posted.\nIt is issue #${next.issue.number}.` : x.content };
    }));
  /** The words go back in the box, ahead of anything typed there since, and are read again when they are sent. */
  const changeWords = (i: number, draft: FeedbackDraft | undefined) => {
    if (!draft) return;
    setFeedback(i, undefined);
    setInput((typed) => [askAgain(draft), typed.trim()].filter(Boolean).join('\n'));
    sheetRef.current?.querySelector('textarea')?.focus();
  };

  const setDraft = (i: number, field: 'qty' | 'price', value: string) =>
    setMessages((mm) => mm.map((x, j) => (j === i && x.actionStatus !== 'running' ? { ...x, [field]: value, actionStatus: 'proposed', actionError: undefined } : x)));

  /** What became of a proposed change: its card, the line saying it is done or undone, or the notice that it failed. */
  const actionBlock = (m: ChatMessage, i: number, action: ProposedAction) => {
    const { symbol, type } = action;
    // The price alert card as ai-price-alert-card.html draws it. The other cards keep their own shape.
    const level = type === 'set_level';
    if (m.actionStatus === 'failed') {
      return (
        <div className="space-y-3">
          <Notice
            kind={level ? 'trouble' : undefined}
            headline={type === 'log_trade' ? `Could not log the ${symbol} trade.` : level ? `Could not set the ${symbol} ${action.silent ? 'level' : 'alert'}.` : `Could not add ${symbol}.`}
            lines={['Nothing changed.', m.actionError ?? 'Try again.']}
          />
          {m.actionLink ? (
            <NextSteps steps={[{ kind: 'go', label: m.actionLink.label, href: m.actionLink.href }]} />
          ) : (
            <Action quiet wide onClick={() => runAction(i)}>
              <RotateCcw size={ICON.small} /> Try again
            </Action>
          )}
        </div>
      );
    }
    if (m.actionStatus === 'done' || m.actionStatus === 'undone') {
      // A price alert that was undone is drawn as the same line in grey: nothing is set any more.
      const off = level && m.actionStatus === 'undone';
      const line = (
        <div className={`flex flex-wrap items-center gap-x-2.5 rounded-panel px-3.5 py-0.5 text-ink ${off ? 'bg-well' : 'bg-positive-tint'}`}>
          <Check aria-hidden size={ICON.body} className={`shrink-0 ${off ? 'text-ink-3' : 'text-positive'}`} />
          {m.actionStatus === 'done' ? (
            <p className="min-w-0 flex-1 py-2.5 text-base font-semibold">
              {type === 'log_trade'
                ? m.undoId?.startsWith(LOCAL_TRADE_ID_PREFIX)
                  ? // Only what happened: the holdings moved; the cash sentence, if any, is the note (taken at a rate, or left alone).
                    `${symbol} ${action.side === 'sell' ? 'sale' : 'trade'} logged on this device. Holdings updated.`
                  : `${symbol} ${action.side === 'sell' ? 'sale' : 'trade'} logged. Cash and holdings updated.`
                : type === 'set_level'
                  ? `Price ${action.silent ? 'level saved' : 'alert set'} on ${symbol} at ${levelIn(action.level ?? 0, tradeCurrency(symbol))}.`
                  : `${symbol} is ${type === 'add_watchlist' ? 'on your watchlist' : 'in your portfolio'}.`}
              {m.recorded ? ` Recorded ${action.side === 'sell' ? 'a sale of ' : ''}${figure(m.recorded.shares, 4)} shares at ${priceIn(m.recorded.price, m.recorded.currency)}.` : ''}
              {m.actionNote ? ` ${m.actionNote}` : ''}
              {m.undoNote ? ` ${m.undoNote}` : ''}
            </p>
          ) : (
            <p className="min-w-0 flex-1 py-2.5 text-base font-semibold">
              Undone. {type === 'log_trade' ? `The ${symbol} trade is reversed.` : type === 'set_level' && action.watch ? (action.watch.level ? `Your ${symbol} level is ${levelIn(action.watch.level, tradeCurrency(symbol))} again.` : `The ${symbol} price ${action.silent ? 'level' : 'alert'} is off.`) : `${symbol} is off your ${type === 'add_portfolio' ? 'portfolio' : 'watchlist'}.`}
              {m.undoNote ? ` ${m.undoNote}` : ''}
            </p>
          )}
          {m.actionStatus === 'done' && type === 'log_trade' && (
            <Link href="/trades" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-blue-info hover:underline">
              Open trade log <ArrowUpRight size={ICON.small} />
            </Link>
          )}
          {m.actionStatus === 'done' && m.undoId && (
            <button type="button" onClick={() => undoAction(i)} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-blue-info hover:underline">
              <Undo2 size={ICON.small} /> Undo
            </button>
          )}
        </div>
      );
      if (!level || m.actionStatus !== 'done') return line;
      return (
        <div>
          {line}
          <TextAction href="/account/notifications" label="Open alert settings" />
        </div>
      );
    }
    if (m.actionStatus === 'demo' && level) {
      return (
        <div>
          <Notice kind="caution" headline={`Sign in to save ${symbol} to your watchlist.`} lines={['Nothing was saved.']} />
          <TextAction href="/auth/login" label="Sign in" />
        </div>
      );
    }
    if (m.actionStatus === 'demo') {
      return (
        <div className="text-xs leading-snug text-accent">
          <p><Link href="/auth/login" className="underline">Sign in</Link> to save {symbol} to your {type === 'add_watchlist' || type === 'set_level' ? 'watchlist' : type === 'add_portfolio' ? 'portfolio' : 'trade log'}.</p>
          <p>Nothing was saved.</p>
        </div>
      );
    }

    // Proposed, or being saved: the card. Confirm stays dim until the figures it needs are valid, and
    // once the reader has typed, the line under a box says what is missing.
    const running = m.actionStatus === 'running';
    const sharesDraft = positiveDraft(m.qty);
    const priceDraft = positiveDraft(m.price);
    const trade = type === 'log_trade';
    const sale = trade && action.side === 'sell';
    const pairOk = sharesDraft && priceDraft ? isTypedPair(sharesDraft, priceDraft) : false;
    const asksFigures = type === 'add_portfolio' || trade;
    const ready = !asksFigures || (trade ? pairOk : Boolean(sharesDraft && priceDraft));
    const touched = m.qty !== undefined || m.price !== undefined;
    const sharesLine = !touched
      ? undefined
      : !sharesDraft
        ? sale ? 'Enter how many shares you sold.' : trade ? 'Enter how many shares you bought.' : 'Enter how many shares you hold.'
        : trade && sharesDraft > 1_000_000_000 ? 'Enter at most 1 billion shares.' : undefined;
    const priceLine = !touched
      ? undefined
      : !priceDraft
        ? sale ? 'Enter the price you sold at.' : 'Enter the price you paid.'
        : trade && priceDraft > 100_000_000 ? 'Enter a price of at most $100,000,000.' : undefined;
    const card = (
      <div className={`${panelClass} grid gap-2.5 !border-line-strong p-3.5`}>
        {/* The name row: logo, ticker, company and industry, and the scan's score, or "no score yet". */}
        <ul data-card-name>
          {typeof action.score === 'number' && Number.isFinite(action.score) ? (
            <TickerRow symbol={symbol} company={action.company} score={action.score} word={false} below={<p className="text-xs text-ink-3">{scoreDays([action.scoredDay]).line}</p>} />
          ) : (
            <TickerRow symbol={symbol} company={action.company} note={<span className="block text-xs text-ink-3">no score yet</span>} />
          )}
        </ul>
        <GroupLabel>{type === 'set_level' ? `${action.silent ? 'Save a price level' : ACTION_LABEL[type]} · ${levelIn(action.level ?? 0, tradeCurrency(symbol))}` : sale ? 'Log a trade · sold' : ACTION_LABEL[type]}</GroupLabel>
        {asksFigures && (
          <div className="grid grid-cols-2 gap-2">
            <TextField
              label={type === 'add_portfolio' ? 'Quantity' : 'Shares'}
              inputMode="decimal"
              value={m.qty ?? ''}
              onChange={(value) => setDraft(i, 'qty', value)}
              error={sharesLine}
            />
            <TextField
              label={type === 'add_portfolio' ? 'Buy price' : 'Price per share'}
              inputMode="decimal"
              value={m.price ?? ''}
              onChange={(value) => setDraft(i, 'price', value)}
              error={priceLine}
            />
          </div>
        )}
        {trade && (
          <p className="text-sm leading-snug text-ink-3">
            {willRecord(
              { ...action, typedShares: sharesDraft ?? undefined, typedPrice: priceDraft ?? undefined },
              soloMode ? (loadLocalHoldings().find((h) => h.symbol === symbol) ?? null) : null,
            )}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Action quiet onClick={() => setMessages((mm) => mm.map((x, j) => (j === i ? { ...x, actionStatus: 'dismissed' } : x)))} disabled={running}>
            Not now
          </Action>
          {level ? (
            // While it saves, no button holds the gradient: both are dimmed and the words stay as they were.
            <Action quiet={i !== openCard || running} onClick={() => runAction(i)} disabled={running || !ready}>
              Confirm
            </Action>
          ) : (
            <Action quiet={i !== openCard} onClick={() => runAction(i)} disabled={running || !ready}>
              {running ? <Loader2 size={ICON.small} className="motion-safe:animate-spin" /> : <Check size={ICON.small} />} Confirm
            </Action>
          )}
        </div>
        <p className="text-xs leading-relaxed text-ink-3">
          <Sentences plain headline="You confirm." lines={['Lyra never acts on its own.', 'You can undo it.']} />
        </p>
      </div>
    );
    return card;
  };

  /** The panel's own link to the page. The conversation goes with it, and an answer still on its way lands there. */
  const openAsPage = (event: ReactMouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    rememberPage(pathname ?? '/', pageFigures);
    if (messages.length === 0) return;
    joinChat({
      id: chatId.current, messages, suggestions, codeNext, nextLink, startedAt: startedAt || Date.now(), bookInChat: bookInChat.current, sendFrom: sendFrom.current, signedIn,
      reading: status === 'sending', failed: status === 'error' ? (errorReason ?? 'provider_unavailable') : null,
    }, began.current);
  };

  /** What Ask sits in: a page's column, as tall as the screen so that the box is at its foot, or the panel over a page. */
  const frame = (inside: ReactNode) => onPage ? (
    <div
      ref={sheetRef}
      // A keyboard lies over the page and does not make it longer. Without this room the page ends before the last answer is clear of the box.
      style={keyboardUp ? { paddingBottom: `max(0px, calc(${covered}px - var(--lyra-bar, 0px)))` } : undefined}
      className="mx-auto flex min-h-[calc(100dvh-88px)] w-full max-w-[720px] flex-col"
    >
      {inside}
    </div>
  ) : (
    <div className="fixed inset-0 z-50 flex justify-end bg-ground/70 backdrop-blur-sm" onClick={onClose}>
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label="Ask Lyra"
        className="flex h-full max-h-[100dvh] w-full flex-col overflow-hidden bg-ground shadow-2xl sm:max-w-[440px] sm:border-l sm:border-line-strong"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        onClick={(e) => e.stopPropagation()}
        // Any link inside Ask closes it, the page already open included (see the effect above).
        onClickCapture={(e) => {
          if (e.target instanceof Element && e.target.closest('a[href]')) onClose();
        }}
      >
        {inside}
      </div>
    </div>
  );

  return frame(
    <>
        {/* Header */}
        {page ? (
          <div className="flex items-center justify-between gap-[12px]">
            <PageHeader
              title="Ask Lyra"
              // Its line is held while who is reading is being looked up, so nothing below it moves.
              sub={page.from ? `From ${page.from.name}` : empty ? (under ?? '\u00a0') : undefined}
              backHref={page.from?.path}
              backPrefetch={false}
            />
            {!empty && (
              <Action quiet className="shrink-0" onClick={newChat}>
                <SquarePen size={ICON.small} /> New chat
              </Action>
            )}
          </div>
        ) : (
        <div className="flex items-center gap-[12px] px-[16px] py-[12px]" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>
          <BrandLogo size={32} />
          <div className="min-w-0 flex-1">
            <p className="text-title font-bold tracking-tight text-ink">Ask Lyra</p>
            {under && <p className="text-sub text-ink-3">{under}</p>}
          </div>
          <Link href={ASK_PATH} onClick={openAsPage} className="hidden min-h-11 shrink-0 items-center gap-[6px] rounded-control border border-line-strong bg-panel px-[12px] text-sm font-semibold text-ink sm:inline-flex">
            <ArrowUpRight aria-hidden size={ICON.small} /> Open as a page
          </Link>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line-strong bg-panel text-ink-2 transition hover:text-ink"
          >
            <X size={ICON.body} />
          </button>
        </div>
        )}

        {/* Body */}
        {!onPage && !connected && !opening && !(ask && messages.length > 0) ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-full border border-pending/25 bg-blue-tint text-pending">
              {checkingRuntime ? <Loader2 size={22} className="motion-safe:animate-spin" /> : <KeyRound size={22} />}
            </span>
            <p className="text-sm font-semibold text-ink">{checkingRuntime ? 'Checking for a model' : 'Connect a model to chat'}</p>
            <p className="max-w-xs text-[12px] leading-relaxed text-ink-2">
              {checkingRuntime
                ? 'Lyra is checking which model can answer here.'
                : soloMode
                  ? 'Free answers are not switched on here yet. Add your own provider key in Settings; it stays in this browser and is sent only with your requests.'
                  : ai?.provider === 'openai'
                    ? 'Hosted OpenAI is not configured for this deployment yet. Add your own OpenAI key, or set OPENAI_API_KEY server-side and redeploy.'
                  : 'Lyra runs on a model you choose. Add a free key or your own provider key in Settings. Browser keys stay on this device.'}
            </p>
            <Link
              href="/account/ai"
              className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-cell border border-pending/40 bg-blue-tint px-4 text-xs font-semibold text-pending transition hover:bg-blue-deep/25"
            >
              <KeyRound size={13} /> Open AI settings
            </Link>
            {commandGuide}
          </div>
        ) : (
          <>
            <div ref={scrollRef} tabIndex={-1} role="log" aria-live="polite" aria-label="Conversation with Lyra" className={`flex-1 space-y-[12px] py-[12px] outline-none ${onPage ? '' : 'min-h-[96px] overflow-y-auto px-[16px] motion-safe:scroll-smooth'}`}>
              {empty && page && (
                <>
                  {freeSpent && (
                    <Notice
                      kind="caution"
                      headline={`Free answers are used up until ${backAt}`}
                      lines={[canAskHoldings ? 'You can still ask for the figures on a stock, or on your holdings.' : 'You can still ask for the figures on a stock.']}
                      facts={[...(zone ? [`${backAt} is ${zonePlace(zone)} time.`] : []), 'Everyone shares one daily count.']}
                    />
                  )}
                  {starters.length > 0 && (
                    <>
                      <GroupLabel>Try one</GroupLabel>
                      <div className={`${panelClass} overflow-hidden`}>
                        <ul aria-busy={!known}>
                          {starters.map(({ q, icon, group }) => (
                            <li key={q} className="border-b border-line">
                              <button type="button" disabled={!known} onClick={() => send(q)} className="flex min-h-[60px] w-full items-center gap-[12px] px-[16px] py-[8px] text-left transition hover:bg-blue-tint">
                                <IconTile icon={icon} group={group} />
                                {/* Which questions a reader is offered is known once Lyra has looked up what they hold: grey until then. */}
                                {known ? <span className="min-w-0 flex-1 text-body font-semibold leading-tight text-ink">{q}</span> : <span className="h-3 flex-1 rounded-full bg-well motion-safe:animate-pulse"><span className="sr-only">Loading a question</span></span>}
                                <ChevronRight aria-hidden size={ICON.small} className="shrink-0 text-ink-3" />
                              </button>
                            </li>
                          ))}
                        </ul>
                        {!freeSpent && (
                          <details className="group px-[16px]">
                            <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-[12px] text-body font-semibold text-ink [&::-webkit-details-marker]:hidden">
                              More questions
                              <ChevronRight aria-hidden size={ICON.small} className="shrink-0 text-ink-3 transition group-open:rotate-90" />
                            </summary>
                            <div className="space-y-3 pb-[12px]">{questionLists}</div>
                          </details>
                        )}
                      </div>
                    </>
                  )}
                  {freeSpent && ownKey}
                  {visitor && (
                    <div className={`${panelClass} flex flex-wrap items-center justify-between gap-[8px] p-[16px]`}>
                      <p className="min-w-0 flex-1 basis-[180px] text-sm text-ink-2">Sign in to ask about your own holdings.</p>
                      <Action quiet href="/auth/login">Sign in</Action>
                    </div>
                  )}
                  {bookChoice && <ListCard label="Your portfolio">{bookSwitch}</ListCard>}
                </>
              )}
              {fromBefore && !held && !empty && (
                <div className="text-center text-xs text-ink-3">
                  <Sentences plain headline={`Started ${dayInWords(localDayIso(new Date(startedAt), zone))}, ${clockIn(new Date(startedAt), zone)}.`} lines={['Kept while Lyra stays open.', 'A refresh clears it.']} />
                </div>
              )}
              {empty && !page && (
                <div className="space-y-3">
                  {/* What ask.html draws, and nothing more: the box, three questions, the sign-in line. */}
                  {composer}
                  <GroupLabel>Try one</GroupLabel>
                  <ul className={`${panelClass} overflow-hidden`}>
                    {starters.map(({ q, icon, group }) => (
                      <li key={q} className="border-b border-line last:border-b-0">
                        <button type="button" onClick={() => send(q)} className="flex min-h-[52px] w-full items-center gap-[12px] px-[16px] py-1.5 text-left transition hover:bg-blue-tint">
                          <IconTile icon={icon} group={group} />
                          <span className="min-w-0 flex-1 text-body font-semibold leading-tight text-ink">{q}</span>
                          <ChevronRight aria-hidden size={ICON.small} className="shrink-0 text-ink-3" />
                        </button>
                      </li>
                    ))}
                  </ul>
                  {visitor && (
                    <p className="text-xs leading-relaxed text-ink-3">
                      Sign in to ask about your own holdings.{' '}
                      {/* 44px to tap, by padding taken back as margin, so the line does not move (walk 20 Dec: 14px). */}
                      <Link href="/auth/login" className={INLINE_LINK}>
                        Sign in
                      </Link>
                    </p>
                  )}
                  {bookChoice && <ListCard label="Your portfolio">{bookSwitch}</ListCard>}
                </div>
              )}

              {shown.map((m, i) =>
                m.role === 'user' ? (
                  <div key={i} data-question className="scroll-mt-[76px] space-y-2">
                    {/* The question alone, as ask.html draws it. A tap opens what the reader can do with it: save it, or start again. */}
                    <button
                      type="button"
                      onClick={() => setOpenAsked((at) => (at === i ? null : i))}
                      aria-expanded={openAsked === i}
                      className="ml-auto flex min-h-11 max-w-[85%] items-center justify-end text-left"
                    >
                      {/* A next step can carry the same words, so a screen reader hears which one was the question. */}
                      <span className="sr-only">You asked: </span>
                      <span className="block min-w-0 rounded-2xl rounded-br bg-[image:var(--lyra-brand-gradient)] px-3.5 py-2.5 text-base font-medium leading-snug text-[color:var(--lyra-on-brand)] [overflow-wrap:anywhere]">
                        {m.content}
                      </span>
                    </button>
                    {openAsked === i && (
                      <div className="grid grid-cols-2 gap-2">
                        <Action pressed={saved.includes(m.content)} onClick={() => toggleSave(m.content)}>
                          <Star size={ICON.small} className={saved.includes(m.content) ? 'fill-current' : undefined} /> Save question
                        </Action>
                        <Action quiet onClick={newChat}>
                          <SquarePen size={ICON.small} /> New chat
                        </Action>
                      </div>
                    )}
                  </div>
                ) : m.waiting !== undefined ? (
                  <p key={i} className={`${panelClass} p-4 text-base text-ink-2`}>
                    {m.waiting === 'lost' ? 'No answer came back for this question.' : 'Lyra is still answering this one.'}
                  </p>
                ) : (
                  <div key={i} data-answer className="space-y-3">
                    <AnswerCard
                      rows={m.idea ? <IdeaEvidence idea={m.idea} /> : m.facts
                        ? [...m.facts.rows.map(({ fact, source }) => <PlainRow key={fact} name={fact} second={source} />),
                            <PlainRow key="risk" name="What could go wrong" second={`${m.facts.risk.fact} · ${m.facts.risk.source}`} />]
                        : m.rows?.length || m.companies?.length ? (
                            <>
                              {m.companies && <CompanyRows companies={m.companies} />}
                              {m.rows?.map(({ symbol, company, score, scoredDay }) => (
                                <TickerRow key={symbol} symbol={symbol} company={company} score={score} word={false} sub={daysUnder(m).each?.(scoredDay)} />
                              ))}
                            </>
                          ) : undefined}
                      note={notesUnder(m)?.map((line) => <p key={line}>{line}</p>)}
                      chart={
                        m.chart && (
                          <>
                            <GroupLabel>{`${m.chart.symbol} score, 30 days`}</GroupLabel>
                            <LineChart values={m.chart.scores} label={`${m.chart.symbol} score over 30 days, from ${m.chart.scores[0]} to ${m.chart.scores.at(-1)}`} />
                            {/* The line is worked out now, not kept from those days, so it says so where it is drawn. */}
                            <p className="mt-[4px] text-xs text-ink-3">{`Each day's close to ${dayInWords(m.chart.lastDay)}, scored by today's rules.`}</p>
                          </>
                        )
                      }
                    >
                      <div className="min-w-0 leading-relaxed text-ink [overflow-wrap:anywhere]"><RichText text={m.idea || m.facts ? m.content : wordsBesideRows(m.content, m.companies)} /></div>
                      {m.research?.map((entry) => <ResearchNotes key={entry.symbol} entry={entry} />)}
                      {m.made && <AnswerMadeFold made={m.made} />}
                      {m.commandGuide && commandGuide}
                      {m.feedback?.issue && <OpenIssue issue={m.feedback.issue} />}
                      {m.figuresOnly && <p className="mt-1.5 text-xs text-ink-dim">Figures only - no model wrote this reply.</p>}
                      {m.freeStandIn && (
                        <div className="mt-1.5 grid gap-[6px] text-xs text-ink-dim">
                          <p>The hosted model could not answer, so Lyra&apos;s free open-source model (hosted by Cloudflare or Groq) wrote this reply.</p>
                          <AiCompanies label="Free, run by" ids={FREE_MODEL_HOSTS} />
                        </div>
                      )}
                    </AnswerCard>
                    <AnswerScoreLabel answer={m} />
                    {m.action && m.actionStatus !== 'dismissed' && actionBlock(m, i, m.action)}
                    {/* Under the confirm card, never above it: the links load a moment after the answer, and Confirm must not move. */}
                    {!m.feedback && !m.commandGuide && (
                      <Suspense fallback={null}>
                        <LearnLinks question={[...shown.slice(0, i)].reverse().find((q) => q.role === 'user')?.content} />
                      </Suspense>
                    )}
                    {m.feedback && (
                      <AskFeedback
                        draft={m.feedback}
                        main={i === openCard}
                        onChange={(next) => setFeedback(i, next)}
                        onDismiss={() => setFeedback(i, undefined)}
                        onChangeWords={() => changeWords(i, m.feedback)}
                      />
                    )}
                  </div>
                ),
              )}

              {(reading || held) && !(queued && !held) && (
                <div role="status" className={`${panelClass} space-y-2.5 p-4`}>
                  {/* A follow-up can be about anything, so only the card's own question says what is being read. */}
                  <p className="text-base text-ink-2">{held ? 'Opening your chat' : onCard?.about && shown.length === 1 ? `Reading what is on record for ${onCard.about}` : "Reading today's scan"}</p>
                  {['w-11/12', 'w-4/5', 'w-1/2'].map((w) => (
                    <span key={w} aria-hidden className={`block h-3 rounded-full bg-well motion-safe:animate-pulse ${w}`} />
                  ))}
                </div>
              )}
              {status === 'error' && !opening && !held &&
                (limitReached ? (
                  <div className="space-y-3">
                    <Notice
                      kind="caution"
                      headline="Free answers are used up for today"
                      lines={[`They come back at ${backAt} ${zone ? `${zonePlace(zone)} time` : 'your time'}.`]}
                      facts={['The allowance is shared by everyone using Lyra.']}
                    />
                    {ownKey}
                    {stillOpen}
                  </div>
                ) : errorReason === 'free_limit' ? (
                  // The reader's own share, not Lyra's fault: it is the headline, and there is something to do about it. The reply
                  // does not say whether the minute's share or the day's is used, so these words are true of both.
                  <div className="space-y-3">
                    <Notice
                      kind="caution"
                      headline="You have used your free answers for now"
                      lines={['Your question is kept.', 'Try again in a minute.', `If today's share is used up, it starts again at ${backAt} ${zone ? `${zonePlace(zone)} time` : 'your time'}.`]}
                    />
                    {lastQuestion && (
                      <Action quiet wide onClick={() => retry()}>
                        <RotateCcw size={ICON.small} /> Try again
                      </Action>
                    )}
                    {ownKey}
                    {stillOpen}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <Notice
                      kind="trouble"
                      headline={errorReason === 'offline' ? failureLines('offline')[0]! : 'Lyra could not answer just now.'}
                      lines={[
                        // Only what the reader can act on, such as a key that was refused.
                        ...failureLines(errorReason).slice(errorReason === 'offline' ? 1 : 0),
                        'Your question is kept.',
                        'Nothing was changed.',
                      ]}
                    />
                    {lastQuestion &&
                      (errorReason === 'too_long' ? (
                        // Sending the same words again would only be refused again.
                        <Action quiet wide onClick={changeQuestion}>
                          Change my question
                        </Action>
                      ) : (
                        <Action quiet wide onClick={() => retry()}>
                          <RotateCcw size={ICON.small} /> Try again
                        </Action>
                      ))}
                    {/* No page opens with no connection, and a question that is too long only needs changing. */}
                    {errorReason !== 'offline' && errorReason !== 'too_long' && stillOpen}
                  </div>
                ))}

              {status === 'idle' && !held && messages.at(-1)?.figuresOnly && ownKey}
              {status === 'idle' && !held && messages.length > 0 && nextSteps.length > 0 && !levelCardLast && (
                <div className="space-y-2">
                  <GroupLabel>Next</GroupLabel>
                  <NextSteps steps={nextSteps} />
                </div>
              )}
            </div>

            {/* Dock: once a conversation starts the box sits beside the newest answer. On a short screen
                (a phone on its side, a browser shrunk for the keyboard) the conversation keeps a floor that
                holds the question box (96px), and the dock shrinks and scrolls instead (walk 21 Dec). */}
            <div
              ref={dockRef}
              // On the page it stays above the bar at the bottom, or above a phone's keyboard, while the page scrolls behind it.
              style={onPage ? ({ '--covered': `${covered}px` } as CSSProperties) : undefined}
              className={onPage
                ? 'sticky bottom-[max(var(--lyra-bar,0px),var(--covered))] z-10 -mx-[16px] space-y-2 border-t border-line bg-ground px-[16px] py-[8px] md:mx-0 md:px-0'
                : `min-h-0 space-y-2 overflow-y-auto px-[16px] py-[12px] ${empty ? '' : 'border-t border-line'}`}
            >
              {figuresAvailable && !keyboardUp && <p className="text-xs text-ink-3">Lyra can answer with figures from the scan.</p>}
              {bookChoice && !empty && !keyboardUp && <ul>{bookSwitch}</ul>}
              {page?.from ? (
                <div className="rounded-panel border border-line-strong bg-panel focus-within:border-blue-focus">
                  {/* 44px to tap around a smaller pill. */}
                  <button type="button" onClick={page.onForgetFrom} aria-label={`Ask without ${page.from.name}`} className="flex min-h-11 max-w-full items-center pl-[8px] pr-[8px]">
                    <span className="inline-flex min-w-0 items-center gap-[6px] rounded-full bg-blue-tint px-[10px] py-[4px] text-sm font-semibold text-blue-info">
                      {page.from.symbol ? <TickerLogo symbol={page.from.symbol} size={18} /> : null}
                      <span className="truncate">{page.from.name}</span>
                      <X aria-hidden size={ICON.small} className="shrink-0" />
                    </span>
                  </button>
                  {composer}
                </div>
              ) : (onPage || !empty) && composer}
              {/* One line, as ask.html draws it: the source, then How it works after a space. It opens who answers, then the rest of the questions. */}
              <details hidden={keyboardUp} className="text-xs leading-relaxed text-ink-3">
                <summary className={`cursor-pointer list-none ${onPage ? 'min-h-11' : ''} [&::-webkit-details-marker]:hidden`}>
                  {sourceWords} <span className={INLINE_LINK}>How it works</span>
                </summary>
                <div className="max-h-[40vh] space-y-3 overflow-y-auto pb-2">
                  {usingFree ? <AiCompanies label="Free, run by" ids={FREE_MODEL_HOSTS} /> : null}
                  {usingFree ? (
                    <p>
                      A free open-source model answers.{bookChoice ? ' Your book stays on this device unless you tick Include my book.' : ''} Free answers are written by an open-source model hosted by Cloudflare or Groq. Your question and this conversation are sent to whichever of them answers, with a one-line tone instruction based on the experience and risk comfort you entered
                      {bookChoice
                        ? '. Your book - holdings with quantities and average prices, watchlist targets, and the cash and goal settings you entered - is sent only while Include my book is switched on; switching it off starts a new chat.'
                        : ', and the account details that ground the answer: your holdings and their profit or loss, your watchlist, and your cash, goal, horizon and risk settings.'}{' '}
                      Both say they do not train on it. There is a daily allowance shared by everyone - when it runs out you get the figures without the commentary. Add your own key in{' '}
                      <Link href="/account/ai" className="font-semibold text-blue-info underline-offset-2 hover:underline">
                        AI settings
                      </Link>{' '}
                      to use a model of your choice.
                    </p>
                  ) : (
                    <>
                      {/* The page's source line does not name the reader's own figures, as the panel's does. */}
                      {onPage && bookGoes ? <p>Your holdings, your watchlist and your cash, goal and risk settings go with your question.</p> : null}
                      <Link href="/account/how-it-works" className="inline-flex min-h-11 items-center text-sm font-medium text-blue-info hover:underline">
                        How Lyra works
                      </Link>
                    </>
                  )}
                  {empty ? moreQuestions : <p>Tap a question you asked to save it or to start a new chat.</p>}
                </div>
              </details>
            </div>
          </>
        )}
        {/* Drawn at the page root, over Ask. A link in it closes Ask too, as one in an answer does. */}
        {trying ? createPortal(<PretendTradeSheet symbol={trying} cameFrom="ask" onClose={() => setTrying(null)} />, document.body) : null}
    </>,
  );
}

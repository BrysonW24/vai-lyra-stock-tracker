'use client';

import { dayInWords } from '@/lib/local-day';
import { deviceTimezone } from '@/lib/timezone';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { accountSave } from '@/lib/account-save';
import { bumpAiUsage } from '@/lib/usage-store';
import Link from 'next/link';
import { X, ArrowUp, ArrowUpRight, Check, ChevronRight, CircleAlert, Gauge, KeyRound, Loader2, Newspaper, Plus, RotateCcw, Sparkles, SquarePen, Star, TrendingUp, Undo2 } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { Action, ICON, IconTile, Notice } from '@/components/ScreenKit';
import { loadAi, loadProfile, loadAgent, type AiSettings } from '@/lib/account';
import { addLocalWatchItem, loadLocalWatchlist, removeLocalWatchItem } from '@/lib/local-watchlist';
import { addLocalHolding, loadLocalHoldings, removeLocalHolding } from '@/lib/local-portfolio';
import { addLocalTradeLog, undoLocalTradeLog, LOCAL_TRADE_ID_PREFIX } from '@/lib/local-trades';
import { NOT_COVERED } from '@/lib/request-quote';
import { brandButtonClass } from '@/lib/ui';
import { Sentences } from '@/components/Sentences';
import { useModalDialog } from '@/components/useModalDialog';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';
import { loadSavedPrompts, toggleSavedPrompt } from '@/lib/saved-prompts';
import type { ChatProfile } from '@/lib/ai/chat-context';
import { usePathname } from 'next/navigation';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import {
  aiFailureMessage,
  normaliseAiFailureReason,
  type AiFailureReason,
} from '@/lib/ai/failures';
import { loadShareBook, saveShareBook } from '@/lib/ai/share-book';
import { whoAnswers } from '@/lib/ai/who-answers';
import { soloHoldingsForModel, soloWatchForModel } from '@/lib/ai/solo-book';
import { withoutTradeTurns } from '@/lib/ai/trade-turns';
import { isTypedPair } from '@/lib/trading/trade-intent';

interface ProposedAction {
  type: 'add_watchlist' | 'add_portfolio' | 'log_trade';
  symbol: string;
  side?: 'buy';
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

const figure = (n: number, digits = 4) => n.toLocaleString('en-US', { maximumFractionDigits: digits });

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
  if (shares && price && isTypedPair(shares, price)) {
    const base = `Records ${figure(shares, 4)} shares at $${figure(price)}`;
    // The trade row is always written with the TYPED day; a held name keeps the EARLIER of its own day and the typed one (migration 093).
    const keepsHeld = Boolean(held?.purchaseDate && action.typedDate && action.typedDate > held.purchaseDate);
    const day = action.typedDate ? `dated ${dayInWords(action.typedDate)}` : "with today's date";
    const fee = action.typedFee ? `, plus a $${figure(action.typedFee, 2)} fee${held ? ' (added to the fees on this holding)' : ''}` : '';
    const note = keepsHeld ? ` You already hold ${action.symbol} from ${dayInWords(held!.purchaseDate!)}, so that holding keeps its earlier date.` : '';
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

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  action?: ProposedAction;
  actionStatus?: 'proposed' | 'running' | 'done' | 'undone' | 'failed' | 'demo' | 'dismissed';
  /** Why it failed, when there is more to say than "try again". */
  actionError?: string;
  undoId?: string;
  /** The share count and price the log took, once a trade is confirmed. */
  recorded?: { shares: number; price: number };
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
  // whoAnswers() needs to say, before anything is sent, who will answer this reader.
  authenticated?: boolean;
}

const ACTION_LABEL: Record<ProposedAction['type'], string> = {
  add_watchlist: 'Add to watchlist',
  add_portfolio: 'Add to portfolio',
  log_trade: 'Log trade',
};

interface ChatWidgetProps {
  open: boolean;
  onClose: () => void;
}

type Status = 'idle' | 'sending' | 'error';

/**
 * Strip any stray markdown a model might emit despite the plain-text instruction: bold/italic
 * asterisks, inline-code backticks, and leading heading hashes. Belt-and-suspenders so the
 * bubble never shows raw "**".
 */
function stripMarkdown(s: string): string {
  return s
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/^\s*#{1,6}\s*/, '')
    .trim();
}

/**
 * Render Lyra's reply cleanly: paragraphs split on blank lines, "-"/"*" lines become real
 * bullets, and any stray markdown is stripped. The canonical prompt asks for plain text, so
 * this is mostly a safety net. User messages render as plain text.
 */
function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (!bullets.length) return;
    const items = bullets;
    bullets = [];
    blocks.push(
      <ul key={`u${blocks.length}`} className="list-disc space-y-1 pl-4 marker:text-ink-dim">
        {items.map((b, i) => (
          <li key={i}>{b}</li>
        ))}
      </ul>,
    );
  };
  for (const line of text.split('\n')) {
    const t = line.trim();
    const bullet = t.match(/^[*-]\s+(.*)$/);
    if (bullet) {
      bullets.push(stripMarkdown(bullet[1]));
    } else {
      flush();
      const cleaned = stripMarkdown(t);
      if (cleaned) blocks.push(<p key={`p${blocks.length}`}>{cleaned}</p>);
    }
  }
  flush();
  return <div className="space-y-2">{blocks}</div>;
}

/** Browse-and-tap question categories - every prompt is answerable from the user's dashboard. */
/** With the book kept on the device the model cannot see it, so only questions the scan can answer are offered. */
const BOOK_FREE_CATEGORIES: { label: string; questions: string[] }[] = [
  { label: 'Start here', questions: ['What does the score mean?', 'Which names are strongest today?', 'Are any prime setups forming?'] },
  { label: 'Signals', questions: ['What are the top signals right now?', 'Which signals improved the most this scan?'] },
  { label: 'Catalysts', questions: ['Any catalysts I should watch this week?', "What's the next big event on the calendar?"] },
  { label: 'Macro', questions: ["What's the market regime right now?"] },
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
      'Summarise the risk in my book.',
      'Which of my holdings has the weakest signal?',
      'How is my book performing overall?',
      'Where am I most concentrated?',
    ],
  },
  {
    label: 'Signals',
    questions: [
      'What are the top signals right now?',
      'Which signals improved the most this scan?',
      'Are any prime setups forming?',
    ],
  },
  {
    label: 'Catalysts',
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
    label: 'Macro',
    questions: ["What's the market regime right now?", 'How does the macro backdrop affect my book?'],
  },
];

/**
 * Ask Lyra - a grounded research copilot. Reads the local AI settings (BYOK) and the
 * onboarding profile, posts the conversation to /api/ai/chat where it's joined to the
 * deterministic dashboard, and renders the reply. When no model is connected it shows a
 * calm "connect a model" state rather than a dead box. Lyra phrases; it never invents a
 * number and never gives advice - that guardrail lives server-side.
 */
export function ChatWidget({ open, onClose }: ChatWidgetProps) {
  const [ai, setAi] = useState<AiSettings | null>(null);
  const pathname = usePathname();
  const [runtime, setRuntime] = useState<AiRuntimeStatus | null>(null);
  const [profile, setProfile] = useState<ChatProfile>({});
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [category, setCategory] = useState<string>(CATEGORIES[0].label);
  const [input, setInput] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [errorReason, setErrorReason] = useState<AiFailureReason | null>(null);
  const [shareBook, setShareBook] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  // Whether this conversation has carried the reader's device-held book (a no-account reader, with
  // their own key or with "Include my book" on). Earlier turns travel with every question, so a
  // conversation that carried the book is never continued by a request that withholds it.
  const bookInChat = useRef(false);

  const newChat = () => {
    setMessages([]);
    setSuggestions([]);
    setInput('');
    setStatus('idle');
    setErrorReason(null);
    bookInChat.current = false;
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
    fetch('/api/ai/status')
      .then((res) => res.json())
      .then((data: AiRuntimeStatus) => {
        if (!cancelled) setRuntime(data);
      })
      .catch(() => {
        if (!cancelled) setRuntime({ hostedOpenAi: false, hostedOpenAiModel: '', sharedGoogle: false });
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, status]);

  // Dialog lifecycle (shared with every other panel that covers the page): focus moves in on
  // open and back to the launcher on close, Tab stays inside the sheet, Escape closes, and the
  // page behind stops scrolling.
  useModalDialog({ open, container: sheetRef, initialFocus: closeBtnRef, onEscape: onClose });

  // Still waiting for the /api/ai/status response (fetch in-flight). Without a key of their own
  // everyone waits for it now - no-account mode included - because it says whether the free pool is on.
  const soloMode = !isSupabaseConfigured();
  // A visitor to a deployment with accounts who has not signed in has no book to read: the sheet must not offer one.
  const visitor = !soloMode && runtime != null && runtime.authenticated === false;
  const checkingRuntime = ai != null && (ai.mode === 'free' || !ai.apiKey?.trim()) && runtime == null;
  const freeOnly = ai?.mode === 'free';
  const hasOwnKey = !freeOnly && Boolean(ai?.apiKey?.trim());
  const answerer = freeOnly ? (runtime?.freeAvailable ? 'free' : 'none') : whoAnswers(runtime, ai?.provider);
  const usingFree = !hasOwnKey && answerer === 'free';
  const figuresAvailable = runtime != null && !hasOwnKey && answerer === 'none';
  const bookChoice = soloMode && (usingFree || figuresAvailable);
  const bookWithheld = bookChoice && !shareBook;
  const categories = bookWithheld || visitor ? BOOK_FREE_CATEGORIES : CATEGORIES;
  const chooseShareBook = (value: boolean) => {
    setShareBook(value);
    saveShareBook(value);
    // Switching it OFF mid-conversation starts a new chat: the earlier turns are sent with every
    // question, and answers already given may quote the book.
    if (!value && messages.length > 0) newChat();
  };

  const connected = ai != null && (hasOwnKey || runtime != null);

  const send = async (text: string, base: ChatMessage[] = messages) => {
    const trimmed = text.trim();
    if (!trimmed || status === 'sending' || !ai || !connected) return;
    // Without a key of their own, who answers - and so what may be sent - is only known once the
    // status call has come back. Nothing goes out before the sheet can say where it is going.
    if (checkingRuntime) return;
    // A conversation that carried the book is not continued by a question that withholds it: the
    // earlier turns (and the answers that quoted the book) would go with it. Start afresh instead.
    const prior = bookWithheld && bookInChat.current ? [] : base;
    bookInChat.current = soloMode && !bookWithheld ? true : prior.length === 0 ? false : bookInChat.current;
    const next = [...prior, { role: 'user' as const, content: trimmed }];
    setMessages(next);
    setInput('');
    setSuggestions([]);
    setStatus('sending');
    setErrorReason(null);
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
      if (!figuresAvailable) bumpAiUsage();
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: tradesShared ? next : withoutTradeTurns(next, deviceTimezone(), soloMode ? loadLocalHoldings().map((h) => h.symbol) : []), ai: freeOnly ? { ...ai, apiKey: '' } : ai, profile, agentActions, soloContext, timezone: deviceTimezone(), screen: pathname ?? undefined }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        text?: string;
        reason?: string;
        suggestions?: string[];
        action?: ProposedAction | null;
        figuresOnly?: boolean;
        answeredBy?: string;
      };
      if (data.ok && data.text) {
        const action =
          data.action && (data.action.type === 'add_watchlist' || data.action.type === 'add_portfolio' || data.action.type === 'log_trade')
            ? data.action
            : undefined;
        setMessages((m) => [
          ...m,
          {
            role: 'assistant',
            content: data.text as string,
            action,
            actionStatus: action ? 'proposed' : undefined,
            figuresOnly: data.figuresOnly === true,
            // The sheet said the hosted model would answer; it could not, and the free one did.
            freeStandIn: data.answeredBy === 'free_pool' && !usingFree && data.figuresOnly !== true,
          },
        ]);
        setSuggestions(Array.isArray(data.suggestions) ? data.suggestions.slice(0, 3) : []);
        setStatus('idle');
      } else {
        setErrorReason(normaliseAiFailureReason(data.reason));
        setStatus('error');
      }
    } catch {
      setErrorReason('provider_unavailable');
      setStatus('error');
    }
  };

  /** Confirm-to-act: the user explicitly approved, so deterministic code performs the reversible action. */
  const runAction = async (i: number) => {
    const msg = messages[i];
    if (!msg.action || msg.actionStatus === 'running' || msg.actionStatus === 'done') return;
    const { type, symbol } = msg.action;
    const quantity = Number(msg.qty);
    const averageBuyPrice = Number(msg.price);
    const tradeShares = msg.action.typedShares ?? positiveDraft(msg.qty);
    const tradePrice = msg.action.typedPrice ?? positiveDraft(msg.price);
    if (type === 'log_trade' && (!tradeShares || !tradePrice || !isTypedPair(tradeShares, tradePrice))) {
      setMessages((m) => m.map((x, j) => j === i
        ? { ...x, actionStatus: 'failed', actionError: 'Enter the shares and actual fill price you paid before confirming.' }
        : x));
      return;
    }
    if (type === 'add_portfolio' && (
      !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(msg.qty?.trim() ?? '') ||
      !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(msg.price?.trim() ?? '') ||
      !Number.isFinite(quantity) || quantity <= 0 ||
      !Number.isFinite(averageBuyPrice) || averageBuyPrice <= 0
    )) {
      setMessages((m) => m.map((x, j) => j === i
        ? { ...x, actionStatus: 'failed', actionError: 'Enter a quantity and buy price greater than zero.' }
        : x));
      return;
    }

    setMessages((m) => m.map((x, j) => (j === i ? { ...x, actionStatus: 'running' } : x)));
    try {
      const endpoint = type === 'add_watchlist' ? '/api/watchlist' : type === 'add_portfolio' ? '/api/portfolio' : '/api/trades';
      const payload =
        type === 'add_watchlist'
          ? { symbol }
          : type === 'add_portfolio'
            ? { symbol, quantity, averageBuyPrice }
            : { side: msg.action.side ?? 'buy', symbol, notional: msg.action.notional ?? 0, shares: tradeShares, price: tradePrice, fee: msg.action.typedFee, tradedOn: msg.action.typedDate, timezone: deviceTimezone(), source: 'chat' };
      const res = await accountSave(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = (await res.json()) as { ok?: boolean; demo?: boolean; data?: { id?: string; quantity?: number; fillPrice?: number }; error?: string };
      let outcome: Pick<ChatMessage, 'actionStatus' | 'undoId' | 'actionError' | 'recorded'>;
      if (data.ok) {
        const { quantity, fillPrice } = data.data ?? {};
        outcome = { actionStatus: 'done', undoId: data.data?.id, recorded: quantity && fillPrice ? { shares: Number(quantity), price: Number(fillPrice) } : undefined };
      } else if (data.demo) {
        // Solo/demo deployment - there is no server store AT ALL, so "sign in to save" would
        // point at accounts that do not exist. Save to the browser-local twins instead; the
        // local- undo ids route undoAction to the same stores.
        if (type === 'add_watchlist') {
          outcome = addLocalWatchItem({ symbol })
            ? { actionStatus: 'done', undoId: `${LOCAL_TRADE_ID_PREFIX}${symbol}` }
            : { actionStatus: 'failed' };
        } else if (type === 'add_portfolio') {
          outcome = addLocalHolding({ symbol, quantity, averageBuyPrice })
            ? { actionStatus: 'done', undoId: `${LOCAL_TRADE_ID_PREFIX}${symbol}` }
            : { actionStatus: 'failed' };
        } else {
          let refused: string | undefined;
          const log = await addLocalTradeLog({ side: msg.action.side ?? 'buy', symbol, notional: msg.action.notional ?? 0, shares: tradeShares ?? undefined, price: tradePrice ?? undefined, fee: msg.action.typedFee, tradedOn: msg.action.typedDate, source: 'chat', onRefused: (reason) => { refused = reason; } });
          // null = no notional or no live quote - refusing beats logging a made-up fill.
          outcome = log ? { actionStatus: 'done', undoId: log.id, recorded: { shares: log.quantity_delta, price: log.fill_price } } : { actionStatus: 'failed', actionError: refused };
        }
      } else if (res.status === 401) {
        // Configured deploy, signed out: accounts DO exist here, so "sign in to save" is right.
        outcome = { actionStatus: 'demo' };
      } else {
        outcome = { actionStatus: 'failed', actionError: data.error === NOT_COVERED ? data.error : undefined };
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
      else undoLocalTradeLog(msg.undoId);
      setMessages((m) => m.map((x, j) => (j === i ? { ...x, actionStatus: 'undone' } : x)));
      return;
    }
    const endpoint = msg.action.type === 'add_watchlist' ? '/api/watchlist' : msg.action.type === 'add_portfolio' ? '/api/portfolio' : '/api/trades';
    setMessages((m) => m.map((x, j) => (j === i ? { ...x, actionStatus: 'running' } : x)));
    try {
      await fetch(endpoint, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: msg.undoId }) });
      setMessages((m) => m.map((x, j) => (j === i ? { ...x, actionStatus: 'undone' } : x)));
    } catch {
      setMessages((m) => m.map((x, j) => (j === i ? { ...x, actionStatus: 'done' } : x)));
    }
  };

  if (!open) return null;

  const empty = messages.length === 0;
  // The render's one source line; a no-account reader who shares their book is told it goes too.
  const answersFrom = bookChoice && !bookWithheld ? "Answers come from today's scan and your book" : "Answers come from today's scan";
  // Three to start with; the rest of the questions, and saving them, sit under "More questions".
  const starters = [
    { q: 'What does the score mean?', icon: Gauge, group: 'desk' as const },
    { q: 'Which names are strongest today?', icon: TrendingUp, group: 'discover' as const },
    bookWithheld || visitor
      ? { q: 'What moved the market today?', icon: Newspaper, group: 'research' as const }
      : { q: 'What changed on my watchlist?', icon: Star, group: 'practice' as const },
  ];
  const inCategory = (categories.find((c) => c.label === category) ?? categories[0]).questions.filter((q) => !starters.some((s) => s.q === q));

  // One gradient primary at a time: the newest open confirm card takes it, otherwise Send has it.
  const openCard = messages.reduce((at, m, i) => (m.action && (m.actionStatus === 'proposed' || m.actionStatus === 'running' || m.actionStatus === 'failed') ? i : at), -1);

  // Free answers are spent: the box gives way to when they return, and the key link is the one primary.
  const limitReached = status === 'error' && (errorReason === 'free_pool_exhausted' || errorReason === 'budget');
  // The question that failed stays on screen; Try again sends it once more without a second copy.
  const lastQuestion = [...messages].reverse().find((m) => m.role === 'user')?.content;
  const retry = () => {
    if (!lastQuestion) return;
    void send(lastQuestion, messages.slice(0, messages.map((m) => m.role).lastIndexOf('user')));
  };

  const composer = (
    <div
      className={`flex items-end gap-2 rounded-panel border bg-panel p-1.5 pl-3 ${empty ? 'border-blue-focus ring-4 ring-blue-tint' : 'border-line-strong focus-within:border-blue-focus'}`}
    >
      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            send(input);
          }
        }}
        rows={1}
        aria-label="Message to Lyra"
        placeholder={empty ? 'Ask a question' : 'Ask a follow-up'}
        className="max-h-28 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-base leading-snug text-ink outline-none placeholder:text-ink-3"
      />
      <button
        type="button"
        onClick={() => send(input)}
        disabled={!input.trim() || status === 'sending' || checkingRuntime}
        aria-label="Send"
        className={`grid h-11 w-11 shrink-0 place-items-center rounded-cell transition disabled:cursor-not-allowed disabled:opacity-50 ${
          openCard < 0 ? 'bg-[image:var(--lyra-brand-gradient)] text-[color:var(--lyra-on-brand)] hover:brightness-105' : 'border border-line-strong bg-panel text-ink-2 hover:text-ink'
        }`}
      >
        {status === 'sending' ? <Loader2 size={ICON.body} className="animate-spin" /> : <ArrowUp size={ICON.body} />}
      </button>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ground/70 backdrop-blur-sm" onClick={onClose}>
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label="Lyra copilot chat"
        className="flex h-full max-h-[100dvh] w-full flex-col overflow-hidden bg-ground shadow-2xl sm:max-w-[440px] sm:border-l sm:border-line-strong"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
          <BrandLogo size={32} />
          <p className="min-w-0 flex-1 text-xl font-bold tracking-tight text-ink">Ask Lyra</p>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={newChat}
              aria-label="New chat"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-cell px-2 text-sm font-semibold text-blue-info hover:underline"
            >
              <SquarePen size={ICON.small} /> New
            </button>
          )}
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

        {/* Body */}
        {!connected ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-full border border-pending/25 bg-blue-tint text-pending">
              {checkingRuntime ? <Loader2 size={22} className="animate-spin" /> : <KeyRound size={22} />}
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
              onClick={onClose}
              className="mt-1 inline-flex items-center gap-1.5 rounded-cell border border-pending/40 bg-blue-tint px-4 py-2 text-xs font-semibold text-pending transition hover:bg-blue-deep/25"
            >
              <KeyRound size={13} /> Open AI settings
            </Link>
          </div>
        ) : (
          <>
            <div ref={scrollRef} role="log" aria-live="polite" aria-label="Conversation with Lyra" className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
              {empty && (
                <div className="space-y-3">
                  {composer}
                  {saved.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">Saved</p>
                      {saved.map((q) => (
                        <div key={q} className="flex items-stretch gap-1.5">
                          <button type="button" onClick={() => send(q)} className="min-h-11 flex-1 rounded-cell border border-line bg-panel px-3 py-2 text-left text-sm text-ink">
                            {q}
                          </button>
                          <button type="button" onClick={() => toggleSave(q)} aria-label="Unsave prompt" className="grid w-11 shrink-0 place-items-center rounded-cell border border-line bg-panel">
                            <Star size={ICON.small} className="fill-accent text-accent" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">Try one</p>
                  <ul className="overflow-hidden rounded-panel border border-line bg-panel">
                    {starters.map(({ q, icon, group }) => (
                      <li key={q} className="border-b border-line last:border-b-0">
                        <button type="button" onClick={() => send(q)} className="flex min-h-[52px] w-full items-center gap-3 px-3 py-1.5 text-left transition hover:bg-blue-tint">
                          <IconTile icon={icon} group={group} />
                          <span className="min-w-0 flex-1 text-base font-semibold leading-snug text-ink">{q}</span>
                          <ChevronRight aria-hidden size={ICON.small} className="shrink-0 text-ink-3" />
                        </button>
                      </li>
                    ))}
                  </ul>

                  <details className="group">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm font-semibold text-blue-info [&::-webkit-details-marker]:hidden">More questions</summary>
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-2">
                        {categories.map((c) => (
                          <button
                            key={c.label}
                            type="button"
                            aria-pressed={category === c.label}
                            onClick={() => setCategory(c.label)}
                            className={`min-h-11 rounded-full border px-4 text-sm ${category === c.label ? 'border-transparent bg-blue-tint font-semibold text-blue-info' : 'border-line-strong bg-panel text-ink-2'}`}
                          >
                            {c.label}
                          </button>
                        ))}
                      </div>
                      <div className="space-y-1.5">
                        {inCategory.map((q) => {
                          const isSaved = saved.includes(q);
                          return (
                            <div key={q} className="flex items-stretch gap-1.5">
                              <button type="button" onClick={() => send(q)} className="min-h-11 flex-1 rounded-cell border border-line bg-panel px-3 py-2 text-left text-sm text-ink transition hover:bg-blue-tint">
                                {q}
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleSave(q)}
                                aria-label={isSaved ? 'Unsave prompt' : 'Save prompt'}
                                className="grid w-11 shrink-0 place-items-center rounded-cell border border-line bg-panel"
                              >
                                <Star size={ICON.small} className={isSaved ? 'fill-accent text-accent' : 'text-ink-3'} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </details>

                  {visitor && (
                    <p className="text-xs text-ink-3">
                      Sign in to ask about your own holdings.{' '}
                      <Link href="/auth/login" onClick={onClose} className="font-semibold text-blue-info underline-offset-2 hover:underline">
                        Sign in
                      </Link>
                    </p>
                  )}
                </div>
              )}

              {messages.map((m, i) => (
                <div key={i} className={m.role === 'user' ? 'flex items-center justify-end gap-1' : 'flex justify-start'}>
                  {m.role === 'user' && (
                    <button
                      type="button"
                      onClick={() => toggleSave(m.content)}
                      aria-label={saved.includes(m.content) ? 'Unsave this question' : 'Save this question'}
                      className="grid h-11 w-11 shrink-0 place-items-center text-ink-3"
                    >
                      <Star size={ICON.small} className={saved.includes(m.content) ? 'fill-accent text-accent' : undefined} />
                    </button>
                  )}
                  <div
                    className={
                      m.role === 'user'
                        ? 'min-w-0 [overflow-wrap:anywhere] max-w-[85%] rounded-2xl rounded-br-sm bg-blue-tint px-3.5 py-2.5 text-base font-medium leading-snug text-ink'
                        : 'min-w-0 [overflow-wrap:anywhere] w-full rounded-panel border border-line bg-panel p-4 text-base leading-relaxed text-ink'
                    }
                  >
                    {m.role === 'user' ? m.content : <RichText text={m.content} />}
                    {m.role === 'assistant' && m.figuresOnly && (
                      <p className="mt-1.5 text-xs text-ink-dim">Figures only - no model wrote this reply.</p>
                    )}
                    {m.role === 'assistant' && m.freeStandIn && (
                      <p className="mt-1.5 text-xs text-ink-dim">
                        The hosted model could not answer, so Lyra&apos;s free open-source model (hosted by Cloudflare or Groq) wrote this reply.
                      </p>
                    )}
                    {m.role === 'assistant' && m.action && m.actionStatus !== 'dismissed' && (
                      <div className="mt-2 rounded-cell border border-pending/30 bg-blue-tint/60 p-2.5">
                        {(m.actionStatus === 'proposed' || m.actionStatus === 'running' || m.actionStatus === 'failed') && (
                          <>
                            <div className="flex items-center gap-1.5">
                              <Plus size={12} className="text-pending" />
                              <span className="text-xs font-semibold text-ink-title">
                                {ACTION_LABEL[m.action.type]}: {m.action.symbol}
                                {m.action.type === 'log_trade' && m.action.typedShares && m.action.typedPrice
                                  ? ` - ${figure(m.action.typedShares, 4)} shares at $${figure(m.action.typedPrice)}${m.action.typedFee ? `, $${figure(m.action.typedFee, 2)} fee` : ''}${m.action.typedDate ? `, ${dayInWords(m.action.typedDate)}` : ''}`
                                  : m.action.type === 'log_trade' && m.action.notional ? ` - $${m.action.notional.toLocaleString()}` : ''}
                              </span>
                            </div>
                            {m.action.type === 'add_portfolio' && (
                              <div className="mt-1.5 flex items-center gap-1.5">
                                <label className="text-xs uppercase tracking-wide text-ink-dim">Qty</label>
                                <input aria-label="Quantity" type="text" inputMode="decimal" value={m.qty ?? ''} onChange={(e) => { const value = e.target.value; setMessages((mm) => mm.map((x, j) => j === i ? { ...x, qty: value, actionStatus: 'proposed', actionError: undefined } : x)); }} disabled={m.actionStatus === 'running'} className="min-h-[44px] w-16 rounded-cell border border-line-strong bg-panel px-1.5 py-2 font-mono text-xs text-ink-title outline-none" />
                                <label className="text-xs uppercase tracking-wide text-ink-dim">Buy $</label>
                                <input aria-label="Buy price" type="text" inputMode="decimal" value={m.price ?? ''} onChange={(e) => { const value = e.target.value; setMessages((mm) => mm.map((x, j) => j === i ? { ...x, price: value, actionStatus: 'proposed', actionError: undefined } : x)); }} disabled={m.actionStatus === 'running'} className="min-h-[44px] w-20 rounded-cell border border-line-strong bg-panel px-1.5 py-2 font-mono text-xs text-ink-title outline-none" />
                              </div>
                            )}
                            {m.action.type === 'log_trade' && !m.action.typedShares && !m.action.typedPrice && (
                              <div className="mt-1.5 flex items-center gap-1.5">
                                <label className="text-xs uppercase tracking-wide text-ink-dim">Shares</label>
                                <input aria-label="Trade shares" type="text" inputMode="decimal" value={m.qty ?? ''} onChange={(e) => { const value = e.target.value; setMessages((mm) => mm.map((x, j) => j === i ? { ...x, qty: value, actionStatus: 'proposed', actionError: undefined } : x)); }} disabled={m.actionStatus === 'running'} className="min-h-[44px] w-20 rounded-cell border border-line-strong bg-panel px-1.5 py-2 font-mono text-xs text-ink-title outline-none" />
                                <label className="text-xs uppercase tracking-wide text-ink-dim">Fill $</label>
                                <input aria-label="Trade fill price" type="text" inputMode="decimal" value={m.price ?? ''} onChange={(e) => { const value = e.target.value; setMessages((mm) => mm.map((x, j) => j === i ? { ...x, price: value, actionStatus: 'proposed', actionError: undefined } : x)); }} disabled={m.actionStatus === 'running'} className="min-h-[44px] w-24 rounded-cell border border-line-strong bg-panel px-1.5 py-2 font-mono text-xs text-ink-title outline-none" />
                              </div>
                            )}
                            {m.action.type === 'log_trade' && <p className="mt-1 text-xs leading-snug text-ink-title">{willRecord(m.action, soloMode ? (loadLocalHoldings().find((h) => h.symbol === m.action!.symbol) ?? null) : null, positiveDraft(m.qty) && positiveDraft(m.price) ? { shares: positiveDraft(m.qty)!, price: positiveDraft(m.price)! } : null)}</p>}
                            <p className="mt-1 text-xs leading-snug text-ink-dim">
                              <Sentences plain headline="You confirm." lines={['Lyra never acts on its own.', 'You can undo it.']} />
                            </p>
                            <div className="mt-2 flex gap-2">
                              <Action quiet onClick={() => setMessages((mm) => mm.map((x, j) => (j === i ? { ...x, actionStatus: 'dismissed' } : x)))} disabled={m.actionStatus === 'running'} className="flex-1">
                                Not now
                              </Action>
                              <Action quiet={i !== openCard} onClick={() => runAction(i)} disabled={m.actionStatus === 'running'} className="flex-1">
                                {m.actionStatus === 'running' ? <Loader2 size={ICON.small} className="animate-spin" /> : <Check size={ICON.small} />} Confirm
                              </Action>
                            </div>
                            {m.actionStatus === 'failed' && <span role="alert" className="ml-2 text-xs text-negative-soft">{m.actionError ?? "Didn't go through - try again."}</span>}
                          </>
                        )}
                        {m.actionStatus === 'done' && (
                          <div className="flex items-center gap-1.5">
                            <Check size={12} className="text-positive" />
                            <span className="text-xs text-positive">
                              {m.action.type === 'log_trade'
                                ? m.undoId?.startsWith(LOCAL_TRADE_ID_PREFIX)
                                  ? // Local rows track holdings but not a cash balance - do not claim cash moved.
                                    `${m.action.symbol} trade logged on this device. Holdings updated.`
                                  : `${m.action.symbol} trade logged. Cash and holdings updated.`
                                : `${m.action.symbol} is ${m.action.type === 'add_watchlist' ? 'on your watchlist' : 'in your portfolio'}.`}
                              {m.recorded ? ` Recorded ${figure(m.recorded.shares, 4)} shares at $${figure(m.recorded.price)}.` : ''}
                            </span>
                            {m.action.type === 'log_trade' && (
                              <Link href="/trades" className="ml-auto inline-flex items-center justify-center gap-1 rounded border border-line-strong bg-panel px-1.5 py-0.5 text-xs text-ink-2 transition hover:text-ink max-sm:min-h-[44px] max-sm:px-3">
                                Open trade log <ArrowUpRight size={10} />
                              </Link>
                            )}
                            {m.undoId && (
                              <button type="button" onClick={() => undoAction(i)} className="inline-flex items-center justify-center gap-1 rounded-cell px-2 text-sm font-semibold text-blue-info hover:underline max-sm:min-h-[44px] max-sm:px-3">
                                <Undo2 size={ICON.small} /> Undo
                              </button>
                            )}
                          </div>
                        )}
                        {m.actionStatus === 'undone' && (
                          <div className="flex items-center gap-1.5 text-xs text-ink-3">
                            <RotateCcw size={11} /> Undone. {m.action.type === 'log_trade' ? `The ${m.action.symbol} trade is reversed.` : `${m.action.symbol} is off your ${m.action.type === 'add_watchlist' ? 'watchlist' : 'portfolio'}.`}
                          </div>
                        )}
                        {m.actionStatus === 'demo' && (
                          <div className="text-[10.5px] leading-snug text-accent">
                            You&apos;re in demo mode - <Link href="/auth/login" className="underline">sign in</Link> to save {m.action.symbol} to your real {m.action.type === 'add_watchlist' ? 'watchlist' : m.action.type === 'add_portfolio' ? 'portfolio' : 'trade log'}.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {status === 'sending' && (
                <div role="status" className="space-y-2.5 rounded-panel border border-line bg-panel p-4">
                  <p className="text-base text-ink-2">Reading today&apos;s scan</p>
                  {['w-11/12', 'w-4/5', 'w-1/2'].map((w) => (
                    <span key={w} aria-hidden className={`block h-3 rounded-full bg-well motion-safe:animate-pulse ${w}`} />
                  ))}
                </div>
              )}
              {status === 'error' && (
                <div className="flex gap-2.5">
                  <CircleAlert aria-hidden size={ICON.body} className="mt-3 shrink-0 text-negative-soft" />
                  <div className="min-w-0 flex-1">
                    {errorReason === 'free_pool_exhausted' || errorReason === 'budget' ? (
                      <div className="space-y-3">
                        <Notice
                          kind="trouble"
                          headline="Free answers are used up for today"
                          lines={['They come back at 11am Sydney time (10am in winter).', 'The allowance is shared by everyone using Lyra.']}
                        />
                        <Link href="/account/ai" onClick={onClose} className={`inline-flex min-h-11 items-center justify-center gap-1.5 ${brandButtonClass}`}>
                          <KeyRound size={ICON.small} /> Use my own AI key
                        </Link>
                        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">Still open</p>
                        <Link href="/radar" onClick={onClose} className="flex min-h-[52px] items-center gap-3 rounded-panel border border-line bg-panel px-3 py-1.5">
                          <IconTile icon={TrendingUp} group="discover" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-base font-semibold text-ink">Today&apos;s scan</span>
                            <span className="block text-xs text-ink-3">The same scores, without AI</span>
                          </span>
                          <ChevronRight aria-hidden size={ICON.small} className="shrink-0 text-ink-3" />
                        </Link>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <Notice
                          kind="trouble"
                          headline="No answer this time"
                          lines={[
                            errorReason === 'provider_unavailable' || errorReason === 'error' || errorReason == null
                              ? 'Lyra could not reach its answer service.'
                              : aiFailureMessage(errorReason),
                            ...(errorReason === 'provider_unavailable' || errorReason === 'error' || errorReason == null ? ['Your question is kept above.'] : []),
                          ]}
                        />
                        {lastQuestion && (
                          <Action quiet onClick={() => retry()}>
                            <RotateCcw size={ICON.small} /> Try again
                          </Action>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {status === 'idle' && messages.length > 0 && suggestions.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">Next</p>
                  <div className="flex flex-wrap gap-2">
                    {/* Every suggestion is a follow-up question: the render's "Ask" chip, blue with a spark. */}
                    {suggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => send(s)}
                        className="inline-flex min-h-11 min-w-0 max-w-full items-center gap-1.5 rounded-full bg-blue-tint px-3.5 py-1.5 text-left text-sm font-medium text-blue-info"
                      >
                        <Sparkles aria-hidden size={ICON.small} className="shrink-0" />
                        <span className="min-w-0 [overflow-wrap:anywhere]">{s}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Dock: once a conversation starts the box sits beside the newest answer. */}
            <div className={`space-y-2 px-4 py-3 ${empty ? '' : 'border-t border-line'}`}>
              {figuresAvailable && <p className="text-xs text-ink-3">Lyra can answer with figures from the scan.</p>}
              {bookChoice && (
                <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-xs leading-snug text-ink-2">
                  <input type="checkbox" checked={shareBook} onChange={(e) => chooseShareBook(e.target.checked)} className="h-4 w-4 shrink-0 accent-blue-focus" />
                  <span>
                    <span className="font-semibold text-ink-title">Include my book</span> -{' '}
                    {shareBook ? 'your holdings, watchlist and cash settings are sent with each question.' : 'off: your holdings, watchlist and cash settings stay on this device.'}
                  </span>
                </label>
              )}
              {!empty && (limitReached ? <p className="text-sm font-semibold text-ink-2">Back at 11am</p> : composer)}
              <p className="text-xs leading-relaxed text-ink-3">
                <span>{answersFrom}</span>. Research, not advice.
              </p>
              {usingFree ? (
                <details className="text-xs leading-relaxed text-ink-3">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center font-semibold text-blue-info [&::-webkit-details-marker]:hidden">How it works</summary>
                  <p className="max-h-40 overflow-y-auto">
                    A free open-source model answers.{bookChoice ? ' Your book stays on this device unless you tick Include my book.' : ''} Free answers are written by an open-source model hosted by Cloudflare or Groq. Your question and this conversation are sent to whichever of them answers, with a one-line tone instruction based on the experience and risk comfort you entered
                    {bookChoice
                      ? '. Your book - holdings with quantities and average prices, watchlist targets, and the cash and goal settings you entered - is sent only while Include my book is switched on; switching it off starts a new chat.'
                      : ', and the account details that ground the answer: your holdings and their profit or loss, your watchlist, and your cash, goal, horizon and risk settings.'}{' '}
                    Both say they do not train on it. There is a daily allowance shared by everyone - when it runs out you get the figures without the commentary. Add your own key in{' '}
                    <Link href="/account/ai" onClick={onClose} className="font-semibold text-blue-info underline-offset-2 hover:underline">
                      AI settings
                    </Link>{' '}
                    to use a model of your choice.
                  </p>
                </details>
              ) : (
                <Link href="/account/how-it-works" onClick={onClose} className="flex min-h-11 items-center text-xs font-semibold text-blue-info underline-offset-2 hover:underline">
                  How it works
                </Link>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

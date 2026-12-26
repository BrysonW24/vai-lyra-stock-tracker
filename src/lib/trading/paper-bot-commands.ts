/**
 * Paper-bot CLI. A small command set the user can drive the paper bot with - in-app, and (when a
 * channel is configured) from Telegram / WhatsApp. Every command routes through the SAME engine the
 * UI buttons use, so the safety properties are identical and structural:
 *
 *   - The allowlist has no live/real-money verb. There is no code path to live execution here.
 *   - `execute` only fills an intent that has been `approve`d (the engine re-checks risk at fill).
 *   - Unknown / live-sounding input is refused, never guessed into an action.
 *
 * No order waits here. The page that typed it holds the draft, signed for that caller, and sends it back
 * with the next command. A draft signed for someone else, changed, or older than 15 minutes is refused.
 */
import { z } from 'zod';
import { tradingCurrency } from '@/lib/fx';
import { markSourceWords, rateSourceWords } from '@/lib/mark-price';
import { moneyNamed, signedMoneyNamed, wholeMoneyNamed } from '@/lib/money-named';
import type { AiCreds } from '@/lib/ai/run-agent';
import { aiFailureMessage, normaliseAiFailureReason } from '@/lib/ai/failures';
import { beforeCurrencyCostWords } from './currency-cost-words';
import { realisedWords, whyNoTotal } from './no-total-words';
import { proposeBotRun, executeBotRun, runClose, type PaperFill } from './paper-bot';
import { getPaperAccountSummaryAuthAware as getPaperAccountSummary } from './paper-account-repo';
import { listFlags } from './notifications-store';
import { activeChannels } from './notify-delivery';
import { claimFor, signClaim, verifyClaim, type IntentStage } from './intent-signing';
import { siteHasAccounts } from './site-accounts';
import type { OrderIntent, PreTradeCheck } from './types';

export interface CommandResult {
  ok: boolean;
  kind: string;
  lines: string[];
  /** The draft for the page to hold and send with its next command. Null: let go of it. Absent: no change. */
  draft?: SignedDraft | null;
}

/** Why a proposal could not be assessed, in words - never a bare code or a check's own text. */
function proposeFailureWords(error: string | undefined, symbol: string): string {
  if (error === 'unknown_symbol') return `Lyra has no scan for ${symbol} yet.`;
  return aiFailureMessage(normaliseAiFailureReason(error));
}

/**
 * The page that made a draft holds it, signed, and sends it back with the next command. The server keeps
 * none, so a draft also outlives a restart.
 */
export interface SignedDraft {
  intent: OrderIntent;
  token: string;
}

/** A draft is good for this long. After it the price may have moved, so it has to be proposed again. */
export const DRAFT_GOOD_FOR_MS = 15 * 60 * 1000;
const TOO_OLD: CommandResult = { ok: false, kind: 'expired', lines: ['This order is more than 15 minutes old, so `propose` it again.'], draft: null };

const draftShape = z.object({
  intent: z.object({ id: z.string(), symbol: z.string(), side: z.enum(['buy', 'sell']), quantity: z.number().positive() }).passthrough(),
  token: z.string(),
});

const sign = (intent: OrderIntent, identity: string, stage: IntentStage): SignedDraft => ({ intent, token: signClaim(claimFor(intent, identity, stage, false)) });

/** The draft the page sent and the step its signature proves. Null for none, or one Lyra did not sign for this caller. */
function readDraft(sent: unknown, identity: string): { intent: OrderIntent; stage: IntentStage; tooOld: boolean } | null {
  const draft = draftShape.safeParse(sent);
  if (!draft.success) return null;
  const intent = draft.data.intent as unknown as OrderIntent;
  // The id ends in the time the order was made, and the signature covers the id.
  const madeAt = Number(/_(\d{13})$/.exec(intent.id)?.[1]);
  const tooOld = !(Date.now() - madeAt <= DRAFT_GOOD_FOR_MS);
  if (verifyClaim(claimFor(intent, identity, 'approved', false), draft.data.token)) return { intent: { ...intent, status: 'approved' }, stage: 'approved', tooOld };
  if (verifyClaim(claimFor(intent, identity, 'proposed', false), draft.data.token)) return { intent, stage: 'proposed', tooOld };
  return null;
}

/** "fee $3.00, currency cost $0.80". A currency Lyra can't tell is said, never left as if there were no cost. */
const costWords = (costs: Pick<PaperFill, 'simulatedFee' | 'currencyCost' | 'currency'>) =>
  `fee ${moneyNamed(costs.simulatedFee, costs.currency)}${costs.currencyCost === null ? ', no currency cost counted' : costs.currencyCost > 0 ? `, currency cost ${moneyNamed(costs.currencyCost, costs.currency)}` : ''}`;

const HELP: string[] = [
  'Commands:',
  '  status              account equity, P/L, open positions',
  '  positions | pos     list open paper positions',
  '  pnl                 unrealised P/L summary',
  '  propose <SYM> <QTY> AI assesses readiness + drafts a paper order',
  '  approve             approve the pending paper order',
  '  execute | fill      simulate the fill (must be approved first)',
  '  close <SYM>         close a position and realise its P/L',
  '  flags | alerts      recent bot notifications',
  '  channels            where flags are delivered (Telegram / WhatsApp)',
  '  help | ?            this list',
];

const money = (n: number) => `$${n.toLocaleString()}`;
/** A share's price in its own currency. The session store does not name one, so its prices stay plain. */
const ownPrice = (n: number, currency: string | null | undefined) => (currency === undefined ? `${n}` : moneyNamed(n, currency));
const signed = (n: number) => `${n >= 0 ? '+' : ''}${n}`;

/** An account's own total, with its currency named. The session store does not name one. */
const total = (n: number, currency: string | undefined) => (currency === undefined ? money(n) : moneyNamed(n, currency));
const checkLines = (checks: PreTradeCheck[] = []) => checks.map((check) => `  - ${check.label}: ${check.detail}`);
const NO_CURRENCY: CommandResult = { ok: false, kind: 'no_currency', lines: ["Your currency isn't set, so set it in Your money before you start."] };
type Summary = NonNullable<Awaited<ReturnType<typeof getPaperAccountSummary>>>;
/** Money in two currencies with no rate between them has no total, nor has an account with a sale whose result is not known. */
const noTotal = (s: Summary) => `No total right now: Lyra ${whyNoTotal(s)}.`;
/** The gain on what is held, or why there is none: a share whose splits could not be read has no gain to add. */
const gainWords = (s: Summary) => {
  const unread = s.positions.filter((p) => p.splitsUnread).map((p) => p.symbol);
  return unread.length ? `unrealised P/L not known, as Lyra could not read the share splits for ${unread.join(', ')}` : `unrealised P/L ${signed(s.unrealisedPnl)} (${signed(s.unrealisedPnlPct)}%)`;
};

const UNREAD: CommandResult = { ok: false, kind: 'error', lines: ['Lyra could not read your practice account just now, so try again soon.'] };

/** Where the figures' prices and exchange rates are from, and their day, in the words the practice page uses. Nothing for a price that was not read. */
function sourceLines(s: Summary): string[] {
  const prices = s.positions.some((p) => !p.priceMissing) ? markSourceWords(s.priceSessions ?? []) : null;
  return [...(prices ? [prices] : []), ...rateSourceWords(s.rates)];
}

function statusLines(s: Summary): string[] {
  return [
    s.notCounted ? noTotal(s) : `equity ${total(s.equity, s.currency)}  ·  ${gainWords(s)}`,
    `${s.openPositions} open position${s.openPositions === 1 ? '' : 's'}  ·  ${s.fillCount} fill${s.fillCount === 1 ? '' : 's'}`,
    ...sourceLines(s),
  ];
}

/**
 * Execute one command line for a specific caller. `sent` is the draft their page holds, signed for
 * `identity`, so one person's proposal cannot be approved or executed by another; `flagOwner` (from
 * alertOwner; null for a visitor) scopes the notification feed so one user's flags never surface to another.
 * Reads/writes the in-memory stores and the engine.
 */
export async function runPaperBotCommand(rawLine: string, creds: AiCreds, identity: string, flagOwner: string | null, sent?: unknown): Promise<CommandResult> {
  const line = rawLine.trim();
  if (!line) return { ok: false, kind: 'noop', lines: ['Type `help` for commands.'] };
  const [verb, ...args] = line.split(/\s+/);
  const cmd = verb.toLowerCase();

  // Refuse anything that sounds like live/real trading - explicitly, not silently.
  if (['live', 'real', 'go-live', 'golive', 'buy!', 'sell!'].includes(cmd) || /\b(live|real money)\b/i.test(line)) {
    return { ok: false, kind: 'refused', lines: ['Live trading is permanently disabled. This bot is paper-only.'] };
  }

  switch (cmd) {
    case 'help':
    case '?':
      return { ok: true, kind: 'help', lines: HELP };

    case 'status': {
      const s = await getPaperAccountSummary();
      if (!s) return UNREAD;
      if (s.needsCurrency) return NO_CURRENCY;
      const channels = activeChannels();
      return { ok: true, kind: 'status', lines: [...statusLines(s), `channels: ${channels.length ? channels.join(', ') : siteHasAccounts() ? 'in the app only' : 'in-app only (set TELEGRAM_* to enable Telegram)'}`] };
    }

    case 'pos':
    case 'positions': {
      const s = await getPaperAccountSummary();
      if (!s) return UNREAD;
      if (s.needsCurrency) return NO_CURRENCY;
      if (!s.positions.length) return { ok: true, kind: 'positions', lines: ['No open paper positions. Try `propose NVDA 10`.'] };
      return { ok: true, kind: 'positions', lines: [...s.positions.map((p) => p.splitsUnread ? `${p.symbol}  ${p.quantity} @ ${ownPrice(p.avgEntryPrice, p.currency)}  result not known, as its share splits could not be read` : `${p.symbol}  ${p.quantity} @ ${ownPrice(p.avgEntryPrice, p.currency)} -> ${ownPrice(p.currentPrice, p.currency)}  ${p.notCounted ? signedMoneyNamed(p.unrealisedPnl, p.currency) : signed(p.unrealisedPnl)} (${signed(p.unrealisedPnlPct)}%)`), ...sourceLines(s)] };
    }

    case 'pnl': {
      const s = await getPaperAccountSummary();
      if (!s) return UNREAD;
      if (s.needsCurrency) return NO_CURRENCY;
      return { ok: true, kind: 'pnl', lines: [s.notCounted ? noTotal(s) : `${gainWords(s)} across ${s.openPositions} position${s.openPositions === 1 ? '' : 's'}  ·  equity ${total(s.equity, s.currency)}`, ...sourceLines(s)] };
    }

    case 'propose': {
      const symbol = (args[0] ?? '').toUpperCase();
      const quantity = Number(args[1]);
      if (!symbol || !Number.isFinite(quantity) || quantity <= 0) return { ok: false, kind: 'usage', lines: ['Usage: propose <SYMBOL> <QTY>   e.g. propose NVDA 10'] };
      const run = await proposeBotRun({ symbol, quantity, creds, owner: flagOwner, identity });
      if (run.status === 'error') return { ok: false, kind: 'error', lines: [`Could not assess ${symbol}: ${proposeFailureWords(run.error, symbol)}`] };
      if (run.status !== 'proposed') {
        const v = run.verdict as { readiness?: string; reasons?: string[] } | undefined;
        return { ok: true, kind: run.status, lines: [`${symbol}: ${run.status.replace(/_/g, ' ')}`, ...(run.report ? checkLines(run.report.blocking) : (v?.reasons ?? []).slice(0, 2).map((r) => `  - ${r}`))] };
      }
      const v = run.verdict as { readiness?: string; confidence?: number; reasons?: string[] } | undefined;
      return {
        ok: true,
        kind: 'proposed',
        lines: [
          `${symbol}: paper-eligible (confidence ${Math.round((v?.confidence ?? 0) * 100)}%)`,
          ...(v?.reasons ?? []).slice(0, 2).map((r) => `  - ${r}`),
          `intent: ${run.intent?.side.toUpperCase()} ${run.intent?.quantity} ${symbol} · ${wholeMoneyNamed(run.intent?.notionalValue ?? 0, tradingCurrency(symbol))} · ${run.intent?.status}`,
          ...(run.costs ? [`costs: ${costWords(run.costs)}`] : []),
          ...checkLines(run.report?.warnings),
          'Type `approve` then `execute` to simulate the fill.',
        ],
        draft: run.intent ? sign(run.intent, identity, 'proposed') : null,
      };
    }

    case 'approve': {
      const pending = readDraft(sent, identity);
      if (!pending) return { ok: false, kind: 'nothing', lines: ['Nothing to approve. `propose <SYM> <QTY>` first.'] };
      if (pending.tooOld) return TOO_OLD;
      const approved = { ...pending.intent, status: 'approved' as const };
      return { ok: true, kind: 'approved', lines: [`Approved ${approved.side.toUpperCase()} ${approved.quantity} ${approved.symbol}. Type \`execute\` to fill on paper.`], draft: sign(approved, identity, 'approved') };
    }

    case 'fill':
    case 'execute': {
      const toFill = readDraft(sent, identity);
      if (!toFill) return { ok: false, kind: 'nothing', lines: ['Nothing to execute. `propose` then `approve` first.'] };
      if (toFill.tooOld) return TOO_OLD;
      if (toFill.stage !== 'approved') return { ok: false, kind: 'guard', lines: ['Order is not approved. Type `approve` first.'] };
      const run = await executeBotRun(toFill.intent, flagOwner);
      if (run.saved) {
        // Only an order known to be unsaved is kept to try again. Any other could buy it twice.
        return { ok: false, kind: run.saved, lines: [run.error ?? 'This pretend trade was not saved.'], ...(run.saved === 'unsure' || run.saved === 'already_filled' ? { draft: null } : {}) };
      }
      if (run.status !== 'paper_executed' || !run.fill) {
        return { ok: false, kind: run.status, lines: [`Execution ${run.status.replace(/_/g, ' ')}${run.error ? `: ${run.error}` : ''}.`] };
      }
      const f = run.fill;
      return { ok: true, kind: 'filled', lines: [`Paper filled ${f.side.toUpperCase()} ${f.quantity} ${f.symbol} @ ${moneyNamed(f.fillPrice, f.currency)} · notional ${moneyNamed(f.notional, f.currency)} (${costWords(f)}, slippage ${moneyNamed(f.simulatedSlippage, f.currency)}).`], draft: null };
    }

    case 'close': {
      const symbol = (args[0] ?? '').toUpperCase();
      if (!symbol) return { ok: false, kind: 'usage', lines: ['Usage: close <SYMBOL>   e.g. close NVDA'] };
      const run = await runClose(symbol, flagOwner);
      if (run.status === 'no_position') return { ok: false, kind: 'no_position', lines: [`No open ${symbol} position to close.`] };
      if (run.status === 'blocked_by_risk') return { ok: false, kind: 'blocked', lines: [`Close blocked by the risk gate for ${symbol}.`] };
      if (run.status !== 'closed' || !run.fill) return { ok: false, kind: 'error', lines: (run.error ?? `Could not close ${symbol}.`).split('\n') };
      return { ok: true, kind: 'closed', lines: [`Closed ${run.fill.quantity} ${symbol} @ ${moneyNamed(run.fill.fillPrice, run.fill.currency)} · realised P/L ${realisedWords(run.realisedPnl, run.fill.currency)}${run.fill.currencyCost ? ` · currency cost ${moneyNamed(run.fill.currencyCost, run.fill.currency)}` : ''}`, ...(run.beforeCurrencyCost ? [beforeCurrencyCostWords(run.beforeCurrencyCost)] : [])] };
    }

    case 'flags':
    case 'alerts': {
      if (flagOwner === null) return { ok: false, kind: 'flags', lines: ['Sign in to see your alerts.'] };
      const flags = listFlags(flagOwner, 8);
      if (!flags.length) return { ok: true, kind: 'flags', lines: ['No flags yet.'] };
      return { ok: true, kind: 'flags', lines: flags.map((fl) => `[${fl.severity}] ${fl.message}`) };
    }

    case 'channels': {
      const ch = activeChannels();
      return {
        ok: true,
        kind: 'channels',
        lines: ch.length
          ? [`Flags are delivered to: ${ch.join(', ')}.`]
          : siteHasAccounts()
            ? ['These alerts show in the app only.']
            : ['In-app only. Set TELEGRAM_BOT_TOKEN + TELEGRAM_PAPER_CHAT_ID to deliver flags to Telegram. WhatsApp is the next provider.'],
      };
    }

    default:
      return { ok: false, kind: 'unknown', lines: [`Unknown command: ${verb}. Type \`help\`.`] };
  }
}

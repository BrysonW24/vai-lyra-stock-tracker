/**
 * Shared client-side types for the Paper Bot surface - the API response shapes the panels
 * render. Extracted from PaperBotView.tsx when the 970-line component was split into panels;
 * these mirror (a subset of) the server types in src/lib/trading/types.ts + paper-bot.ts.
 */
import type { OrderPriceFrom } from '@/lib/mark-price';
import type { PracticeEvidence } from '@/lib/trading/practice-evidence';
import type { BeforeCurrencyCost } from '@/lib/trading/paper-money';
import { aiFailureMessage, normaliseAiFailureReason } from '@/lib/ai/failures';

export interface MarketQuote {
  valid: boolean;
  symbol: string;
  name: string | null;
  price: number | null;
  currency: string | null;
  exchange: string | null;
  changePercent: number | null;
  /** ISO instant the price is from, when the source gives one. */
  asOf?: string | null;
  /** Exchange calendar day of a closing price that came with no instant. */
  sessionDate?: string;
  error?: string;
  /** Who the price came from, as the reader is told. */
  source?: string;
}

export type Action = 'propose' | 'approve' | 'execute';

export interface Verdict {
  readiness?: string;
  reasons?: string[];
  missingEvidence?: string[];
  citations?: string[];
  confidence?: number;
}

export interface Intent {
  id?: string;
  symbol: string;
  side: string;
  quantity: number;
  notionalValue: number;
  status: string;
  aiExplanation?: string;
  reasonCode?: string;
}

export interface Check {
  detail?: string;
  id: string;
  label: string;
  severity: string;
  passed: boolean;
}

export interface Report {
  passed: boolean;
  requiresApproval: boolean;
  blocking?: Check[];
  warnings?: Check[];
}

export interface Fill {
  symbol: string;
  side: string;
  quantity: number;
  fillPrice: number;
  notional: number;
  simulatedFee: number;
  /** 0: the share is in the account's currency. Null or absent: none was counted. */
  currencyCost?: number | null;
  simulatedSlippage: number;
  currency?: 'USD' | 'AUD' | null;
}

export interface BotRun {
  ok?: boolean;
  reason?: string;
  status?: string;
  verdict?: Verdict;
  intent?: Intent;
  report?: Report;
  fill?: Fill;
  /** What a proposed order would cost on top of the shares, in the share's own currency. */
  costs?: Pick<Fill, 'simulatedFee' | 'currencyCost' | 'currency'>;
  /** What one share costs on the scan, which the order was worked out from. Absent on the tour. */
  each?: { price: number; currency: 'USD' | 'AUD' | null };
  /** Where the price the order or the fill was worked out from came from. */
  price?: OrderPriceFrom;
  /** Why, and what could go wrong, each with its source. Absent when it was not read. */
  evidence?: PracticeEvidence;
  /** The reader's own stop and what is lost at it, in the share's own currency. Absent when they set none. */
  ifWrong?: { stopPrice: number; perShare: number; loss: number; currency: 'USD' | 'AUD' | null };
  /** How much of the practice account the share would be, and the limit for one share, in percent. */
  accountShare?: { percent: number; limit: number };
  requiresApproval?: boolean;
  /** Server-signed capability carried across propose -> approve -> execute (the approval gate). */
  token?: string;
}

export interface AccountPosition {
  symbol: string;
  quantity: number;
  avgEntryPrice: number;
  currentPrice: number;
  marketValue: number;
  unrealisedPnl: number;
  unrealisedPnlPct: number;
  /** No scan price: marked at entry, so the P/L is fees only. */
  priceMissing?: boolean;
  /** Set with `priceMissing`: there is a price, and the share's splits since the buy could not be read. */
  splitsUnread?: boolean;
  /** The currency its two prices are in; null when Lyra cannot name it. The value and profit are in the account's. */
  currency?: 'USD' | 'AUD' | null;
  /** No rate into the account's currency: listed in its own, and in none of the totals. */
  notCounted?: boolean;
  /** Bought before practice trades paid the currency cost: that part of its result has none in it. */
  beforeCurrencyCost?: BeforeCurrencyCost;
  /** What selling it all would cost in changing money, in the share's own currency. */
  saleCurrencyCost?: number;
}

export interface Account {
  positions: AccountPosition[];
  totalInvested: number;
  marketValue: number;
  unrealisedPnl: number;
  unrealisedPnlPct: number;
  openPositions: number;
  fillCount: number;
  startingEquity: number;
  equity: number;
  equityCurve: number[];
  /** When the last point of that line was saved. A point is saved only on a trade, so it can be weeks old. Absent when not known. */
  equityTo?: string;
  realisedPnl: number;
  closedTrades: number;
  /** How many of them made money, and how many lost it: one that came out even is neither. Absent in an older reply. */
  wins?: number;
  losses?: number;
  winRate: number;
  avgWin: number;
  avgLoss: number;
  expectancy: number;
  /** How many closed trades hold shares bought before practice trades paid the currency cost. */
  closedBeforeCurrencyCost?: number;
  dataSource: 'persisted' | 'demo';
  /** The currency the totals are in. Absent for a session with no account of its own. */
  currency?: string;
  /** The rates shares were turned into it at, each with its trading day. */
  rates?: Array<{ rate: number; from: string; to: string; session: string }>;
  /** Shares, held or sold, that no total holds: no rate, or a sale whose result is not known. */
  notCounted?: string[];
  /** Those of `notCounted` sold with share splits that could not be read. */
  splitsUnread?: string[];
  /** The site has accounts and nobody is signed in: a fill made now is saved nowhere. */
  signedOut?: boolean;
  /** The session the positions' prices are from, one for each exchange. Absent when none is priced. */
  priceSessions?: Array<{ market: string; open: boolean; day: string; oldest?: string; undated?: boolean }>;
  /** Signed in, and no currency is saved to open an account in. */
  needsCurrency?: boolean;
}

export interface Flag {
  id: string;
  kind: string;
  severity: 'action' | 'good' | 'warn' | 'info';
  message: string;
  symbol?: string;
  createdAt: string;
  read: boolean;
}

export interface CliEntry {
  cmd: string;
  ok: boolean;
  lines: string[];
}

/** The route answers with a reason code or a sentence; codes are put into words. */
export function runErrorText(reason: string | undefined): string {
  const known = normaliseAiFailureReason(reason);
  return known === reason || !reason ? aiFailureMessage(known) : reason;
}

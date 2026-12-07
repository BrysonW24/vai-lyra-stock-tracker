/**
 * The app's own check on a briefing item the writer sends - the same rules the worker's guard
 * applied, run again here against the very text the model was shown, before anything is stored.
 *
 * The worker is trusted to compose, not to decide what is true. So each item arrives with its
 * `grounding` (the page window the model read) and must pass four checks the app can make on its own:
 *   * every figure in the item is on the page (the unit-aware allow-set guardProse uses);
 *   * no advice, anywhere in it (the shared contract, contracts/guardrails/advice.json);
 *   * no call on a share price (the one forecast rule a news item is held to - a company may say
 *     what it will do next month; nobody may say where the price goes);
 *   * a ticker only where the page prints it.
 * An item that fails is DROPPED, never edited. The grounding is not stored.
 */
import { adviceFindings, priceCallFindings } from '@/lib/ai/guardrails/engine';
import { groundedNumberTokens } from '@/lib/ai/guardrails/prose';
import { assertNoFabricatedNumbers } from '@/lib/ai/guardrails/schema';

export interface IncomingBriefingItem {
  headline: string;
  lead: string;
  theme: string;
  desk: string;
  listed: boolean;
  exchange: string;
  ticker: string;
  what_happened: string;
  why_it_matters: string;
  risks: string;
  not_disclosed: string;
  sources: Array<{ label: string; url: string }>;
  lyra_symbols: string[];
  catch_up: boolean;
  grounding: string;
}

export interface ItemCheck {
  ok: boolean;
  /** Coarse reasons, safe to log and count: 'figure not in source', 'advice', 'price call', 'ticker not in source', 'no source'. */
  reasons: string[];
}

/** Everything a reader sees of an item - what the checks run on. */
export function itemText(item: IncomingBriefingItem): string {
  return [item.lead, item.headline, item.what_happened, item.why_it_matters, item.risks, item.not_disclosed].filter(Boolean).join(' ');
}

/** True when the page prints the ticker as a word of its own - "NVDA", "(NASDAQ: NVDA)", never inside another word. */
export function tickerPrinted(ticker: string, shown: string): boolean {
  if (!ticker) return true;
  const escaped = ticker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![A-Z0-9])${escaped}(?![A-Z0-9])`).test(shown);
}

export function checkBriefingItem(item: IncomingBriefingItem): ItemCheck {
  const reasons: string[] = [];
  const text = itemText(item);
  if (item.sources.length === 0 || item.sources.some((source) => !/^https?:\/\//.test(source.url))) reasons.push('no source');
  if (!item.grounding.trim()) reasons.push('no source');
  const figures = assertNoFabricatedNumbers(text, groundedNumberTokens(item.grounding));
  if (!figures.ok) reasons.push('figure not in source');
  if (adviceFindings(text).length > 0) reasons.push('advice');
  if (priceCallFindings(text).length > 0) reasons.push('price call');
  if (item.listed && item.ticker && !tickerPrinted(item.ticker, item.grounding)) reasons.push('ticker not in source');
  return { ok: reasons.length === 0, reasons: [...new Set(reasons)] };
}

/** The item as it is stored - the grounding dropped - in the shape briefingFromRow reads. */
export function storedItem(item: IncomingBriefingItem): Record<string, unknown> {
  const { grounding: _grounding, ...rest } = item;
  return rest;
}

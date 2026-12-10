/**
 * The words of levels 1 and 2, as templates with no model. Both stay factual: no opinion, no
 * forecast, no suggested action. Anything without a source, or whose words the advice or forecast
 * check would stop, is left out. Nothing here sends anything.
 */
import type { ContextCard } from '@/lib/ai/context-card';
import { adviceFindings, predictionFindings } from '@/lib/ai/guardrails/engine';
import { cuesEnabled, levelFor } from './levels';

const FACT_MAX_AGE_DAYS = 183;
const EVENT_MAX_AGE_DAYS = 14;
const MAX_CUES_A_DAY = 3;
const DAY_MS = 86_400_000;

export const NOT_KNOWN = 'your other accounts, debts, tax position or income';
export const NO_FIGURE = 'No sourced figure yet.';

const factual = (text: string): boolean => adviceFindings(text).length === 0 && predictionFindings(text).length === 0;
const sourced = (name: string, url: string): boolean => name.trim().length > 0 && /^https:\/\/\S+$/.test(url);

function recent(iso: string, nowMs: number, maxDays: number): boolean {
  const at = Date.parse(iso);
  return Number.isFinite(at) && at <= nowMs && nowMs - at <= maxDays * DAY_MS;
}

function day(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', timeZone }).format(new Date(iso));
}

/** One reviewed figure about a theme (level 1). */
export interface ThemeFact {
  theme: string;
  measure: string;
  value: number;
  unit: string;
  period: string;
  priorValue?: number;
  yearAgoValue?: number;
  sourceName: string;
  sourceUrl: string;
  published: string;
}

function change(now: number, then: number | undefined, over: string): string | null {
  if (then === undefined || !Number.isFinite(then) || then <= 0) return null;
  const pct = Math.round(((now - then) / then) * 1000) / 10;
  return `${pct > 0 ? '+' : ''}${pct}% on the ${over}`;
}

/** The context lines for one theme, or the plain statement that there is no figure. */
export function contextFor(theme: string, facts: ThemeFact[], nowMs: number, zone = 'Australia/Sydney'): string[] {
  const lines = facts
    .filter((fact) => fact.theme === theme && Number.isFinite(fact.value) && sourced(fact.sourceName, fact.sourceUrl))
    .filter((fact) => recent(fact.published, nowMs, FACT_MAX_AGE_DAYS) && factual(`${fact.measure} ${fact.unit} ${fact.period}`))
    .map((fact) => {
      const changes = [change(fact.value, fact.priorValue, 'quarter'), change(fact.value, fact.yearAgoValue, 'year')].filter(Boolean);
      const moved = changes.length ? `; ${changes.join(', ')}` : '';
      return `${fact.measure}: ${fact.value} ${fact.unit} for ${fact.period}${moved}. Source: ${fact.sourceName}, ${day(fact.published, zone)} (${fact.sourceUrl}).`;
    });
  return lines.length ? lines : [NO_FIGURE];
}

/** Something that happened, as the event detector reports it (level 2). */
export interface MarketEvent {
  id: string;
  occurredAt: string;
  headline: string;
  symbols: string[];
  themes: string[];
  sourceName: string;
  sourceUrl: string;
}

export interface Cue {
  eventId: string;
  /** The names of the reader's that it touches, the one to look at first. */
  symbols: string[];
  text: string;
  basedOn: string;
  notKnown: string;
}

export interface CueOptions {
  /** Theme to its listed names (content/theme-companies.jsonl). Matching is only ever this or a named symbol. */
  themeMembers: Record<string, string[]>;
  nowMs: number;
  /** `eventId:SYMBOL` already sent to this reader. */
  seen?: Set<string>;
  sentToday?: number;
  cues?: boolean;
}

export function cuesFor(card: ContextCard, events: MarketEvent[], options: CueOptions): Cue[] {
  const { themeMembers, nowMs, seen = new Set<string>(), sentToday = 0, cues = cuesEnabled() } = options;
  const room = Math.max(0, MAX_CUES_A_DAY - sentToday);
  if (levelFor(card, cues).level < 2 || room === 0) return [];

  const held = new Map((card.holdings ?? []).map((holding) => [holding.symbol, holding]));
  const watched = new Set(card.follows.watch ?? []);
  const timeZone = card.timeZone ?? 'Australia/Sydney';
  const out: Cue[] = [];

  for (const event of [...events].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))) {
    if (out.length >= room) break;
    const headline = event.headline.trim().replace(/[.\s]+$/, '');
    if (!headline || !sourced(event.sourceName, event.sourceUrl) || !recent(event.occurredAt, nowMs, EVENT_MAX_AGE_DAYS) || !factual(headline)) continue;

    const direct = new Set(event.symbols.map((symbol) => symbol.toUpperCase()));
    const sameTheme = new Set(event.themes.flatMap((theme) => themeMembers[theme] ?? []));
    // Named before same-theme, held before watched.
    const rank = (symbol: string) => (direct.has(symbol) ? 0 : 2) + (held.has(symbol) ? 0 : 1);
    const touched = [...new Set([...held.keys(), ...watched])]
      .filter((symbol) => (direct.has(symbol) || sameTheme.has(symbol)) && !seen.has(`${event.id}:${symbol}`))
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, 3);
    if (!touched.length) continue;

    const why = touched.map((symbol) => {
      const holding = held.get(symbol);
      const theme = direct.has(symbol) ? '' : ', in the same theme';
      if (!holding) return `You watch ${symbol}${theme}.`;
      const weight = holding.weightPct === null ? '' : `, ${Math.round(holding.weightPct)}% of your book`;
      return `You hold ${symbol}${weight}${theme}.`;
    });
    const on = day(event.occurredAt, timeZone);

    out.push({
      eventId: event.id,
      symbols: touched,
      text: `${headline}, ${on} (${event.sourceName}: ${event.sourceUrl}). ${why.join(' ')} See ${touched[0]}.`,
      basedOn: `${touched.map((symbol) => `your ${symbol} ${held.has(symbol) ? 'holding' : 'watch'}`).join(', ')}, the event of ${on}`,
      notKnown: card.holdings === null ? `what you hold, ${NOT_KNOWN}` : NOT_KNOWN,
    });
  }
  return out;
}

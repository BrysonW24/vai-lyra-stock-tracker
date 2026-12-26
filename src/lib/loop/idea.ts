/**
 * Today's idea as the Test an idea page draws it: the company, its price, the past setups one by one, and the short
 * words for why it is worth a look and what could go wrong. Pure. The choosing is `pickIdeas`', the same rule the
 * evening message uses; this only turns what it chose into what a card can show. Evidence and risk, never an instruction.
 */
import type { Dated, Pick, SetupRecord } from '@/lib/circle/goal-note';
import type { PassMark } from '@/lib/score-test';
import { tradeCurrency } from '@/lib/symbols';

export interface LoopRecord {
  rose: number;
  of: number;
  /** Trading days. */
  days: number;
  /**
   * Each past setup's move in percent, worst first. Null when they were not kept, are not as many as the count, or
   * the ones above the cost of a round trip are not as many as rose: the count is then said with no picture.
   */
  moves: number[] | null;
  mark: PassMark;
}

/** Where one figure on the card comes from and the day it is for. Every figure shown has one, or is not shown. */
export interface LoopSource {
  /** Which figure, in a word or two: "Price", "Setups like this", "Insiders". */
  about: string;
  source: string;
  /** YYYY-MM-DD. */
  on: string;
  /** The figure is from that day's closing price. */
  close?: boolean;
}

export interface LoopIdea {
  symbol: string;
  company: string;
  /** `change` is the move on the day the price is from (`priced.on`), which is not always today. */
  price: { value: number; change: number | null; currency: string } | null;
  record: LoopRecord | null;
  /** Why it is worth a look, each a few words: "3 insiders bought US$2.6M". */
  reasons: string[];
  /** What could go wrong, each a few words: "Up 11% in 30 days". */
  risks: string[];
  /** Cautions that are not a risk of their own: that its latest sales could not be checked. */
  cautions: string[];
  /** Where the price is from, and its day. */
  priced: Dated | null;
  /** The cost of a round trip, in percent, that a past setup had to beat to count as one that rose. Null when the record does not say. */
  cost: number | null;
  /** The source and day of the price, of the past setups, and of each reason and risk, in the order the card shows them. */
  sources: LoopSource[];
}

export type TodaysIdea =
  | { state: 'idea'; idea: LoopIdea }
  /** Nothing new worth a look today: a weekend, or no company with both a reason and a risk. */
  | { state: 'none' }
  /** Some part could not be read, so no company is shown. */
  | { state: 'failed' };

/** "23 Jun": the day and month of a YYYY-MM-DD day, whatever the reader's zone. */
export const shortDay = (day: string): string => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const signedPct = (n: number): string => `${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n).toFixed(1)}%`;
/** Where one figure is from and its day, as a card writes it under the figures. */
export const ideaSource = (each: LoopSource): string => `${each.about}: ${each.source}, ${shortDay(each.on)}${each.close ? ' close' : ''}`;

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const pct = (n: number) => `${Math.abs(n).toFixed(Math.abs(n) < 10 ? 1 : 0).replace(/\.0$/, '')}%`;
const millions = (usd: number) => (usd >= 1e6 ? `US$${(usd / 1e6).toFixed(1).replace(/\.0$/, '')}M` : `US$${Math.round(usd).toLocaleString('en-AU')}`);

const isRecord = (from: Dated): from is SetupRecord => 'rose' in from && 'of' in from;

/**
 * A reason or a risk in a few words, from the fact a line rests on. Null for what the card does not tag: the past
 * setups (they are the picture), and a results date (left out until the terms of the feed it comes from are settled).
 */
export function tagOf(from: Dated): string | null {
  if (isRecord(from) || !('kind' in from)) return null;
  const fact = from as Dated & { kind: string; people?: number; usd?: number; pct?: number; days?: number; score?: number };
  if (fact.kind === 'insiders' && finite(fact.people) && finite(fact.usd)) return `${fact.people} ${fact.people === 1 ? 'insider' : 'insiders'} bought ${millions(fact.usd)}`;
  if (fact.kind === 'revenue' && finite(fact.pct)) return `Sales ${fact.pct > 0 ? 'up' : 'down'} ${pct(fact.pct)} on a year before`;
  if (fact.kind === 'run' && finite(fact.pct) && finite(fact.days)) return `${fact.pct > 0 ? 'Up' : 'Down'} ${pct(fact.pct)} in ${fact.days} days`;
  if (fact.kind === 'setup' && finite(fact.score)) return `Lyra score ${Math.round(fact.score)} of 100`;
  return null;
}

const ABOUT: Record<string, string> = { insiders: 'Insiders', revenue: 'Sales', run: 'Price move', setup: 'Lyra score' };
/** A source as a reader knows it: the record's is Lyra's own. */
const named = (source: string) => (source === 'Track Record' ? "Lyra's Track Record" : source);
const sourced = (from: Dated): boolean => typeof from.source === 'string' && from.source.trim() !== '' && /^\d{4}-\d{2}-\d{2}$/.test(from.on);

/** The source of a fact the card tags. Null for one it does not tag. */
function tagSource(from: Dated): LoopSource | null {
  if (tagOf(from) === null) return null;
  const kind = (from as Dated & { kind: string }).kind;
  return { about: ABOUT[kind] ?? kind, source: named(from.source), on: from.on, ...(kind === 'run' ? { close: true } : {}) };
}

/** The record with every move, or with none when the moves kept do not add up to the count: the same rule the message's picture keeps. */
function recordOf(record: SetupRecord): LoopRecord {
  const { cost } = record;
  const kept = Array.isArray(record.moves) && record.moves.length === record.of && record.moves.every(finite) && finite(cost) ? [...record.moves].sort((a, b) => a - b) : null;
  const moves = kept && kept.filter((move) => move > (cost as number)).length === record.rose ? kept : null;
  return { rose: record.rose, of: record.of, days: record.days, moves, mark: record.mark };
}

/** Said when how a company's sales are going could not be told, as the evening message says it. */
export const SALES_NOT_CHECKED = 'Latest sales not checked';

/** What `pickIdea` chose, as the card shows it. */
export function loopIdea(pick: Pick): LoopIdea {
  const { idea } = pick;
  const tested = pick.why.map((line) => line.from).find(isRecord);
  // A fact with no source or no day is not tagged: a figure never stands on the card without them.
  const shown = (lines: Pick['why']) => lines.map((line) => line.from).filter(sourced);
  const tags = (lines: Pick['why']) => shown(lines).flatMap((from) => tagOf(from) ?? []);
  const record = tested && sourced(tested) ? tested : null;
  const price = idea.price && finite(idea.price.value) && idea.price.value > 0 ? idea.price : null;
  return {
    symbol: pick.symbol,
    company: idea.company.trim(),
    price: price ? { value: price.value, change: finite(price.change) ? price.change : null, currency: tradeCurrency(pick.symbol) } : null,
    record: record ? recordOf(record) : null,
    reasons: tags(pick.why),
    risks: tags(pick.wrong),
    cautions: pick.salesUnknown ? [SALES_NOT_CHECKED] : [],
    priced: price ? { source: price.source, on: price.on } : null,
    cost: record && finite(record.cost) ? record.cost : null,
    sources: [
      ...(price ? [{ about: 'Price', source: price.source, on: price.on, close: true }] : []),
      ...(record ? [{ about: 'Setups like this', source: named(record.source), on: record.on }] : []),
      ...[...shown(pick.why), ...shown(pick.wrong)].flatMap((from) => tagSource(from) ?? []),
    ],
  };
}

/** What the past setups' limit is, in the card's few words. A fail is said as plainly as a pass. */
export const LIMIT_WORDS: Record<PassMark, string> = {
  passed: 'Past results do not predict the next one',
  not_passed: 'The score has not passed its market test',
  too_early: 'Not yet shown to beat holding',
};

/**
 * The card's read of what was chosen. A company is shown only with a risk the card can show beside its reason: one
 * whose only risk is left out here (a results date) is not shown at all, so a reason never stands alone.
 */
export function todaysIdea(pick: Pick | null): TodaysIdea {
  if (!pick) return { state: 'none' };
  const idea = loopIdea(pick);
  return idea.risks.length > 0 ? { state: 'idea', idea } : { state: 'none' };
}

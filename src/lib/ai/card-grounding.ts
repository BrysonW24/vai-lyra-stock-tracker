/**
 * The context card as chat reads it. Code picks the lines; the model only phrases them.
 *
 * One source per figure: when the card priced every holding it owns what each is worth and its share
 * of the book, and the scan's own value and weight figures are left out. When it could not, it gives
 * plans and rules only and the scan's figures stand.
 *
 * What the reader was sent and how they rated it stay out: an old message carries old numbers.
 *
 * SERVER ONLY.
 */
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { buildContextCard, type CardHolding, type CardRule, type ContextCard } from '@/lib/ai/context-card';
import { formatCurrency } from '@/lib/format';
import { tradingCurrency } from '@/lib/fx';
import { localDayIso } from '@/lib/local-day';
import type { DashboardData } from '@/types/scanner';

/** A card slower than this is left out rather than eating the model's share of the route. */
const CARD_TIMEOUT_MS = 4_000;
const MAX_LINES = 20;

export function cardOwnsBook(card: ContextCard | null): boolean {
  return Boolean(card?.holdings?.length && card.holdings.every((holding) => holding.value !== null && holding.weightPct !== null));
}

/** A price or level in the share's own currency. */
function level(symbol: string, value: number): string {
  const currency = tradingCurrency(symbol);
  return currency ? `${formatCurrency(value, currency)} ${currency}` : `${value} (exchange currency)`;
}

const PLAN_WORDS: Record<CardHolding['plan'], string> = {
  no_plan: 'no stop or target written',
  inside: 'inside their plan',
  at_or_below_stop: 'at or below their stop',
  at_or_above_target: 'at or above their target',
  unpriced: 'plan not checked, no recent price',
};

/**
 * The day a stored bar time falls on, in the reader's zone. A bar stamped at an instant (an hourly bar,
 * 2026-12-10T22:00:00Z) is converted: that is already 11 Dec for a Sydney reader. A bar stamped at
 * midnight UTC or with no time is a daily bar that names its own session day, kept as written.
 */
export function barDay(stored: string, zone: string | null | undefined): string {
  const day = stored.slice(0, 10);
  const instant = /T(?!00:00(:00(\.0+)?)?(Z|\+00:?00)?$)\d{2}:\d{2}/.test(stored) && !Number.isNaN(Date.parse(stored));
  return instant ? localDayIso(new Date(stored), zone) : day;
}

function holdingLine(holding: CardHolding, currency: string, owns: boolean, zone?: string | null): string {
  if (holding.split === 'unchecked' || holding.split === 'unclear') {
    return `- ${holding.symbol}: ${holding.quantity} shares as recorded. Its value may not account for a share split, so give no value, weight, gain, stop or target for it.`;
  }
  const parts = [`${holding.quantity} shares`];
  if (owns) {
    parts.push(`worth ${formatCurrency(holding.value as number, currency)}`, `${holding.weightPct}% of the book`);
    if (holding.price !== null) parts.push(`last close ${level(holding.symbol, holding.price)} on ${barDay(String(holding.priceAsOf), zone)}`);
  }
  if (holding.stop !== null) parts.push(`their stop ${level(holding.symbol, holding.stop)}`);
  if (holding.target !== null) parts.push(`their target ${level(holding.symbol, holding.target)}`);
  if (holding.split === 'converted') {
    if (owns && holding.plan !== 'unpriced' && holding.plan !== 'no_plan') parts.push(PLAN_WORDS[holding.plan]);
    const why = holding.levelsLeftOut ? ' Their stop or target is left out because Lyra cannot tell whether it was written before or after the split: if asked, say so and give no figure for it.' : '';
    return `- ${holding.symbol}: ${parts.join(', ')}, counted in shares after a split.${why}`;
  }
  // A plan checked against a close the card is not quoting would be a second price.
  parts.push(owns || holding.plan === 'no_plan' ? PLAN_WORDS[holding.plan] : 'check the plan against the price in CONTEXT');
  return `- ${holding.symbol}: ${parts.join(', ')}.`;
}

function ruleLine(rule: CardRule): string | null {
  if (rule.kind === 'watch_price' && rule.unchecked) return `- ${rule.note} Give no distance from it and never say it was reached.`;
  if (rule.kind === 'watch_price') return `- ${rule.symbol}: watching for ${level(rule.symbol, rule.value)}.${rule.note ? ` ${rule.note}` : ''}`;
  if (rule.kind === 'watch_score') return `- ${rule.symbol}: watching for a score of ${rule.value}.`;
  if (rule.kind === 'max_weight') return `- ${rule.symbol}: above their own limit of ${rule.value}% for one holding.`;
  return null; // stops and targets are on the holding's line
}

/**
 * The scan's own book figures, with nothing left that a split could have made wrong: no value or gain
 * for a holding the card could not read across one, and then no weights, which share its total.
 */
export function withoutSplitDoubt(data: DashboardData, card: ContextCard | null): DashboardData {
  const doubted = new Set((card?.holdings ?? []).filter((holding) => holding.split === 'unchecked' || holding.split === 'unclear').map((holding) => holding.symbol));
  if (!doubted.size) return data;
  const none = Number.NaN;
  return {
    ...data,
    portfolio: data.portfolio.map((holding) => ({
      ...holding,
      portfolioWeight: none,
      ...(doubted.has(holding.symbol)
        ? { marketValue: none, unrealisedPnl: none, unrealisedPnlPercent: none, splitNote: holding.splitNote ?? `${holding.symbol} may not account for a share split.` }
        : {}),
    })),
  };
}

/** The block for the prompt, or '' when the card has nothing to say. */
export function renderContextCard(card: ContextCard): string {
  const owns = cardOwnsBook(card);
  const lines: string[] = [];

  if (card.holdings === null) lines.push('Holdings: could not be read just now. Do not say they have none.');
  else if (card.holdings.length) {
    lines.push(`Holdings (values in ${card.currency}):`, ...card.holdings.slice(0, MAX_LINES).map((holding) => holdingLine(holding, card.currency, owns, card.timeZone)));
  }

  const rules = (card.openRules ?? []).map(ruleLine).filter((line): line is string => line !== null);
  if (rules.length) lines.push('Their open rules:', ...rules.slice(0, MAX_LINES));

  if (card.goal) {
    const money = (value: number) => formatCurrency(value, card.currency);
    const progress = card.goal.current !== null && card.goal.toGo !== null
      ? `, now at ${money(card.goal.current)} with cash (${card.goal.progressPct}%), ${money(card.goal.toGo)} to go`
      : ', progress unknown';
    lines.push(`Goal: ${money(card.goal.target)}${progress}.`);
  }

  if (!lines.length) return '';
  return [
    'THEIR CARD (their own account, computed by code; for what they hold, its weight, their plans, rules and goal, use these figures and no others):',
    ...lines,
  ].join('\n');
}

/** The signed-in reader's card, read under their own session. Null when there is none to give. */
export async function loadReaderCard(): Promise<ContextCard | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const build = async () => {
      const client = await createSupabaseServerClient();
      if (!client) return null;
      const { data } = await client.auth.getUser();
      return data.user ? buildContextCard(client, data.user.id) : null;
    };
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), CARD_TIMEOUT_MS);
    });
    return await Promise.race([build(), late]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

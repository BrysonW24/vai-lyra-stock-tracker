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
import { buildContextCard, defaultDeps, type CardHolding, type CardRule, type ContextCard } from '@/lib/ai/context-card';
import { formatCurrency } from '@/lib/format';
import { askRateWords, rateForAsk, type AskRate } from '@/lib/ai/total-rate';
import { tradingCurrency } from '@/lib/fx';
import { exchangeDayOf } from '@/lib/price-as-of';
import type { FxRates } from '@/lib/portfolio-totals';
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

/** A stored instant as the reader's calendar day, e.g. "Thu 10 Dec". Read in their zone, never cut from the UTC string. */
export function dayInZone(iso: string, timeZone: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return new Intl.DateTimeFormat('en-AU', { timeZone, weekday: 'short', day: 'numeric', month: 'short' }).format(d);
}

/** The day a holding's price is from, on its own exchange: a Thursday price from New York is Thursday's to a reader in Sydney. */
function priceDayWords({ symbol, priceAsOf }: CardHolding): string {
  const day = exchangeDayOf({ symbol, lastUpdated: priceAsOf });
  return day ? `on ${dayInZone(`${day}T12:00:00Z`, 'UTC')}` : '(day not known)';
}

function holdingLine(holding: CardHolding, currency: string, owns: boolean): string {
  if (holding.split === 'unchecked' || holding.split === 'unclear') {
    return `- ${holding.symbol}: ${holding.quantity} shares as recorded. Its value may not account for a share split, so give no value, weight, gain, stop or target for it.`;
  }
  const parts = [`${holding.quantity} shares`];
  if (owns) {
    parts.push(`worth ${formatCurrency(holding.value as number, currency)}`, `${holding.weightPct}% of the book`);
    if (holding.price !== null) parts.push(`last close ${level(holding.symbol, holding.price)} ${priceDayWords(holding)}`);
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

/** Where the reader is when the browser did not say. */
export const DEFAULT_ZONE = 'Australia/Sydney';

/** The block for the prompt, or '' when the card has nothing to say. */
export function renderContextCard(card: ContextCard): string {
  const owns = cardOwnsBook(card);
  const lines: string[] = [];

  if (card.holdings === null) lines.push('Holdings: could not be read just now. Do not say they have none.');
  else if (card.holdings.length) {
    lines.push(`Holdings (values in ${card.currency || 'a currency that is not set'}):`, ...card.holdings.slice(0, MAX_LINES).map((holding) => holdingLine(holding, card.currency, owns)));
    // Only where a value is given: with none, nothing on the card was converted.
    if (owns && card.rates?.length) lines.push(`Converted at ${card.rates.map(askRateWords).join(' and ')}. Give the rate's day and source when you state a converted value.`);
  }

  const rules = (card.openRules ?? []).map(ruleLine).filter((line): line is string => line !== null);
  if (rules.length) lines.push('Their open rules:', ...rules.slice(0, MAX_LINES));

  if (card.goal) {
    const money = (value: number) => (card.currency ? formatCurrency(value, card.currency) : `${formatCurrency(value, '')} (currency not set)`);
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

/**
 * The signed-in reader's card, read under their own session. Null when there is none to give.
 * `fx` is the rate of the total on their pages (`data.fx`). Without it a holding in the other currency has no value here.
 */
export async function loadReaderCard(fx: FxRates | null = null): Promise<ContextCard | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const build = async () => {
      const client = await createSupabaseServerClient();
      if (!client) return null;
      const { data } = await client.auth.getUser();
      if (!data.user) return null;
      const rates: AskRate[] = [];
      const card = await buildContextCard(client, data.user.id, {
        ...defaultDeps,
        rate: async (from, to) => {
          const found = await rateForAsk(from, to, fx);
          if (found) rates.push(found);
          return found?.rate ?? null;
        },
      });
      return rates.length ? { ...card, rates } : card;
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

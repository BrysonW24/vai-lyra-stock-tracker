import type { Column, ColumnTone, FootWord } from '@/components/ScreenKitColumns';
import { displaySymbol, formatWholeCurrency } from '@/lib/format';
import { formatRate } from '@/lib/goal';
import { roundly } from '@/lib/goal-chart';
import { heldPriceWords } from '@/lib/mark-price';
import { MIXED_DAYS, worthWhen } from '@/lib/portfolio-figures';
import type { FxRates } from '@/lib/portfolio-totals';
import { currencyOf } from '@/lib/portfolio-totals';
import { priceSources, priceStampOf } from '@/lib/price-as-of';
import type { PortfolioHolding } from '@/types/scanner';
import { FEES_BESIDE_PCT, FEE_DRAWN_PCT, MOST_YEARS, NEAR_AVERAGE_POINTS, SPREADS, SPREAD_STEP, allAtOnce, equalSpreadLoss, feeTaken, growthByYear, halvedLoss, madeUpFall, type MarketPictures, type NameShare, type PicturePlan } from '@/lib/goal-pictures';

/**
 * What each card of "Your goal in six pictures" says and draws (goal-teach-b-v3.html, approved by the founder on
 * 25 Dec 2026): one figure, one picture, one line. The figures are made in goal-pictures.ts; this turns them into
 * words and the kit's chart props, and the components only place them.
 */

export const PICTURE_TITLES = ['Growth on growth', 'Each month, or all at once', 'What fees take', 'One bet, or many', 'Falls are normal', 'The long run'] as const;
export const PICTURE_COUNT = PICTURE_TITLES.length;
export { PICTURES_ROW_LINE } from '@/lib/goal-pictures-row';

export type CardPicture =
  | { kind: 'columns'; columns: Column[]; foot: 'each' | 'ends' | FootWord[]; scale: 'money' | 'percent' | 'count' | 'parts'; marks?: number[]; level?: { value: number; name: string }; unit?: string }
  | { kind: 'lines'; lines: Array<{ name: string; points: number[] }>; ends: [string, string] }
  | { kind: 'fall'; depths: number[]; limitPct: number; ends: [string, string] };

export interface PictureCard {
  title: string;
  /** The small label over the figure. */
  label: string;
  figure: string;
  /** The muted line under the figure. */
  note: string;
  picture: CardPicture | null;
  /** What a screen reader hears in place of the picture, figures included. */
  said: string;
  keys: Array<{ tone: ColumnTone; says: string; figure?: string }>;
  /** Figures beside the picture, each a label and its amount. */
  beside: Array<{ label: string; value: string }>;
  /** What the picture shows, one sentence to a line. Empty when there is nothing true to say. */
  line: string[];
  /** The small print, one sentence to a line: what the figures are worked out from, or where they came from. */
  foot: string[];
}

const money = (value: number, currency: string) => formatWholeCurrency(roundly(Math.max(0, value)), currency);
/** "19%", or "4.5%" under ten. */
const part = (pct: number) => `${pct >= 9.95 ? pct.toFixed(0) : pct.toFixed(1).replace(/\.0$/, '')}%`;
const yearNames = (years: number) => Array.from({ length: years }, (_, year) => `Year ${year + 1}`);
const footFor = (count: number): 'each' | 'ends' => (count <= 5 ? 'each' : 'ends');

/** The small print under a card worked out from the plan. */
export function arithmeticFoot(plan: PicturePlan, more: string[] = []): string[] {
  const first = plan.example
    ? [`An example: ${formatWholeCurrency(plan.startAmount, plan.currency)} at ${formatRate(plan.yearlyPct)} a year`]
    : [`Arithmetic on your answers at ${formatRate(plan.yearlyPct)} a year, from the day you set your goal`, 'Not a forecast'];
  return [...first, ...more, ...(plan.shortened ? [`Drawn to ${MOST_YEARS} years`] : [])];
}

/** Card 1: the same rate adds more each year. */
export function growthCard(plan: PicturePlan): PictureCard {
  const growth = growthByYear(plan);
  const names = yearNames(plan.years);
  const last = growth[plan.years - 1]!;
  const first = growth[0]!;
  const lastWords = money(last, plan.currency);
  const firstWords = money(first, plan.currency);
  return {
    title: PICTURE_TITLES[0],
    label: `Growth in year ${plan.years}`,
    figure: lastWords,
    note: plan.years > 1 ? `Year 1 adds ${firstWords}` : `At ${formatRate(plan.yearlyPct)} a year`,
    picture: { kind: 'columns', columns: growth.map((value, year) => ({ name: names[year]!, value })), foot: footFor(plan.years), scale: 'money' },
    said: plan.years > 1 ? `What growth adds in each of ${plan.years} years: ${firstWords} in year 1, rising every year to ${lastWords} in year ${plan.years}.` : `Growth adds ${lastWords} in year 1.`,
    keys: [],
    beside: [],
    line: ['The same rate adds more each year, because last year’s growth grows too.'],
    foot: arithmeticFoot(plan),
  };
}

/** Card 2: the same money on day one against month by month. With nothing added each month there is nothing to compare. */
export function addingCard(plan: PicturePlan): PictureCard {
  const read = allAtOnce(plan);
  const line = ['Early money has longer to grow.', 'Most people add it as they earn it.'];
  if (!read) {
    return {
      title: PICTURE_TITLES[1],
      label: plan.example ? 'The example adds' : 'Your goal adds',
      figure: 'Nothing each month',
      note: 'So there are no two ways of adding to compare',
      picture: null,
      said: '',
      keys: [],
      beside: [],
      line,
      foot: arithmeticFoot(plan),
    };
  }
  const ahead = money(read.ahead, plan.currency);
  const each = `${formatWholeCurrency(plan.monthlyAmount, plan.currency)} a month`;
  const end = (points: number[]) => money(points[points.length - 1]!, plan.currency);
  return {
    title: PICTURE_TITLES[1],
    label: 'All at once ends higher by',
    figure: ahead,
    note: `The same ${formatWholeCurrency(read.added, plan.currency)}, put in on day one`,
    picture: { kind: 'lines', lines: [{ name: 'All at once', points: read.atOnce }, { name: each, points: read.monthly }], ends: ['Start', `Year ${plan.years}`] },
    said: [`Two lines over ${plan.years} ${plan.years === 1 ? 'year' : 'years'}.`, `All at once ends at ${end(read.atOnce)}.`, `${each} ends at ${end(read.monthly)}, lower by ${ahead}.`].join(' '),
    keys: [],
    beside: [],
    line,
    foot: arithmeticFoot(plan),
  };
}

/** Card 3: what a yearly fee has taken by each year's end. */
export function feesCard(plan: PicturePlan): PictureCard {
  const taken = feeTaken(plan, FEE_DRAWN_PCT);
  const names = yearNames(plan.years);
  const last = money(taken[plan.years - 1]!, plan.currency);
  const first = money(taken[0]!, plan.currency);
  return {
    title: PICTURE_TITLES[2],
    label: `A ${FEE_DRAWN_PCT}% yearly fee takes`,
    figure: last,
    note: plan.years > 1 ? `By year ${plan.years}, and ${first} by year 1` : 'By year 1',
    picture: { kind: 'columns', columns: taken.map((value, year) => ({ name: names[year]!, value, tone: 'negative' as const })), foot: footFor(plan.years), scale: 'money' },
    said: plan.years > 1 ? `What a ${FEE_DRAWN_PCT}% yearly fee has taken by the end of each of ${plan.years} years: ${first} by year 1, rising every year to ${last} by year ${plan.years}.` : `A ${FEE_DRAWN_PCT}% yearly fee has taken ${last} by year 1.`,
    keys: [],
    beside: FEES_BESIDE_PCT.map((fee) => ({ label: `At ${fee}% a year`, value: money(feeTaken(plan, fee)[plan.years - 1]!, plan.currency) })),
    line: ['The cost grows each year, because money gone in fees stops growing.'],
    foot: arithmeticFoot(plan, ['Tax is not counted, and depends on you']),
  };
}

/**
 * Where the prices behind the reader's parts came from and which day they are from, as the foot of a card writes it:
 * "Prices: Yahoo Finance, at the Thu 24 Dec close". A part is a price times a share count, so it is as old as its
 * price, and is never called today's. Prices from different days name them, as the goal page does. With no day read, it says so. Holdings in two currencies were put together at an
 * exchange rate, so its day and who published it follow on a line of their own. Nothing is said for no holdings.
 */
export function holdingsPriceLines(holdings: readonly PortfolioHolding[], fx: FxRates | null, now: Date = new Date()): string[] {
  if (holdings.length === 0) return [];
  const when = worthWhen(holdings.map(priceStampOf), now);
  const mixedDays = when === MIXED_DAYS ? heldPriceWords(holdings, now) : null;
  const prices = mixedDays ?? `Prices: ${priceSources(holdings)}, ${when ? `${when.charAt(0).toLowerCase()}${when.slice(1)}` : 'day not known'}`;
  const mixed = new Set(holdings.map((holding) => currencyOf(holding))).size > 1;
  return mixed && fx ? [prices, `Exchange rate: ${[fx.asOf, fx.source].filter(Boolean).join(', ')}`] : [prices];
}

/** Card 4: one share halving, with the reader's biggest holding beside equal spreads. Without a holding, the spreads alone. */
export function spreadCard(biggest: NameShare | null, leftOut: readonly string[] = [], /** The reader holds shares and none could be counted or read: the picture is the general one, and says so. */ uncounted = false, /** `holdingsPriceLines` for the holdings counted. */ priced: readonly string[] = []): PictureCard {
  const column = (name: string, loss: number): Column => ({ name, value: 100 - loss, over: { value: loss, tone: 'negative' }, text: `-${part(loss)}` });
  const spreads = SPREADS.map((count) => ({ name: `In ${count}`, loss: equalSpreadLoss(count) }));
  const own = biggest ? halvedLoss(biggest.pct) : null;
  const [one, ...rest] = spreads;
  const drawn = [one!, ...(own === null ? [] : [{ name: 'Yours', loss: own }]), ...rest];
  const name = biggest ? displaySymbol(biggest.symbol) : null;
  return {
    title: PICTURE_TITLES[3],
    label: name ? `If ${name} halved` : 'If your only share halved',
    figure: `-${part(own ?? one!.loss)}`,
    note: biggest ? `Off everything you hold, at ${part(biggest.pct)} in one share` : 'With all your money in one share',
    picture: { kind: 'columns', columns: drawn.map(({ name: says, loss }) => column(says, loss)), foot: 'each', scale: 'parts', marks: [100, 50, 0] },
    said: ['What is lost when one share halves.', ...drawn.map(({ name: says, loss }) => `${says === 'Yours' ? 'Yours' : says === 'In 1' ? 'All in one share' : `${says} equal shares`}: ${part(loss)}.`)].join(' '),
    keys: [{ tone: 'plain', says: 'Still there' }, { tone: 'negative', says: 'Gone when one halves' }],
    beside: [],
    line: ['One bad result hurts less when no single share is most of your money.'],
    foot: [...(biggest ? [...priced, ...leftOutWords(leftOut)] : uncounted ? ['Your holdings could not be counted'] : []), 'Arithmetic: one share halves and the others do not move', `${SPREADS[1]} and ${SPREADS[2]} shares in equal amounts`],
  };
}

/** Where the market's years came from, and the last month the history holds ("Oct 2026"), one sentence to a line. */
export const marketSource = (credit: string, lastMonth: string): string[] => [`Source: ${credit}, to ${lastMonth}`, 'US shares with dividends, in US dollars'];

const signed = (pct: number) => `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;

/** Card 5: how many of the market's years fell, and its latest years one by one. */
export function fallsCard(market: MarketPictures, plan: PicturePlan | null, source: string[]): PictureCard {
  const worst = market.worstLatest;
  // A goal that could not be read is not the example: the line about the reader's own money is left out.
  const amount = plan?.startAmount ?? 0;
  return {
    title: PICTURE_TITLES[4],
    label: 'US shares fell in',
    figure: `${market.fell} of ${market.count} years`,
    note: `${market.firstYear} to ${market.lastYear}`,
    picture: {
      kind: 'columns',
      columns: market.latest.map(({ year, pct }) => ({ name: String(year), value: pct, tone: pct < 0 ? ('negative' as const) : ('positive' as const), ...(worst && year === worst.year ? { tip: `${year}, ${signed(pct)}` } : {}) })),
      foot: 'ends',
      scale: 'percent',
    },
    said: `The last ${market.latest.length} years, ${market.latest[0]!.year} to ${market.lastYear}: ${market.latest.filter(({ pct }) => pct < 0).length} fell.${worst ? ` The deepest was ${worst.year}, ${signed(worst.pct)}.` : ''}`,
    keys: [],
    beside: [],
    line: worst && plan && amount > 0 ? [`A year like ${worst.year} would take ${money((amount * -worst.pct) / 100, plan.currency)} off ${formatWholeCurrency(amount, plan.currency)}.`] : [],
    foot: [...source, 'Falls inside a year can run deeper'],
  };
}

/** Card 6: the average over all the years, and how few years landed near it. */
export function longRunCard(market: MarketPictures, plan: PicturePlan | null, source: string[]): PictureCard {
  const average = `${market.averagePct.toFixed(1)}%`;
  const holdsAverage = (from: number) => market.averagePct >= from && market.averagePct < from + SPREAD_STEP;
  const lowest = market.spread[0]!.from;
  const highest = market.spread[market.spread.length - 1]!.from + SPREAD_STEP;
  const noughtAt = market.spread.findIndex(({ from }) => from === 0);
  const edge = (pct: number) => `${pct > 0 ? '+' : ''}${pct}%`;
  const foot: FootWord[] = [{ says: edge(lowest), edge: 0 }, ...(noughtAt > 0 ? [{ says: '0%', edge: noughtAt }] : []), { says: edge(highest), edge: market.spread.length }];
  return {
    title: PICTURE_TITLES[5],
    label: 'US shares averaged',
    figure: `${average} a year`,
    note: `${market.firstYear} to ${market.lastYear}${plan ? ` · ${plan.example ? 'The example uses' : 'Your goal needs'} ${formatRate(plan.yearlyPct)}` : ''}`,
    picture: {
      kind: 'columns',
      columns: market.spread.map(({ from, count }) => ({ name: `${edge(from)} to ${edge(from + SPREAD_STEP)}`, value: count, tone: from < 0 ? ('negative' as const) : ('positive' as const), ...(holdsAverage(from) ? { tip: `Average ${average}` } : {}) })),
      foot,
      scale: 'count',
      unit: 'Years',
    },
    said: [`How the ${market.count} years spread, in steps of ${SPREAD_STEP} points from ${edge(lowest)} to ${edge(highest)}: ${market.fell} years fell and ${market.rose} rose.`, `The average was ${average} a year.`].join(' '),
    keys: [{ tone: 'negative', says: 'years fell', figure: String(market.fell) }, { tone: 'positive', says: 'years rose', figure: String(market.rose) }],
    beside: [],
    line: [`Only ${market.nearAverage} of the ${market.count} years landed within ${NEAR_AVERAGE_POINTS} points of it.`],
    foot: [...source, 'The past does not predict the next year'],
  };
}

/** The names the first limit's picture draws. */
export const NAMES_DRAWN = 4;

/**
 * "Not counted: ABC and XYZ", then "Each part is of the rest". Empty when every holding was counted. No reason is
 * given: a holding is left out for want of a price, of a rate for its currency, or of a clear share count.
 */
export function leftOutWords(leftOut: readonly string[]): string[] {
  if (leftOut.length === 0) return [];
  const names = leftOut.map(displaySymbol);
  const list = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]!}`;
  return [`Not counted: ${list}`, 'Each part is of the rest'];
}

/**
 * The first limit: the most of the reader's money in one share, against what they hold today. `own` is false when the
 * limit is Lyra's usual one, because they set none. `leftOut` are the holdings the total could not count: with every
 * holding left out the card says they could not be counted, never that the reader holds none.
 */
export function oneShareCard(limit: { pct: number; own: boolean }, shares: NameShare[], leftOut: readonly string[] = [], /** `holdingsPriceLines` for the holdings counted: the parts are as old as their prices. */ priced: readonly string[] = []): PictureCard {
  const biggest = shares[0] ?? null;
  const drawn = shares.slice(0, NAMES_DRAWN);
  const past = shares.filter(({ pct }) => pct > limit.pct).length;
  const name = limit.own ? 'Your limit' : 'Lyra’s usual limit';
  return {
    title: 'Most in one share',
    label: limit.own ? 'Your limit' : 'You set none, so Lyra uses',
    figure: part(limit.pct),
    note: biggest ? `${displaySymbol(biggest.symbol)} is ${part(biggest.pct)}` : leftOut.length > 0 ? 'Your holdings could not be counted' : 'You hold no shares yet',
    picture: drawn.length === 0 ? null : {
      kind: 'columns',
      columns: drawn.map(({ symbol, pct }) => ({ name: displaySymbol(symbol), value: pct, ...(pct > limit.pct ? { text: part(pct) } : {}) })),
      foot: 'each',
      scale: 'percent',
      level: { value: limit.pct, name },
    },
    said: drawn.length === 0 ? '' : [`Your ${drawn.length === 1 ? 'holding' : `${drawn.length} largest holdings`} against a limit of ${part(limit.pct)}: ${drawn.map(({ symbol, pct }) => `${displaySymbol(symbol)} ${part(pct)}`).join(', ')}.`, past === 0 ? 'None is past it.' : `${past} ${past === 1 ? 'is' : 'are'} past it.`].join(' '),
    keys: drawn.length === 0 ? [] : [{ tone: 'past', says: 'Past the limit' }, { tone: 'plain', says: 'Inside it' }],
    beside: [],
    line: ['The most of your money you want riding on one company.'],
    foot: [...(biggest ? [...priced, ...leftOutWords(leftOut)] : []), 'Lyra flags it', 'It never sells for you'],
  };
}

/**
 * The second limit: how far everything the reader holds can drop before they stop and look. Null limit: they have set
 * none, and none is guessed. The limit counts from the highest the holdings have been (below-peak.ts), not from today,
 * and money added or taken out since moves that point, so no amount is written here.
 */
export function fallLimitCard(limitPct: number | null): PictureCard {
  const title = 'Deepest fall you would sit through';
  const line = ['How far your whole portfolio can drop before you stop and look.'];
  const foot = ['Lyra tells you', 'It never sells for you'];
  if (limitPct === null) {
    return { title, label: 'Your limit', figure: 'Not set', note: 'You have not said how far', picture: null, said: '', keys: [], beside: [], line, foot };
  }
  return {
    title,
    label: 'Your limit',
    figure: `${limitPct}%`,
    note: 'Below the highest your holdings have been',
    picture: { kind: 'fall', depths: madeUpFall(limitPct), limitPct, ends: ['Month 1', 'Month 12'] },
    said: `A made-up year: from its peak, the line falls month by month to ${limitPct}% below the peak, where your limit is.`,
    keys: [],
    beside: [],
    line,
    foot: ['A made-up year', ...foot],
  };
}

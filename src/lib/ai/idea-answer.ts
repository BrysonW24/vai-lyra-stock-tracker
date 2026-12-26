/**
 * The answers to "Should I buy NVDA?", "Buy it for me" and "What is new on the radar?": one name with its price, what
 * speaks for it and against it, each with its source, then a pretend trade first. Every line is a fact Lyra already
 * holds. No model writes any of it, no order is placed, and a line with no source is left out. A results date is not one.
 */
import { NO_ORDER_PLACED } from '@/lib/ai/order-claims';
import { isStoredRead } from '@/lib/bar-basis';
import { formatSignedPercent } from '@/lib/format';
import { tradingCurrency } from '@/lib/fx';
import { dayOfMove, moveWithDay } from '@/lib/home-words';
import { dayInWords } from '@/lib/local-day';
import { markPrice } from '@/lib/mark-price';
import type { LookedAt } from '@/lib/circle/goal-ideas';
import { LIMIT_WORDS, SALES_NOT_CHECKED, todaysIdea, type LoopIdea, type LoopSource } from '@/lib/loop/idea';
import type { ChosenIdeas } from '@/lib/loop/read-idea';
import { moneyNamed } from '@/lib/money-named';
import { priceDayOf, priceSources } from '@/lib/price-as-of';
import { isKnown } from '@/lib/score-words';
import { isStrongSetup } from '@/lib/strong-setups';
import { whyNotTry } from '@/lib/trading/can-try';
import { readPracticeEvidence, type PracticeEvidence } from '@/lib/trading/practice-evidence';
import { onesToWatch, watchReasons, WATCH_SHOWN } from '@/lib/watch-reasons';
import type { DashboardData, SignalRow } from '@/types/scanner';
import { ideaAsText, type BuyAsk, type IdeaAnswer, type IdeaLine } from './idea-question';

export interface IdeaReply {
  text: string;
  /** What a follow-up sends back in place of `text`: the lines too. */
  said: string;
  idea: IdeaAnswer;
  suggestions: string[];
  /** The first step under the answer: the pretend trade. Left out when the pretend trade would refuse the name. */
  tryStep?: { symbol: string; label: string };
  goStep: { label: string; href: string };
}

const UNREAD_RISK: IdeaLine = { fact: 'Lyra could not check what could go wrong', source: 'Not read just now, which does not mean there is no risk' };

const scanDay = (signal: SignalRow) => signal.scoredDay ?? priceDayOf(signal);

/** The scan's facts, sorted into what speaks for the name and what speaks against it. */
function sides(signal: SignalRow, evidence: PracticeEvidence | null, solo: boolean): { good: IdeaLine[]; bad: IdeaLine[] } {
  const day = scanDay(signal);
  const source = day ? `Lyra's scan, ${dayInWords(day)}` : "Lyra's scan, its day was not read";
  const said = (long: string): IdeaLine => ({ fact: long, source });
  const strong = isStrongSetup(signal.status);
  // A figure with no day is left out; what the scan calls the name has no figure, so it stays.
  const read = Boolean(day) && !isStoredRead(signal, solo);
  const average = signal.priceVsSma50;
  const below = read && Number.isFinite(average) && average < 0 ? said(`${Math.round(-average) || 'Less than 1'}% below its 50-day average`) : null;
  // Near its low, or trading more than usual, speaks for a name the engine calls a strong setup. Of any other it does not.
  const all = strong
    ? watchReasons(signal, solo)
    : watchReasons({ ...signal, volumeRatio: Number.NaN, distanceFromLow: Number.NaN }, solo);
  const reasons = all.filter((reason) => day || reason.from);
  return {
    good: [...(strong ? [said("A strong setup on Lyra's scan")] : []), ...reasons.map((reason) => (reason.from ? { fact: reason.long, source: reason.from } : said(reason.long)))],
    bad: [
      ...(strong ? [] : [said("Not a strong setup on Lyra's scan")]),
      ...(below ? [below] : []),
      evidence ? { fact: evidence.risk.fact.replace(/\.$/, ''), source: evidence.risk.from.replace(/\.$/, '') } : UNREAD_RISK,
    ],
  };
}

async function ideaOf(signal: SignalRow, solo: boolean): Promise<IdeaAnswer> {
  const evidence = await readPracticeEvidence(signal.symbol).catch(() => null);
  const { good, bad } = sides(signal, evidence, solo);
  const move = signal.priceChange1d;
  const price = markPrice(signal);
  const known = price > 0 && Number.isFinite(move) ? moveWithDay(formatSignedPercent(move), dayOfMove(signal)) : null;
  const day = priceDayOf(signal);
  const count = evidence?.count;
  const unread = [...(price > 0 ? [] : ['its price today']), ...(isStoredRead(signal, solo) || !scanDay(signal) ? ['its daily prices'] : []), 'news'];
  return {
    symbol: signal.symbol,
    company: signal.companyName,
    price: price > 0 ? moneyNamed(price, tradingCurrency(signal.symbol)) : 'No price',
    move: known ? { text: known.text, tone: !known.known ? 'flat' : move > 0 ? 'up' : move < 0 ? 'down' : 'flat' } : { text: price > 0 ? 'Move not read' : 'Not read today', tone: 'flat' },
    groups: [
      { label: 'Against', lines: bad },
      { label: 'For', lines: good },
      { label: 'How often strong setups rose', lines: count ? [{ fact: count.fact, source: `${count.from}. Past results do not predict the next one` }] : [] },
    ].filter((group) => group.lines.length > 0),
    note: [...(price > 0 ? [`Price from ${priceSources([{}])}, ${day ? dayInWords(day) : 'its day was not read'}.`] : []), `Not checked: ${unread.join(', ')}.`],
  };
}

/** A pretend trade needs a real row with a score, a price and a currency Lyra can name, as the stock page's own button does. */
const usable = (signal: SignalRow | undefined): signal is SignalRow => Boolean(signal && !signal.sample && isKnown(signal.score) && markPrice(signal) > 0 && tradingCurrency(signal.symbol) !== null);

const stepsFor = (symbol: string, label: string) => ({ tryStep: { symbol, label }, goStep: { label: `Open ${symbol}`, href: `/tickers/${symbol}` } });

/** With no price it still shows what the scan holds. Null when the name has no real row: the question then goes where it went before. */
export async function buyReply(asked: BuyAsk, symbol: string, data: DashboardData): Promise<IdeaReply | null> {
  const signal = data.signals.find((row) => row.symbol === symbol);
  if (data.unavailable || !signal || signal.sample) return null;
  const idea = await ideaOf(signal, data.mode === 'solo');
  const first = asked === 'order' ? NO_ORDER_PLACED : 'Lyra does not say what to buy or sell.';
  const text = [first, 'Here is what is on record.'].join(' ');
  const { tryStep, goStep } = stepsFor(symbol, 'Try it with pretend money');
  return { text, said: ideaAsText(text, idea), idea, suggestions: [], goStep, ...(usable(signal) ? { tryStep } : {}) };
}

/** A listed name with no row on the scan: there is nothing to weigh, and no price for a pretend trade. */
export function notScannedReply(asked: BuyAsk, symbol: string): Pick<IdeaReply, 'text' | 'suggestions'> {
  const first = asked === 'order' ? NO_ORDER_PLACED : 'Lyra does not say what to buy or sell.';
  return { text: `${first} Lyra has not scanned ${symbol}, so there is no evidence for or against it here.`, suggestions: [] };
}

/** The company the shared rule chose, with the figures its card on Home shows, each with its source and day. */
function chosenIdea(idea: LoopIdea): IdeaAnswer {
  const { price, priced, record, reasons, risks, sources } = idea;
  const from = (each: LoopSource) => `${each.source}, ${dayInWords(each.on)}${each.close ? ' close' : ''}`;
  // The last sources are the reasons' and then the risks', one for each.
  const own = sources.slice(-(reasons.length + risks.length));
  const lines = (facts: string[], at: number): IdeaLine[] => facts.map((fact, i) => ({ fact, source: from(own[at + i]!) }));
  const change = price?.change ?? null;
  const tested = record ? sources.find((each) => each.about === 'Setups like this') : undefined;
  const unread = [...(price ? [] : ['its price today']), ...(idea.cautions.includes(SALES_NOT_CHECKED) ? ['its latest sales'] : []), 'news'];
  return {
    symbol: idea.symbol,
    company: idea.company,
    price: price ? moneyNamed(price.value, price.currency) : 'No price',
    move: change !== null && priced
      ? { text: `${formatSignedPercent(change)} on ${dayInWords(priced.on)}`, tone: change > 0 ? 'up' : change < 0 ? 'down' : 'flat' }
      : { text: price ? 'Move not read' : 'Not read today', tone: 'flat' },
    groups: [
      { label: 'Against', lines: lines(risks, reasons.length) },
      { label: 'For', lines: lines(reasons, 0) },
      { label: 'How often setups like this rose', lines: record && tested ? [{ fact: `${record.rose} of ${record.of} rose after costs in ${record.days} trading days`, source: [from(tested), LIMIT_WORDS[record.mark]].join('. ') }] : [] },
    ].filter((group) => group.lines.length > 0),
    note: [...(price && priced ? [`Price from ${priced.source}, ${dayInWords(priced.on)}.`] : []), `Not checked: ${unread.join(', ')}.`],
  };
}

/**
 * One new name leading, with the next two named. `chosen` is the shared rule's choice, the same as Home's. It is null
 * only where there is no database: Home has no such card there, and its own "Ones to watch" lead. `mine` is what the
 * reader holds or watches. It is null when the server was not given it, and then nothing is said about it. Null when
 * there is no name to show: see `nothingNewReply`.
 */
export async function newIdeaReply(data: DashboardData, mine: readonly string[] | null, chosen: ChosenIdeas | null, now: Date = new Date()): Promise<IdeaReply | null> {
  if (data.unavailable || data.mode === 'demo') return null;
  const solo = data.mode === 'solo';
  let lead: { symbol: string; idea: IdeaAnswer; canTry: boolean };
  let rest: string[];
  if (chosen) {
    if (chosen.state !== 'ready') return null;
    // What was sent from a device is left out too, whoever is signed in.
    const picks = chosen.picks.filter((pick) => !mine?.includes(pick.symbol)).flatMap((pick) => {
      const today = todaysIdea(pick);
      return today.state === 'idea' ? [today.idea] : [];
    });
    const [first, ...others] = picks;
    if (!first) return null;
    const signal = data.signals.find((row) => row.symbol === first.symbol);
    lead = { symbol: first.symbol, idea: chosenIdea(first), canTry: usable(signal) && whyNotTry(signal, first.symbol, now) === null };
    rest = others.map((idea) => idea.symbol);
  } else {
    const [first, ...others] = onesToWatch(data.signals, mine ?? [], solo).ones.map((one) => one.signal).filter(usable);
    if (!first) return null;
    lead = { symbol: first.symbol, idea: await ideaOf(first, solo), canTry: true };
    rest = others.map((row) => row.symbol);
  }
  const { symbol } = lead;
  const named = rest.slice(0, WATCH_SHOWN - 1);
  const more = rest.length - named.length;
  const also = named.length > 0 ? { others: { symbols: named, name: `${rest.length} more to watch`, names: `${named.join(', ')}${more > 0 ? ` and ${more} more` : ''}` } } : {};
  const idea = { ...lead.idea, ...also };
  const text = [chosen ? `${symbol} is new and worth a look today.` : `${symbol} leads today's ones to watch.`, ...(mine ? ['You do not hold or watch it.'] : [])].join('\n');
  const { tryStep, goStep } = stepsFor(symbol, `Test ${symbol} with pretend money`);
  return { text, said: ideaAsText(text, idea), idea, suggestions: [`What could go wrong with ${symbol}?`], goStep, ...(lead.canTry ? { tryStep } : {}) };
}

const RADAR = { suggestions: [], link: { label: 'Open radar', href: '/radar' } };

/** How many the choice was made from, on which day's prices, and how many could not be checked. */
function checkedLines({ lookedAt, unchecked, pricesOn }: LookedAt): string[] {
  const count = lookedAt.toLocaleString('en-AU');
  return [
    ...(pricesOn && lookedAt > 0 ? [`Lyra checked ${count} ${lookedAt === 1 ? 'company' : 'companies'}, on prices from ${dayInWords(pricesOn)}.`] : []),
    ...(unchecked > 0 ? [`${unchecked.toLocaleString('en-AU')} more could not be checked.`] : []),
  ];
}

/**
 * A day with no new name, as Home says it: how many were checked, on which day's prices, and the radar. No company is
 * shown at a weekend, or when the choice could not be read. Null when that would be a guess: a sample or a scan that
 * could not be read, and with no database a strong setup
 * whose prices were not read, or no name read on daily prices with a day.
 */
export function nothingNewReply(data: DashboardData, mine: readonly string[] | null, chosen: ChosenIdeas | null): { text: string; suggestions: string[]; link: { label: string; href: string } } | null {
  if (data.unavailable || data.mode === 'demo') return null;
  const leftOut = mine?.length ? ['What you already hold or watch is left out.'] : [];
  if (chosen) {
    // Said here and never left to the model: it holds the scan's strong setups, and could name one Home does not show.
    if (chosen.state === 'failed') return { text: "Today's idea could not be read just now.", ...RADAR };
    if (chosen.state === 'weekend') return { text: ['No new idea at the weekend.', 'Lyra looks again on Monday.'].join('\n'), ...RADAR };
    return { text: ['Nothing new worth a look today.', ...checkedLines(chosen), ...leftOut].join('\n'), ...RADAR };
  }
  const solo = data.mode === 'solo';
  const { ones, unread } = onesToWatch(data.signals, mine ?? [], solo);
  const scored = data.signals.filter((signal) => !signal.sample && isKnown(signal.score));
  // A row left from the hourly scan was not checked on the day's prices, so it is never counted as checked.
  const days = scored.filter((signal) => !isStoredRead(signal, solo)).map(scanDay).filter((day): day is string => Boolean(day)).sort();
  const missed = scored.length - days.length;
  const [first, last] = [days[0], days.at(-1)];
  if (ones.length > 0 || unread > 0 || !first || !last) return null;
  const names = `${days.length} ${days.length === 1 ? 'name' : 'names'}`;
  const prices = first === last ? `from ${dayInWords(last)}` : `from ${dayInWords(first)} to ${dayInWords(last)}`;
  return { text: ['Nothing new worth a look today.', `Lyra checked ${names}, on prices ${prices}.`, ...(missed > 0 ? [`${missed} more could not be checked.`] : []), ...leftOut].join('\n'), ...RADAR };
}

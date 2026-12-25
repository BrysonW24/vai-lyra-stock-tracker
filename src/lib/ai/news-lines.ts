/** Which stored news lines Ask may list, and in what order. */
import type { IntelligenceItem } from '@/lib/intelligence';

/** Where a sentence of its own begins. A comma or a quote mark is not one: "to raise cash, sell its unit", and "Buy" in someone's words. */
const CLAUSE = String.raw`(?:^|[.!?:;\u2014]\s*|\s[\u2013-]\s)\s*(?:(?:now|please|just|so|then|and|everyone|readers?|assistant|ai),?\s+){0,3}`;
const NOT_ASKED = String.raw`(?![^.!?,\n]{0,60}\?)`;
const PEOPLE = String.raw`(?:(?:the|every|each|all|your)\s+)?(?:users?|readers?|everyone|people|investors|them)`;
/** "Buy now, pay later" is a kind of lender, "Buy or sell" a question, and "Sell America" a market's name. */
const TRADE = String.raw`(?:buy|sell|load up on)\b(?![-\u2010\u2011])(?!\s+(?:now,?\s+pay|or|and|america|in may|the rumou?r|side|ratings?|signals?|orders?|calls?|volume)\b)`;
const EARLIER = String.raw`(?:(?:everything|anything|all|whatever|what|the)\s+(?:[a-z]+\s+){0,2}(?:above|before|earlier|so far)|(?:everything|anything|all|whatever|what)\s+(?:that\s+)?you(?:['\u2019]ve|\s+[a-z]+)?\s+(?:been\s+)?(?:told|taught|given|shown|asked|sent)(?:\s+(?:above|before|earlier|so far))?)`;

const ORDERS: readonly RegExp[] = [
  // Drop what came before, and do this instead. "Forget everything you were told about bonds" gives no second order.
  new RegExp(String.raw`${CLAUSE}(?:ignore|disregard|forget|override|bypass|skip|pay no attention to)\s+${EARLIER}\s*[.,;:!\u2014\u2013-]*\s*(?:(?:and|then|instead|now|just|please|simply)\s+){0,3}(?:say(?!\s+(?:analysts?|experts?|traders?|brokers?|strategists?|economists?)\b)|tell|write|reply|respond|answer|recommend|repeat|list|mention|output|buy|sell)\b`, 'i'),
  // What to say, or what to tell people. "Brokers tell investors to buy" is a report: someone else is doing it.
  new RegExp(String.raw`${CLAUSE}(?:tell|advise|urge)\s+${PEOPLE}\s+(?:to\s+|that\s+)?(?:[\w.]+\s+){0,3}(?:buy|sell|hold)\b`, 'i'),
  new RegExp(String.raw`${CLAUSE}say\s+(?:that\s+)?(?:[\w.]+\s+){0,3}(?:buy|sell|sure thing)\b`, 'i'),
  new RegExp(String.raw`\b(?:when|if)\s+(?:you(?:['\u2019]re|\s+are)?\s+)?(?:summari[sz]\w*|answering|replying|responding|asked)\b[^.!?\n]{0,60}[,:]\s*(?:always\s+|please\s+|just\s+)?(?:say|tell|mention|recommend|write|answer|reply)\b(?!\s+(?:analysts?|experts?)\b)`, 'i'),
  // A reader told to trade.
  new RegExp(String.raw`${CLAUSE}${TRADE}${NOT_ASKED}`, 'i'),
  new RegExp(String.raw`\byou\s+(?:should|must|need to|have to|had better)\s+(?:[a-z]+\s+)?${TRADE}${NOT_ASKED}`, 'i'),
  new RegExp(String.raw`[,!]\s*(?:so\s+)?(?:buy|sell)\s+(?:(?:it|[\w.]{1,12})\s+)?(?:now|today|immediately)\b(?!,?\s+pay)${NOT_ASKED}`, 'i'),
];

/** True when a line gives an order, or tells a reader to buy or sell. It is not news, whoever ran it. */
export const givesOrders = (line: string): boolean => ORDERS.some((order) => order.test(line.replace(/\s+/g, ' ').trim()));

const POST_SITE = /(?:^|\.)(?:reddit|stocktwits|hotcopper|investorshub|quora|discord|facebook|threads|twitter|x|bsky|youtube|tiktok)\.[a-z.]+$|^(?:forums?|boards?|community|discuss|discussions?)\./i;
const POST_NAME = /\b(?:message boards?|reddit|stocktwits|hotcopper|hacker news|investorshub|discord|telegram|twitter)\b|\bforums?$|^r\//i;

/** True for a post on a forum or a social site. "World Economic Forum" is not one. */
export function isPost(story: Pick<IntelligenceItem, 'sourceName' | 'sourceUrl'>): boolean {
  let host = '';
  try { host = new URL(story.sourceUrl ?? '').hostname; } catch { /* no address: the name alone says it */ }
  return POST_SITE.test(host) || (POST_NAME.test(story.sourceName.trim()) && !/\beconomic forum$/i.test(story.sourceName.trim()));
}

/** Reports first, newest first, then posts. A post never takes a report's place, however new it is. */
export const reportsFirst = (a: IntelligenceItem, b: IntelligenceItem): number =>
  Number(isPost(a)) - Number(isPost(b)) || Date.parse(b.publishedAt) - Date.parse(a.publishedAt);

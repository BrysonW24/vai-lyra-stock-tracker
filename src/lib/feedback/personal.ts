/**
 * What is taken out of feedback before it is public.
 *
 * The repository is public, so a post never carries a link, an email address, a money amount or a ticker
 * the reader holds or watches. Each one is replaced by a mark that says what was there, so the reader sees
 * the post exactly as it will go up, with the gaps named, and can still cancel.
 *
 * Links, addresses and amounts have a shape, so they are caught on every post: by the box as it draws the
 * post, and again by the server. Tickers need the reader's own list, which the box has, so the box takes
 * them out and sends the result. A company written in words ("Nvidia"), a price with no currency
 * ("at 150"), a web address with a rarer ending and nothing in front, and a ticker that reads as an everyday
 * word ("cost") have no shape to catch: the reader reads the post first for those.
 *
 * Pure and dependency-free: it runs in the browser and in the route. A second pass changes nothing.
 */

export type Removed = 'link' | 'email' | 'amount' | 'ticker';

/** What stands in the post where something was taken out. */
export const MARK: Record<Removed, string> = {
  link: '[link removed]',
  email: '[email removed]',
  amount: '[amount removed]',
  ticker: '[ticker removed]',
};

/** How many of each were taken out. */
export type TakenOut = Record<Removed, number>;

/** A comma or a point counts only between digits, so the one that ends a clause or a sentence stays. */
const NUMBER = String.raw`\d+(?:,\d+)*(?:\.\d+)?`;
const SCALE = String.raw`(?:k|m|mn|bn|b|thousand|million|billion|grand)`;
const CODES = 'AUD|USD|NZD|CAD|GBP|EUR|JPY|HKD|SGD|CHF|CNY|INR';

/** A mark already in the words is left as it is, so nothing is ever read inside one. */
const KEPT = String.raw`\[(?:link|email|amount|ticker) removed\]`;
/** It starts only where a word does: starting again at every letter made a long line without spaces slow to type. */
const EMAIL = String.raw`(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+`;
/**
 * A web address typed with nothing in front ("mysite.com.au/me"). The ending decides: one that is only ever
 * an address, or one that is also a word or a name ("C3.ai", "tell.me") when a page follows it. An exchange
 * ("AIR.NZ"), a file ("page.tsx") and "e.g. this" are not addresses.
 */
const BARE_LINK = [
  String.raw`(?<![\w.-])(?:[a-z0-9][a-z0-9-]{0,62}\.){1,5}(?:`,
  String.raw`(?:(?:com|net|org|edu|gov|co|ac)\.[a-z]{2}|(?:id|asn)\.au|com|net|org|edu|gov|io|dev|xyz|ly|gg)(?!\w)`,
  String.raw`|(?:me|be|co|ai|app|info|tv|site|page|link|blog|shop|online)(?=\/\w)`,
  String.raw`)(?::\d+)?(?:[/?#][^\s<>"]*)?`,
].join('');
/** Anything with a scheme ("https://", "tg://"), or "www.", or a bare address. */
const LINK = String.raw`(?:[a-z][a-z0-9+.-]{0,15}:\/\/|(?<![\w.])www\.)[^\s<>"]+|${BARE_LINK}`;
/**
 * Money, and how much of something is held: "$5,000", "A$27.50", "US$1.2m", "AUD 500", "500 AUD",
 * "40 dollars", "5k", "200 shares". A bare number is left alone: a score, a date, a time or "1M" on a
 * chart is not an amount.
 */
const AMOUNT = [
  String.raw`(?:(?<![A-Za-z])(?:US|AU|NZ|CA|HK|A|C|S))?[$€£¥]\s?${NUMBER}(?:\s?${SCALE}\b)?`,
  String.raw`(?<![A-Za-z])(?:${CODES})\s?${NUMBER}(?:\s?${SCALE}\b)?`,
  String.raw`(?<![\w.,])${NUMBER}(?:\s?${SCALE})?\s?(?:${CODES}|dollars?|bucks|cents?|shares?|units?)\b`,
  String.raw`(?<![\w.,])${NUMBER}\s?(?:k|grand)\b`,
].join('|');

const escaped = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The reader's tickers as they may be typed: the symbol itself, and its first part where it has an
 * exchange or a class after it ("CBA" for CBA.AX, "BTC" for BTC-USD). Lyra keeps BRK-B and most people
 * write BRK.B, so a dot, a hyphen and a slash count as the same, and a class or a pair may be typed with
 * none ("BRKB", "BTCUSD"). Longest first, so the whole symbol is taken before its first part.
 */
function formsOf(tickers: readonly string[]): string | null {
  const forms = new Set<string>();
  for (const raw of tickers) {
    const symbol = String(raw).trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9.-]{0,11}$/.test(symbol)) continue;
    forms.add(symbol);
    const first = symbol.split(/[.-]/)[0];
    if (first.length >= 2) forms.add(first);
  }
  if (forms.size === 0) return null;
  return [...forms]
    .sort((a, b) => b.length - a.length)
    .map((form) => escaped(form).replace(/\\?[.-]/g, form.includes('-') ? '[./-]?' : '[./-]'))
    .join('|');
}

/**
 * Everyday words that are a ticker somewhere (COST, OPEN, ALL, NOW). Typed in lower case they are read as
 * the word: taking "cost" out of "the cost basis" would leave a gap that says which ticker the reader has.
 */
const WORDS = new Set(
  [
    'am an as at be by do go he if in is it me my no of ok on or so to up us we ai tv pm',
    'all and any app are ask bad big bit box bug but buy can car cat cut day did dog due eat end far few fit fix for fun',
    'get got had has her him his hit hot how its job key kid let lot low man map may men met mix net new nor not now odd',
    'off old one our out own pay per put ran raw red run sad saw say see set she sit six sum sun tab tap tax ten the tip',
    'too top try two use was way web who why win won yes yet you',
    'able also away back bank base best bill blue body book both call came card care case cash city coin come cool cost',
    'data date deal does done door down each easy edge else even ever face fact fail fall fast feel file fill find fine',
    'fire five flat flow form four free from full fund gain game gave give glad goes gold gone good grow half hand hard',
    'have head hear help here high hold home hope hour idea into item just keep kind knew know land last late lead left',
    'less life like line link list live load lock long look lose loss lost love made mail main make many mark mean meet',
    'menu mind mine miss mode more most move much must name near need news next nice none note once only onto open over',
    'page paid part pass past path pick plan play plus post pull push rate read real rest rich ride ring rise risk road',
    'rock role room rule safe said sale same save seem seen self sell send sent ship shop show shut side sign site size',
    'slow snap snow soft sold some soon sort spot star stay step stop such sure take talk task team tell term test text',
    'than that them then they this tick time tiny told took tool true turn type unit upon used user very view wait walk',
    'want week well went were what when wide wild will wind wish with word work year your zero zoom',
  ]
    .join(' ')
    .split(' '),
);

/** Written in capitals as a matter of course, so capitals alone do not make one of these a ticker. */
const INITIALS = new Set('AI AM API ASX ATM AUD CEO CFO CPI CSV EPS ETA ETF EU FAQ FYI GDP GST ID IPO IT NZD OK PDF PE PM RBA ROI RSI SEC TV UI UK URL US USD UX YTD'.split(' '));

/**
 * Whether what was typed is the ticker and not an ordinary word. A dollar sign in front always makes it one
 * ("$cost"), and so does a digit, a dot, a hyphen or a slash ("cba.ax"). Otherwise capitals make it one unless it is
 * an everyday set of initials ("AI", "ASX"), and lower case makes it one unless it is an everyday word
 * ("cost", "open"). One letter alone is a word ("A", "I").
 */
function isTicker(typed: string): boolean {
  if (typed.startsWith('$') || /[\d./-]/.test(typed)) return true;
  if (typed.length === 1) return false;
  return typed === typed.toUpperCase() ? !INITIALS.has(typed) : !WORDS.has(typed.toLowerCase());
}

/** Closing punctuation that ends the sentence, not the link: it stays in the words. */
const AFTER_LINK = /(?<![.,;:!?'")\]}])[.,;:!?'")\]}]+$/;

/**
 * The words with what is personal taken out and marked, and how many of each there were. `tickers` is the
 * reader's own list (held or watched); with none, only what has a shape is taken out.
 */
export function withoutPersonal(words: string, tickers: readonly string[] = []): { words: string; takenOut: TakenOut } {
  const takenOut: TakenOut = { link: 0, email: 0, amount: 0, ticker: 0 };
  const forms = formsOf(tickers);
  // The count in "200 NVDA shares" is how much is held, as it is in "200 shares".
  const amount = forms ? String.raw`${AMOUNT}|(?<![\w.,])${NUMBER}(?=\s+\$?(?:${forms})\s+(?:shares?|units?)\b)` : AMOUNT;
  const own = forms ? String.raw`|((?<![\w$.])\$?(?:${forms})(?!\w|\.\d))` : '';
  const all = new RegExp(`(${KEPT})|(${EMAIL})|(${LINK})|(${amount})${own}`, 'gi');
  const mark = (kind: Removed, after = ''): string => {
    takenOut[kind] += 1;
    return `${MARK[kind]}${after}`;
  };
  const cleaned = words.replace(all, (found: string, kept?: string, email?: string, link?: string, money?: string, ticker?: string) => {
    if (kept) return found;
    if (email) return mark('email');
    if (link) return mark('link', AFTER_LINK.exec(link)?.[0] ?? '');
    if (money) return mark('amount');
    if (ticker && isTicker(ticker)) return mark('ticker');
    return found;
  });
  return { words: cleaned, takenOut };
}

const NAMES: Record<Removed, [one: string, many: string]> = {
  link: ['link', 'links'],
  email: ['email address', 'email addresses'],
  amount: ['amount', 'amounts'],
  ticker: ['ticker you hold or watch', 'tickers you hold or watch'],
};

/** What was taken out, as one sentence for the reader: "Lyra took out 1 link and 2 amounts." Null when nothing was. */
export function takenOutLine(takenOut: TakenOut): string | null {
  const parts = (Object.keys(NAMES) as Removed[])
    .filter((kind) => takenOut[kind] > 0)
    .map((kind) => `${takenOut[kind]} ${NAMES[kind][takenOut[kind] === 1 ? 0 : 1]}`);
  if (parts.length === 0) return null;
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
  return `Lyra took out ${list}.`;
}

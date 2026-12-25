import type { SignalRow } from '@/types/scanner';

/** The most names one question is given scan rows for: the open page's and five more. */
const ASKED_NAMES = 6;

/**
 * Tickers and company names that are also everyday words: in lower case, or a line typed all in capitals, they mean the word.
 * "meta" is not here: in a question to Ask it is nearly always the company, and missing it leaves Ask without Meta's own score.
 */
const EVERYDAY = new Set(
  ('ad affirm ai all am an any app are arm as asana at be best big bill block box by cadence can car cash cat check coherent coin cost dash data do dock elastic eu eye fast form free fun gain gap go ' +
    'gold has he hi home hood hubs id if in is it key life live loan love low main mar match me mercury microchip my net new news next nice no now of ok on one open or oracle out path pc peak ' +
    'pins play plug pm post pro pure re real ride rock run safe sea see shift shop site snap snow so spot square step strategy sun target team tech to toast true turn tv two uk unity up us visa vs we well wish wolf work you zoom').split(' '),
);

/** First words too general to stand for the company: "Applied" is not Applied Materials. */
const GENERAL = new Set('advanced american analog applied australian bank check commonwealth digital first general global international national new pacific palo southern super taiwan texas the united western'.split(' '));

/** What people call a company the scan lists under another name: Google is Alphabet there, TSMC is Taiwan Semiconductor. */
const ALSO_CALLED: Readonly<Record<string, readonly string[]>> = { GOOGL: ['google'], GOOG: ['google'], META: ['facebook'], TSM: ['tsmc'] };

const LEGAL_WORDS = /\b(?:inc|corp|corporation|ltd|limited|plc|co|holdings?|group|class [a-z])\b/gi;
const words = (text: string) => text.match(/[A-Za-z0-9]+/g) ?? [];

/** Is the word meant as a name here? An everyday word only when it is written as the name is. */
const meant = (word: string, asWritten: boolean, shouted: boolean) => !EVERYDAY.has(word.toLowerCase()) || (asWritten && !shouted);

/** The tickers a line has in it, as capitals. */
function tickersIn(line: string, shouted: boolean): Set<string> {
  const found = new Set<string>();
  for (const { 0: whole, 1: dollar, 2: word, index } of line.matchAll(/(\$?)\b([A-Za-z][A-Za-z0-9]{0,5}(?:\.[A-Za-z]{1,3})?)\b/g)) {
    const ticker = word!.toUpperCase();
    const capitals = word === ticker;
    if (!dollar) {
      // "AI" is the subject, not C3.ai, however it is written.
      if (ticker === 'AI' || !meant(word!, capitals, shouted)) continue;
      // One letter alone is a ticker; the ones in "S&P", "P/E" and "it's" are not.
      if (ticker.length === 1 && (!capitals || shouted || /[\w&/.'\u2019]/.test(line[index - 1] ?? ' ') || /[\w&/.'\u2019]/.test(line[index + whole.length] ?? ' '))) continue;
    }
    found.add(ticker);
  }
  return found;
}

/** True when the line has the company's name, or the short form people use: "Micron" for "Micron Technology", "Palo Alto" for "Palo Alto Networks". */
function saysCompany(line: string[], company: string, shouted: boolean): boolean {
  const full = words(company);
  const name = words(company.replace(LEGAL_WORDS, ' '));
  const has = (part: string[]) =>
    line.some((_, at) => part.every((word, i) => line[at + i]?.toLowerCase() === word.toLowerCase()) && (part.length > 1 || meant(part[0]!, /^[A-Z]/.test(line[at]!), shouted)));
  if ((full.length > 1 && has(full)) || (name.length > 1 && has(name))) return true;
  if (name.length > 2 && has(name.slice(0, 2))) return true;
  return Boolean(name[0] && name[0].length > 2 && !(name.length > 1 && GENERAL.has(name[0].toLowerCase())) && has(name.slice(0, 1)));
}

/** A stock's page, the pages under it, and its page in Rising names, Small Caps or New listings. */
const STOCK_PAGE = /^\/(?:tickers\/([A-Za-z0-9.-]{1,12})(?:\/(?:more|events))?|(?:emerging-winners|small-caps|ipos)\/([A-Za-z0-9.-]{1,12}))$/;

/** The stock a page is about, from its address, or null for a page about no one stock. */
export function stockOnPage(path: string | null | undefined): string | null {
  const [, ticker, listed] = STOCK_PAGE.exec(path ?? '') ?? [];
  return (ticker ?? listed)?.toUpperCase() ?? null;
}

/**
 * The scanned names a question is about: the one whose page Ask was opened from, then the ones the reader wrote,
 * by ticker, company or the name most people use ("Google"). They are looked for in the scan's own rows, so any
 * name it scans can be found and none it does not scan is made up. Ask is given each one's row (buildGrounding, `asked`).
 */
export function askedNames(signals: readonly Pick<SignalRow, 'symbol' | 'companyName'>[], typed: string, screen: string | null): string[] {
  const open = stockOnPage(screen);
  const said = new Set<string>();
  for (const line of typed.split('\n')) {
    const inLine = words(line);
    const shouted = inLine.length > 2 && !/[a-z]/.test(line);
    const tickers = tickersIn(line, shouted);
    const lower = new Set(inLine.map((word) => word.toLowerCase()));
    for (const { symbol, companyName } of signals) {
      if (tickers.has(symbol) || tickers.has(symbol.split('.')[0]!) || saysCompany(inLine, companyName, shouted) || ALSO_CALLED[symbol]?.some((name) => lower.has(name))) said.add(symbol);
    }
  }
  return [...new Set([...signals.filter((s) => s.symbol === open).map((s) => s.symbol), ...said])].slice(0, ASKED_NAMES);
}

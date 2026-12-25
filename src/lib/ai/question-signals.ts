/** The tickers a question names, for the answers Ask writes itself. Nothing here is kept. */
import { THEME_COMPANIES } from '@/lib/world-radar';

/**
 * Ticker extraction: uppercase 2-5 letter tokens that are ACTUALLY known symbols (intersected with
 * the content-layer company universe + a common-tickers list), minus a few word-like tickers that
 * are far more often plain English ("NOW", "ON"). Intersecting kills the "RIGHT / BOOK / WHICH"
 * false positives a naive regex produces.
 */
const TOKEN_RE = /\b[A-Z]{2,5}\b/g;
const STOP = new Set(['NOW', 'ON', 'ALL', 'IT', 'BE', 'OR', 'SO', 'GO', 'AI', 'AT', 'AN', 'IS', 'PE']);
const COMMON_TICKERS = [
  'NVDA', 'AMD', 'AVGO', 'TSM', 'MU', 'INTC', 'QCOM', 'ARM', 'ASML', 'SMCI', 'DELL', 'MRVL', 'AMAT', 'LRCX', 'KLAC',
  'AAPL', 'MSFT', 'GOOGL', 'GOOG', 'META', 'AMZN', 'TSLA', 'NFLX',
  'PANW', 'SNOW', 'CRWD', 'NET', 'DDOG', 'ZS', 'PLTR', 'MDB', 'ORCL', 'ADBE', 'CRM',
  'VRT', 'ETN', 'GEV', 'CEG', 'VST', 'NEE', 'OKLO', 'SMR', 'CCJ', 'MSTR', 'COIN', 'HOOD',
];
const KNOWN_SYMBOLS = new Set<string>([...COMMON_TICKERS, ...THEME_COMPANIES.map((c) => c.symbol.toUpperCase())]);

export function extractSymbols(q: string): string[] {
  const found = (q.toUpperCase().match(TOKEN_RE) ?? []).filter((s) => KNOWN_SYMBOLS.has(s) && !STOP.has(s));
  return [...new Set(found)].slice(0, 6);
}

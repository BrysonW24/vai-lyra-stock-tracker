/**
 * The TradingView symbol for a name Lyra holds, or null when Lyra cannot place it. The chart never
 * guesses a venue and never falls back to NASDAQ: a wrong prefix draws another company's chart.
 *
 * Sources (TradingView's own symbol pages, read 17-18 Dec 2026): ASX:BHP, NYSE:BRK.B, AMEX:SPY, LSE:VOD
 * and TSX:SHOP exist; ASX:BHP.AX, NASDAQ:SPY and CBOE:ARKB do not. So an exchange suffix is dropped,
 * a US share class uses a dot (Yahoo's BRK-B becomes BRK.B), and a NYSE Arca fund is AMEX, not NASDAQ.
 * Only exchange spellings found in our own data or code are accepted: NASDAQ, NYSE, ASX, LSE, TSX,
 * anything starting "Nasdaq" (Yahoo's NasdaqGS, NasdaqGM, NasdaqCM) and NMS (Nasdaq's short code, in
 * quote.test.ts). NYSE Arca and NYSE American spellings are not in our data, so they are not accepted.
 */

type Venue = 'NASDAQ' | 'NYSE' | 'ASX' | 'LSE' | 'TSX';

const SUFFIX_VENUE: Record<string, Venue> = { AX: 'ASX', L: 'LSE', TO: 'TSX' };

function venueOf(exchange: string | null | undefined): Venue | 'none' | 'unrecognised' {
  const text = (exchange ?? '').trim();
  if (!text || text.toLowerCase() === 'unknown') return 'none';
  const upper = text.toUpperCase();
  if (upper.startsWith('NASDAQ') || upper === 'NMS') return 'NASDAQ';
  if (upper === 'NYSE') return 'NYSE';
  if (upper === 'ASX' || upper === 'LSE' || upper === 'TSX') return upper;
  return 'unrecognised';
}

export function tradingViewSymbol(
  symbol: string,
  exchange?: string | null,
  options: { active?: boolean } = {},
): string | null {
  if (options.active === false) return null;
  const upper = symbol.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.-]*$/.test(upper)) return null;

  const held = venueOf(exchange);
  if (held === 'unrecognised') return null;

  const dot = upper.lastIndexOf('.');
  const suffix = dot > 0 ? SUFFIX_VENUE[upper.slice(dot + 1)] : undefined;
  if (suffix) {
    // The suffix decides first; an exchange that names another venue means the pair is wrong.
    if (held !== 'none' && held !== suffix) return null;
    const base = upper.slice(0, dot);
    return /^[A-Z0-9]+$/.test(base) ? `${suffix}:${base}` : null;
  }

  // No suffix: only a US exchange can place it. No bare symbol, no default venue.
  if (held !== 'NASDAQ' && held !== 'NYSE') return null;
  // A US share class: Yahoo writes BRK-B, TradingView BRK.B.
  const cls = upper.replace(/^([A-Z0-9]+)-([A-Z])$/, '$1.$2');
  return /^[A-Z0-9]+(\.[A-Z])?$/.test(cls) ? `${held}:${cls}` : null;
}

/** What a screen says in place of the chart for a name that cannot be placed. */
export const NO_CHART_TEXT = 'No live chart for this name here.';

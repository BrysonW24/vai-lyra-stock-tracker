/**
 * The reader's own trade log and the alerts Lyra sent them, for a chat question about either.
 * Read with the reader's session, so row security decides what comes back: only their own rows.
 */
import { currencySign } from '@/lib/format';
import { localDayIso } from '@/lib/local-day';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { tradeCurrency } from '@/lib/symbols';

/** Only a question about the past pays for these rows. */
const ASKS = /\b(?:alerts?|alerted|notif\w*|ping(?:ed)?|told me|sent me|trades?|traded|trade log|bought|buys?|sold|logged|history|last week|yesterday)\b/i;

export const asksAboutHistory = (question: string): boolean => ASKS.test(question);

const ROWS = 10;
/** The day a stored time falls on where the reader is: early in Sydney it is still the day before in UTC. */
const dayOf = (time: string, timeZone?: string) => (Number.isFinite(Date.parse(time)) ? localDayIso(new Date(time), timeZone) : 'a day not known');

interface TradeRow {
  symbol: string;
  side: string;
  notional_value: number | null;
  fill_price: number | null;
  currency: string | null;
  status: string | null;
  /** The day saved for it: the reader's own, or one filled in when it was logged. Null where none was saved. */
  traded_on: string | null;
  created_at: string;
}

interface AlertEventRow {
  title: string;
  body: string;
  created_at: string;
}

/**
 * The currency a logged trade is in: the one saved with it, else its listing's. The database once filled in US
 * dollars for a trade that named none, so a saved USD counts only where the listing says USD too.
 */
function currencyOf(trade: TradeRow): string {
  const listed = tradeCurrency(trade.symbol);
  if (!trade.currency) return listed;
  return trade.currency === 'USD' && listed !== 'USD' ? 'unknown' : tradeCurrency(trade.symbol, trade.currency);
}

/** " A$1,500 at A$45.1", the amount before any fee. A price keeps its four places: a small company can trade under a cent. */
function amounts(trade: TradeRow): string {
  const currency = currencyOf(trade);
  const known = currency !== 'unknown';
  const money = (value: number) => `${known ? currencySign(currency) : ''}${value.toLocaleString('en-US', { maximumFractionDigits: 4 })}`;
  const said = `${trade.notional_value != null ? ` ${money(trade.notional_value)}` : ''}${trade.fill_price != null ? ` at ${money(trade.fill_price)}` : ''}`;
  return said && !known ? `${said} (currency not known)` : said;
}

/**
 * The day a trade is shown with, and whether it was made then. As on the Trades page (trade-day.ts), a saved day that
 * is also the day of logging may only have been filled in, by the form or by the database in UTC: that is "logged on".
 */
function shown(trade: TradeRow, timeZone?: string) {
  const logged = dayOf(trade.created_at, timeZone);
  const made = trade.traded_on !== null && trade.traded_on !== logged && trade.traded_on !== dayOf(trade.created_at, 'UTC');
  return { trade, made, day: made ? trade.traded_on! : logged };
}

/** The newest trades by the day each is shown with, so an old buy logged today does not lead the list. */
function newestTrades(trades: TradeRow[], timeZone?: string) {
  return trades
    .map((trade) => shown(trade, timeZone))
    .sort((a, b) => b.day.localeCompare(a.day) || b.trade.created_at.localeCompare(a.trade.created_at))
    .slice(0, ROWS);
}

export function formatReaderHistory(trades: TradeRow[] | null, alerts: AlertEventRow[] | null, timeZone?: string): string {
  const lines: string[] = [];
  if (trades === null) lines.push('YOUR TRADE LOG: could not be read just now.');
  else if (!trades.length) lines.push('YOUR TRADE LOG: nothing logged.');
  else {
    const newest = newestTrades(trades, timeZone);
    lines.push(`YOUR TRADE LOG (newest ${newest.length}, by the day each was made; "logged on" means Lyra has only the day it was logged):`);
    for (const { trade, made, day } of newest) {
      lines.push(`- ${made ? day : `logged on ${day}:`} ${trade.side} ${trade.symbol}${amounts(trade)}${trade.status === 'undone' ? ' (undone)' : ''}`);
    }
  }
  if (alerts === null) lines.push('ALERTS SENT TO YOU: could not be read just now.');
  else if (!alerts.length) lines.push('ALERTS SENT TO YOU: none on record.');
  else {
    lines.push(`ALERTS SENT TO YOU (newest ${alerts.length}):`);
    for (const a of alerts) lines.push(`- ${dayOf(a.created_at, timeZone)} ${a.title}: ${a.body.replace(/\s+/g, ' ').slice(0, 160)}`);
  }
  return lines.join('\n');
}

/** '' when there is no account to read. Never throws. */
export async function loadReaderHistory(timeZone?: string): Promise<string> {
  try {
    const client = await createSupabaseServerClient();
    if (!client) return '';
    const logged = () => client.from('user_trade_logs').select('symbol, side, notional_value, fill_price, currency, status, traded_on, created_at');
    // The newest with a day of their own, and the newest without: together they hold the newest by the day shown.
    const [dated, undated, alerts] = await Promise.all([
      logged().not('traded_on', 'is', null).order('traded_on', { ascending: false }).order('created_at', { ascending: false }).limit(ROWS),
      logged().is('traded_on', null).order('created_at', { ascending: false }).limit(ROWS),
      client.from('notification_events').select('title, body, created_at').order('created_at', { ascending: false }).limit(ROWS),
    ]);
    return formatReaderHistory(
      dated.error || undated.error ? null : ([...(dated.data ?? []), ...(undated.data ?? [])] as TradeRow[]),
      alerts.error ? null : ((alerts.data ?? []) as AlertEventRow[]),
      timeZone,
    );
  } catch {
    return '';
  }
}

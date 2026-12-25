/**
 * The reader's own trade log and the alerts Lyra sent them, for a chat question about either.
 * Read with the reader's session, so row security decides what comes back: only their own rows.
 */
import { currencySign } from '@/lib/format';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { tradeCurrency } from '@/lib/symbols';

/** Only a question about the past pays for these rows. */
const ASKS = /\b(?:alerts?|alerted|notif\w*|ping(?:ed)?|told me|sent me|trades?|traded|trade log|bought|buys?|sold|logged|history|last week|yesterday)\b/i;

export const asksAboutHistory = (question: string): boolean => ASKS.test(question);

const ROWS = 10;
const day = (value: unknown) => String(value ?? '').slice(0, 10);

interface TradeRow {
  symbol: string;
  side: string;
  notional_value: number | null;
  fill_price: number | null;
  currency: string | null;
  status: string | null;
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

export function formatReaderHistory(trades: TradeRow[] | null, alerts: AlertEventRow[] | null): string {
  const lines: string[] = [];
  if (trades === null) lines.push('YOUR TRADE LOG: could not be read just now.');
  else if (!trades.length) lines.push('YOUR TRADE LOG: nothing logged.');
  else {
    lines.push(`YOUR TRADE LOG (newest ${trades.length}):`);
    for (const t of trades) {
      lines.push(
        `- ${day(t.created_at)} ${t.side} ${t.symbol}${amounts(t)}${t.status === 'undone' ? ' (undone)' : ''}`,
      );
    }
  }
  if (alerts === null) lines.push('ALERTS SENT TO YOU: could not be read just now.');
  else if (!alerts.length) lines.push('ALERTS SENT TO YOU: none on record.');
  else {
    lines.push(`ALERTS SENT TO YOU (newest ${alerts.length}):`);
    for (const a of alerts) lines.push(`- ${day(a.created_at)} ${a.title}: ${a.body.replace(/\s+/g, ' ').slice(0, 160)}`);
  }
  return lines.join('\n');
}

/** '' when there is no account to read. Never throws. */
export async function loadReaderHistory(): Promise<string> {
  try {
    const client = await createSupabaseServerClient();
    if (!client) return '';
    const [trades, alerts] = await Promise.all([
      client.from('user_trade_logs').select('symbol, side, notional_value, fill_price, currency, status, created_at').order('created_at', { ascending: false }).limit(ROWS),
      client.from('notification_events').select('title, body, created_at').order('created_at', { ascending: false }).limit(ROWS),
    ]);
    return formatReaderHistory(
      trades.error ? null : ((trades.data ?? []) as TradeRow[]),
      alerts.error ? null : ((alerts.data ?? []) as AlertEventRow[]),
    );
  } catch {
    return '';
  }
}

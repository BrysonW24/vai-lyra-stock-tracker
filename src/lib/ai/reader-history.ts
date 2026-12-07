/**
 * The reader's own trade log and the alerts Lyra sent them, for a chat question about either.
 * Read with the reader's session, so row security decides what comes back: only their own rows.
 */
import { createSupabaseServerClient } from '@/lib/supabase/server';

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
  status: string | null;
  created_at: string;
}

interface AlertEventRow {
  title: string;
  body: string;
  created_at: string;
}

export function formatReaderHistory(trades: TradeRow[] | null, alerts: AlertEventRow[] | null): string {
  const lines: string[] = [];
  if (trades === null) lines.push('YOUR TRADE LOG: could not be read just now.');
  else if (!trades.length) lines.push('YOUR TRADE LOG: nothing logged.');
  else {
    lines.push(`YOUR TRADE LOG (newest ${trades.length}):`);
    for (const t of trades) {
      lines.push(
        `- ${day(t.created_at)} ${t.side} ${t.symbol}${t.notional_value != null ? ` $${t.notional_value}` : ''}${t.fill_price != null ? ` at $${t.fill_price}` : ''}${t.status === 'undone' ? ' (undone)' : ''}`,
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
      client.from('user_trade_logs').select('symbol, side, notional_value, fill_price, status, created_at').order('created_at', { ascending: false }).limit(ROWS),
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

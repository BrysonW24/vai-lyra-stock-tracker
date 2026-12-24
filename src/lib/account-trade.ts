import { localDayIso } from '@/lib/local-day';
import { tradeCurrency } from '@/lib/symbols';
import { deviceTimezone } from '@/lib/timezone';

/** Why the account did not log it, in words, and the page that puts it right when one does. */
export interface AccountRefusal {
  ok: false;
  reason: string;
  fix?: { href: string; label: string };
}

const YOUR_MONEY = '/onboarding?beat=capital&only=1';
/** The reply never came, or cannot be read: the trade may be saved, so a retry could log it twice. */
const UNCONFIRMED = 'Lyra could not confirm this was logged, so check your trade log before you try again.';

/**
 * Log a buy to the signed-in reader's own trade log, with the shares and price they typed. It is the save chat makes
 * (POST /api/trades), so the holding, the saved cash and Undo all follow the same path. The day sent is the reader's own
 * today: left out, the database takes its UTC day, which is yesterday on a Sydney morning. It never throws.
 */
export async function logAccountBuy({ symbol, shares, price }: { symbol: string; shares: number; price: number }): Promise<
  { ok: true; log: { id: string; currency: string } } | AccountRefusal
> {
  const timezone = deviceTimezone();
  let status: number;
  let reply: { ok?: boolean; error?: string; code?: string; data?: { id?: string; currency?: string } };
  try {
    const response = await fetch('/api/trades', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ side: 'buy', symbol, notional: shares * price, shares, price, tradedOn: localDayIso(new Date(), timezone), timezone, source: 'form' }),
    });
    status = response.status;
    reply = await response.json();
  } catch {
    return { ok: false, reason: UNCONFIRMED };
  }
  if (reply.ok && reply.data?.id) return { ok: true, log: { id: reply.data.id, currency: reply.data.currency ?? tradeCurrency(symbol) } };
  if (status === 401) return { ok: false, reason: 'You are signed out, so this was not logged.', fix: { href: '/auth/login', label: 'Sign in' } };
  if (reply.code === 'currency_not_set') {
    return { ok: false, reason: "Your currency isn't set, so this trade was not logged.", fix: { href: YOUR_MONEY, label: 'Set your currency' } };
  }
  // The database refuses a trade with no saved cash to take it from (log_buy_trade).
  if (status === 400 && /^Set available cash/.test(reply.error ?? '')) {
    return { ok: false, reason: "Your cash isn't saved, so this trade was not logged.", fix: { href: YOUR_MONEY, label: 'Set your cash' } };
  }
  return { ok: false, reason: status === 400 && reply.error ? reply.error : UNCONFIRMED };
}

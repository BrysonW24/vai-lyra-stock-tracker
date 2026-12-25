import { tradeCurrency } from '@/lib/symbols';
import { deviceTimezone } from '@/lib/timezone';

/** Why the account did not log it, in words, and the page that puts it right when one does. */
export interface AccountRefusal {
  ok: false;
  reason: string;
  fix?: { href: string; label: string };
  /** The answer was lost, so it may be saved. */
  unsure?: true;
}

const YOUR_MONEY = '/onboarding?beat=capital&only=1';
/** The answers POST /api/trades gives before anything is saved. Any other failure may have saved the trade. */
const REFUSED_UNSAVED = new Set([400, 413, 429]);
/** The reply never came, or cannot be read: the trade may be saved, so a retry could log it twice. */
const UNCONFIRMED = 'Lyra could not confirm this was logged, so check your trade log before you try again.';

/**
 * Log a buy to the signed-in reader's own trade log, with the shares and price they typed. It is the save chat makes
 * (POST /api/trades), so the holding, the saved cash and Undo all follow the same path. The day sent is the one
 * they chose. With none it says the day is not known, and none is saved. It never throws.
 */
export async function logAccountBuy({ symbol, shares, price, day }: { symbol: string; shares: number; price: number; /** YYYY-MM-DD, or "" when the reader does not know it. */ day: string }): Promise<
  { ok: true; log: { id: string; currency: string; holdingHasDay: boolean } } | AccountRefusal
> {
  const timezone = deviceTimezone();
  let status: number;
  let reply: { ok?: boolean; error?: string; code?: string; data?: { id?: string; currency?: string; holdingHasDay?: boolean } };
  try {
    const response = await fetch('/api/trades', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ side: 'buy', symbol, notional: shares * price, shares, price, ...(day ? { tradedOn: day } : { dayUnknown: true }), timezone, source: 'form' }),
    });
    status = response.status;
    reply = await response.json();
  } catch {
    return { ok: false, reason: UNCONFIRMED, unsure: true };
  }
  if (reply.ok && reply.data?.id) return { ok: true, log: { id: reply.data.id, currency: reply.data.currency ?? tradeCurrency(symbol), holdingHasDay: !!day || reply.data.holdingHasDay === true } };
  if (status === 401) return { ok: false, reason: 'You are signed out, so this was not logged.', fix: { href: '/auth/login', label: 'Sign in' } };
  if (reply.code === 'currency_not_set') {
    return { ok: false, reason: "Your currency isn't set, so this trade was not logged.", fix: { href: YOUR_MONEY, label: 'Set your currency' } };
  }
  // The database refuses a trade with no saved cash to take it from (log_buy_trade).
  if (status === 400 && /^Set available cash/.test(reply.error ?? '')) {
    return { ok: false, reason: "Your cash isn't saved, so this trade was not logged.", fix: { href: YOUR_MONEY, label: 'Set your cash' } };
  }
  // A refusal the route makes before it saves anything (400, too big, too many in a minute) says so in its own words.
  return REFUSED_UNSAVED.has(status) && reply.error ? { ok: false, reason: reply.error } : { ok: false, reason: UNCONFIRMED, unsure: true };
}

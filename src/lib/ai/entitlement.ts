/**
 * AI entitlement - who may be answered with a key Lyra pays for, when a component's mode allows one.
 *
 * Every signed-in account is included, for good. Lyra is a free app for friends: there is no trial,
 * no clock and nothing lapses (founder, 13 Dec 2026). Anonymous callers are never included, so a
 * paid key still needs a verified session, and every spend limit and guard still applies.
 *
 * `AI_INCLUDED_EMAILS` (the env allowlist) is still read and reported as `granted`, so the owner's
 * account stays marked; it no longer changes who is included.
 *
 * `profiles.ai_included` exists as a column but is deliberately not consulted: a user can write their
 * own profiles row (migration 058 and the lesson of migration 047). The decision is made from the
 * verified session and the server's own environment only.
 */

/**
 * Standing owner/comp grant via env - `AI_INCLUDED_EMAILS` is a comma-separated allowlist of emails.
 * Case-insensitive. Every signed-in account is included anyway; this only marks the owner's account.
 */
export function isOwnerGranted(email?: string | null): boolean {
  if (!email) return false;
  const list = (process.env.AI_INCLUDED_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

/**
 * The whole decision for one signed-in account, from server-held facts only: a verified session is
 * included, with no trial and no lapse. No database read - nothing a user can write changes the answer.
 */
export function resolveHostedEntitlement(user: { email?: string | null }): { included: true; granted: boolean } {
  return { included: true, granted: isOwnerGranted(user.email) };
}

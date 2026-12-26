import { createHmac } from 'node:crypto';
import { configuredSecret } from './intent-signing';

/**
 * The one id the account after this one can have, so two presses of "Start again" at once open one account: the
 * database refuses the second. Signed with the server's secret, as a person's first account id is, so nobody else can
 * work it out. Null with no secret set: whoever opens the account must then stop a second one another way.
 */
export function nextAccountId(userId: string, lastAccountId: string): string | null {
  const secret = configuredSecret();
  if (!secret) return null;
  const hex = createHmac('sha256', secret).update(`lyra-paper-account:${userId}:after:${lastAccountId}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

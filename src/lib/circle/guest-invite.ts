import { createHmac, timingSafeEqual } from 'node:crypto';

// Friend invites are bearer links. Only a signed, time-limited member ticket can
// travel through the setup page. The owner's and the reusable invite codes never do.
const WEEK = 7 * 24 * 60 * 60;
const sign = (expiry: number, invite: string, key: string) =>
  createHmac('sha256', key).update(`lyra:telegram:friend:v1:${expiry}:${invite}`).digest('hex').slice(0, 32);

export function issueGuestTicket(now: Date, invite: string, key: string): string {
  if (!invite || !key) throw new Error('Circle invitation unavailable');
  const expiry = Math.floor(now.getTime() / 1000) + WEEK;
  return `g1_${expiry}_${sign(expiry, invite, key)}`;
}

export function validGuestTicket(value: string, now: Date, invite: string | null, key?: string): boolean {
  const match = /^g1_(\d{10})_([0-9a-f]{32})$/.exec(value);
  if (!match || !invite || !key) return false;
  const expiry = Number(match[1]);
  const seconds = Math.floor(now.getTime() / 1000);
  if (expiry <= seconds || expiry > seconds + WEEK) return false;
  return timingSafeEqual(Buffer.from(match[2]!), Buffer.from(sign(expiry, invite, key)));
}

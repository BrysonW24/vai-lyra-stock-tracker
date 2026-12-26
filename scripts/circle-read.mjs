#!/usr/bin/env node
/**
 * Trigger one of the circle's scheduled reads - what .github/workflows/circle-reads.yml runs.
 *
 *   node scripts/circle-read.mjs morning               send the morning read (once per Sydney day)
 *   node scripts/circle-read.mjs evening --rehearsal   send it to the owners only, marked as a rehearsal
 *   node scripts/circle-read.mjs evening --rehearsal --short   the same, showing the owners the short read while it is
 *                                                      still switched off for everyone else (SHORT_READS_ENABLED)
 *   node scripts/circle-read.mjs morning --force       send again even if today's was sent
 *   node scripts/circle-read.mjs morning --accounts    connected accounts whose message time is due
 *                                                      (account-reads.yml; the kind only counts in a rehearsal)
 *   node scripts/circle-read.mjs morning --goal        the one goal message a day (goal-message.yml; the kind does not count)
 *
 * The request is signed with UPDATES_PUBLISH_SECRET exactly as the free market read's writer signs
 * its publish (src/lib/updates/publish-auth.ts): `x-lyra-signature: t=<unix seconds>,v1=<hmac>` over
 * `<timestamp>.<body>`. LYRA_CIRCLE_URL is the deployment that holds the Telegram bot (default: the
 * production app). Prints the counts the app returns; never a member, a ticker or a secret.
 * Exits 1 when the app refuses, errors, some sends failed, or the world board could not be read on
 * the retry firing (30+ minutes after the read's Sydney time) - so the schedule's failure pager fires.
 * A firing before the read's Sydney time (too_early), a read already sent, and a circle switched off
 * (no invite code) are quiet exits.
 * A shared store that does not answer (`store_unreachable`) leaves the read unfinished (some copies
 * may have gone); the app marks one firing per read to page (exit 1) and the other firings of that read warn and exit 0.
 * A circle that is not switched on yet (no secret here, or the app answers `not_configured`) is a
 * visible ::warning:: on the run and exit 0: four pages a day for a feature nobody turned on would
 * teach the founder to ignore the pager.
 */
import { createHmac } from 'node:crypto';

const kind = process.argv[2];
const flags = new Set(process.argv.slice(3));
if (kind !== 'morning' && kind !== 'evening') {
  console.error('usage: node scripts/circle-read.mjs <morning|evening> [--rehearsal] [--short] [--force] [--accounts | --goal]');
  process.exit(2);
}
const secret = process.env.UPDATES_PUBLISH_SECRET?.trim() ?? '';
if (secret.length < 32) {
  console.log('::warning::circle-read: UPDATES_PUBLISH_SECRET is not set (32+ characters) - the circle is not switched on, nothing sent.');
  process.exit(0);
}
const base = (process.env.LYRA_CIRCLE_URL?.trim() || 'https://lyra.vivacityai.com.au').replace(/\/$/, '');
const goal = flags.has('--goal');
const audience = goal ? 'goal' : flags.has('--accounts') ? 'accounts' : undefined;
const body = JSON.stringify({ kind, audience, rehearsal: flags.has('--rehearsal') || undefined, short: flags.has('--short') || undefined, force: flags.has('--force') || undefined });
const timestamp = Math.floor(Date.now() / 1000);
const signature = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');

const res = await fetch(`${base}/api/circle/broadcast`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-lyra-signature': `t=${timestamp},v1=${signature}` },
  body,
  signal: AbortSignal.timeout(90_000),
}).catch((error) => ({ ok: false, status: 0, json: async () => ({ reason: error instanceof Error ? error.name : 'network' }) }));

/** Whether anything tries again: the day's last firing, a rehearsal and a forced send have nothing after them. */
const TRIES_AGAIN = 'A scheduled read tries again if it has another firing today; a rehearsal or a forced send does not.';

const result = await res.json().catch(() => ({}));
const { readId, status, rehearsal, recipients, delivered, failed, blocked, skipped, held, unanswered, note, short, missing, lateBy, announced, waiting, ideas, ideasUnread, reason, step, page } = result ?? {};
console.log(JSON.stringify({ http: res.status, readId, status, rehearsal, recipients, delivered, failed, blocked, skipped, held, unanswered, note, short, missing, lateBy, announced, waiting, ideas, ideasUnread, reason, step, page }));
if (status === 'off') {
  if (goal) {
    console.log('circle-read: the daily goal message is switched off on the app (GOAL_MESSAGE_ENABLED) - nothing sent.');
    process.exit(0);
  }
  console.log('circle-read: reads for connected accounts are switched off on the app (ACCOUNT_READS_ENABLED) - nothing sent.');
  process.exit(0);
}
if (res.status === 503 && (reason === 'not_configured' || reason === 'no_bot')) {
  console.log(`::warning::circle-read: the app says the circle is not switched on (${reason}) - nothing sent.`);
  process.exit(0);
}
if (res.status === 503 && reason === 'store_unreachable') {
  // The read was not finished. The app says `page: true` on one firing per read, so one outage is one page per read.
  if (page === false) {
    console.log(`::warning::circle-read: the shared store is still not answering - the read was not finished; some copies may have gone. This read has already paged. ${TRIES_AGAIN}`);
    process.exit(0);
  }
  console.log(`::error::circle-read: the shared store did not answer - the read was not finished; some copies may have gone. ${TRIES_AGAIN}`);
  process.exit(1);
}
if (reason === 'error') {
  console.log(`::error::circle-read: the app stopped at this step: ${step ?? 'not said'}. Some copies may have gone. ${TRIES_AGAIN}`);
  process.exit(1);
}
if (status === 'circle_off') {
  console.log('::warning::circle-read: the circle is switched off on the app (no CIRCLE_INVITE_CODE) - nothing sent.');
  process.exit(0);
}
if (status === 'too_early') {
  console.log("circle-read: this firing is before the read's Sydney time - a later firing sends it.");
  process.exit(0);
}
// Somebody's goal message could not be made or sent. The app says `page: true` at the day's last firing only.
if (goal && res.status === 200 && typeof page === 'boolean') {
  console.log(`::${page ? 'error' : 'warning'}::circle-read: a goal message could not be made or sent. The app's own log says why.${page ? '' : ' A later firing tries again.'}`);
  if (page || status === 'rule_stands') process.exit(page ? 1 : 0);
  // Anything else that went wrong at this firing is still told below.
}
// `why` is about one person and this log is public, so it only tells the two cases apart and is never printed.
if (status === 'rule_stands' && result.why) {
  console.log("::warning::circle-read: no goal message was sent: nobody was due. The app's own log says why.");
  process.exit(0);
}
if (reason === 'claim_unanswered') {
  console.log("::error::circle-read: it could not be told whether today's goal message has gone, so none was sent.");
  process.exit(1);
}
if (status === 'rule_stands') {
  console.log('::warning::circle-read: the rule that no line speaks of a goal still stands (src/lib/preferences/goal-message.ts) - nothing sent, a rehearsal included.');
  process.exit(0);
}
if (status === 'too_late') {
  console.log('::warning::circle-read: this firing came after midday in Sydney - anyone not yet sent today gets no goal message.');
  process.exit(0);
}
if (status === 'ideas_unreadable') {
  console.log('::warning::circle-read: what the companies are chosen from could not be read - nothing sent yet, the next firing tries again.');
  process.exit(0);
}
// It went out saying it could not look for a company: the schedule's pager should say so too.
if (goal && ideasUnread) {
  console.log('::error::circle-read: the goal messages went without a company, because what they are chosen from could not be read.');
  process.exit(1);
}
if (status === 'board_unreadable') {
  // The first firing warns and leaves it to the retry; the retry failing too means no read today.
  if (typeof lateBy === 'number' && lateBy >= 25) {
    console.log('::error::circle-read: the world board could not be read on the retry - no read went out.');
    process.exit(1);
  }
  console.log('::warning::circle-read: the world board could not be read - no read sent; the retry firing tries again.');
}
// Copies held because nobody could say whether the chat's linked account had stopped: the database
// could not be read and no earlier answer is remembered. Red the same hour, whatever else is switched on.
if (typeof unanswered === 'number' && unanswered > 0) {
  console.log(`::error::circle-read: ${unanswered} copies were held back: the accounts database could not be read and no earlier answer is kept. ${TRIES_AGAIN}`);
  process.exit(1);
}
if (!res.ok || (typeof failed === 'number' && failed > 0)) process.exit(1);

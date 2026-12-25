#!/usr/bin/env node
/**
 * Has the Track Record measured once tonight's results are in, and says when it was. Run by nightly-maintenance.yml.
 *
 * The site answers at once with the last good answer and measures again behind that reply (src/app/api/track-record),
 * so an HTTP 200 alone says nothing about whether the measuring works: a kept answer can be 30 days old. This asks,
 * gives the measuring time to finish, and asks again. It warns, and never fails the run: the page says its own age too.
 *
 * It also reads the score's verdict from the same answer. Every message says the Strong list is a reading list
 * (contracts/notifications/score-label.json), and a message cannot read the verdict, so the night the test reads
 * passed with that line still there, this says so as an error on the run and the line is taken out that day.
 *
 *   APP_BASE_URL=https://... node scripts/track-record-measured.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The site does not measure again while its answer is younger than this. */
const FRESH_MS = 5 * 60_000;
/** Reading the whole table took 11 seconds on 25 December 2026. */
const MEASURING_MS = 60_000;
export const OLD_MS = 2 * 86_400_000;

/**
 * When the record was last measured, in milliseconds, after asking for a new one. `ask` answers with that time, or
 * null when the site gave none. An answer measured minutes before this run would hold back a new one, and it does not
 * hold tonight's results, so that is waited out.
 */
export async function haveItMeasured({ ask, wait, now }) {
  const started = now();
  let last = null;
  const askAgain = async () => {
    last = (await ask()) ?? last;
    return last !== null && last >= started;
  };
  if (await askAgain()) return last;
  const held = last === null ? 0 : last + FRESH_MS - now();
  if (held > 0) {
    await wait(held + 1000);
    if (await askAgain()) return last;
  }
  await wait(MEASURING_MS);
  await askAgain();
  return last;
}

/** What the run prints: the time, and a warning GitHub shows on the run when it is over two days old or not there. */
export function report(measured, now) {
  if (measured === null) return '::warning title=Track Record::The site did not say when the Track Record was measured.';
  const at = new Date(measured).toISOString();
  return now - measured > OLD_MS
    ? `::warning title=Track Record::Last measured ${at}, over two days ago. The measuring is failing, and readers are getting that old answer.`
    : `Track Record measured ${at}`;
}

/**
 * The line the messages still carry though the score has passed its market test, as an error GitHub shows on the
 * run. Null when there is nothing to say: no pass, or the line is already gone.
 */
export function staleLabel(mark, line) {
  const said = typeof line === 'string' ? line.trim() : '';
  if (mark !== 'passed' || !said) return null;
  return `::error title=Score label::The score has passed its market test, and every message still says "${said}". Take that line out of contracts/notifications/score-label.json and its readers today.`;
}

/** The verdict in the site's last answer, for the label check. */
const seen = { mark: null };

async function askSite(base) {
  try {
    const response = await fetch(`${base}/api/track-record`, { signal: AbortSignal.timeout(60_000) });
    console.log(`track record HTTP ${response.status}`);
    const reply = response.ok ? await response.json() : null;
    seen.mark = reply?.scoreTest?.passMark ?? seen.mark;
    const at = Date.parse(reply?.measuredAt ?? '');
    return Number.isFinite(at) ? at : null;
  } catch (error) {
    console.log(`track record not answered: ${error.message}`);
    return null;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const base = (process.env.APP_BASE_URL ?? '').replace(/\/$/, '');
  const measured = await haveItMeasured({
    ask: () => askSite(base),
    wait: (ms) => new Promise((done) => setTimeout(done, ms)),
    now: Date.now,
  });
  console.log(report(measured, Date.now()));
  const line = JSON.parse(readFileSync(new URL('../contracts/notifications/score-label.json', import.meta.url), 'utf8')).untested;
  const stale = staleLabel(seen.mark, line);
  if (stale) console.log(stale);
}

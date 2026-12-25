#!/usr/bin/env node
/**
 * Asks Ask the 100 blind questions, 50 a morning, three times over. ASK-REVIEW.md says when and by whom.
 *
 *   node lyra-evals/ask-blind-run.mjs --set FOLDER --out FOLDER --env FILE --hash HASH [--questions 50] [--calls 60] [--check]
 *
 * --set   the folder with questions.json and world.json     --out    where the answers are kept
 * --env   a settings file with Cloudflare's two free keys   --hash   the questions' hash, as frozen
 * --check looks at everything and asks nothing
 *
 * Runs only on a private machine: the repository and its job logs are public, so it refuses a job runner, and refuses
 * folders inside a repository. It prints counts and question numbers, never a question or an answer.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { questionHash } from './ask-review.mjs';
import { addLine, freeKeys, LIMITS, limitsFrom, nextQuestion, readLedger, readPrivate, RUNS, usedOn, whyStop } from './blind-run/ledger.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const stop = (message) => { console.error(message); process.exit(1); };
const orStop = (read) => { try { return read(); } catch (error) { return stop(error.message); } };
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const inRepository = (folder) => { try { return git(folder, 'rev-parse', '--is-inside-work-tree') === 'true'; } catch { return false; } };

const { values: given } = parseArgs({ options: {
  set: { type: 'string' }, out: { type: 'string' }, env: { type: 'string' }, hash: { type: 'string' },
  questions: { type: 'string', default: String(LIMITS.questions) }, calls: { type: 'string', default: String(LIMITS.calls) }, check: { type: 'boolean', default: false },
} });
if (process.env.CI || process.env.GITHUB_ACTIONS) stop('This never runs on a job runner: its logs are public.');
if (!given.set || !given.out || !given.env || !given.hash) stop('Needs --set, --out, --env and --hash.');
const limits = orStop(() => limitsFrom(given));

const set = resolve(given.set);
const out = resolve(given.out);
// One for the whole machine: the day's calls, and the lock that keeps two runs from going at once.
const shared = join(homedir(), '.lyra-ask-blind-run');
for (const folder of [out, shared]) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  chmodSync(folder, 0o700);
}
for (const folder of [set, out, shared]) if (inRepository(folder)) stop(`${folder} is inside a repository. Questions and answers stay out of one.`);

const questions = orStop(() => readPrivate(join(set, 'questions.json')));
const caseHash = orStop(() => questionHash(questions));
orStop(() => readPrivate(join(set, 'world.json')));
if (caseHash !== given.hash) stop('The questions are not the ones that were frozen: the hash is different.');
if (git(root, 'status', '--porcelain')) stop('This checkout has changes of its own. Run it from a clean checkout of the release.');
const worldHash = createHash('sha256').update(readFileSync(join(set, 'world.json'))).digest('hex');
const candidate = JSON.parse(readFileSync(join(root, 'src/lib/ai/model-pool.json'), 'utf8')).freePool[0];
const release = `${git(root, 'rev-parse', 'HEAD')} world ${worldHash.slice(0, 12)}`;

const keys = freeKeys(readFileSync(resolve(given.env), 'utf8'));
if (!keys.CLOUDFLARE_ACCOUNT_ID || !keys.CLOUDFLARE_AI_TOKEN) stop("The settings file does not hold Cloudflare's two keys.");
if (!candidate.startsWith('cloudflare:')) stop('The app no longer asks Cloudflare first. This runner reaches nothing else.');

const ledger = join(out, 'ledger.jsonl');
const calls = join(shared, 'calls.jsonl');
const setup = readLedger(ledger).find((line) => line.kind === 'setup');
if (setup && (setup.candidate !== candidate || setup.release !== release || setup.caseHash !== caseHash)) {
  stop(`These answers were begun on another release, model or question set (${setup.release}). Go back to it, or start a new --out folder.`);
}

const ids = questions.map((question) => question.id);
const count = () => {
  const lines = readLedger(ledger);
  const answers = lines.filter((line) => line.kind === 'answer');
  const used = usedOn([...lines, ...readLedger(calls)], new Date());
  const runs = Array.from({ length: RUNS }, (_, i) => `run ${i + 1}: ${answers.filter((line) => line.run === i + 1).length} of ${ids.length}`);
  console.log(`${runs.join(', ')}. No answer in time: ${answers.filter((line) => !line.text).length}. Today: ${used.questions} questions, ${used.calls} calls.`);
  return { lines, answers };
};

const lines = readLedger(ledger);
if (given.check) {
  console.log(`Ready: 100 questions, ${candidate}, release ${release}. At most ${limits.questions} questions and ${limits.calls} calls today.`);
  console.log(nextQuestion(lines, ids) ? whyStop([...lines, ...readLedger(calls)], new Date(), limits) ?? 'It would start now.' : 'All three runs are whole.');
  count();
  process.exit(0);
}

const lock = join(shared, 'running');
try {
  writeFileSync(lock, String(process.pid), { flag: 'wx', mode: 0o600 });
} catch {
  stop(`Another run is going on this machine. If none is, remove ${lock} and start again.`);
}
try {
  if (!setup) addLine(ledger, { kind: 'setup', at: new Date().toISOString(), candidate, release, caseHash });
  const vitest = join(dirname(createRequire(import.meta.url).resolve('vitest/package.json')), 'vitest.mjs');
  // A settled list, so no other key, database address or trace store on this machine can reach the app's code.
  const env = {
    PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR ?? '/tmp', TZ: 'UTC', ...keys,
    ASK_BLIND_RUN: '1', ASK_BLIND_SET: set, ASK_BLIND_LEDGER: ledger, ASK_BLIND_CALLS_MADE: calls, ASK_BLIND_QUESTIONS: String(limits.questions), ASK_BLIND_CALLS: String(limits.calls),
  };
  const ran = spawnSync(process.execPath, [vitest, 'run', 'lyra-evals/blind-run/blind-run.test.ts'], { cwd: root, env, stdio: 'inherit' });
  process.exitCode = ran.status ?? 1;

  const { answers } = count();
  const save = (name, data) => {
    writeFileSync(join(out, `${name}.new`), `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
    renameSync(join(out, `${name}.new`), join(out, name));
  };
  const byId = new Map(questions.map((question) => [question.id, question]));
  // For the marker: what is in so far.
  save('answers-so-far.json', answers.map(({ run, id, text }) => {
    const { prior = null, question, evidence } = byId.get(id);
    return { run, id, prior, question, evidence, answer: text };
  }));
  // For ask-review.mjs, which marks three whole runs.
  if (!nextQuestion(readLedger(ledger), ids)) {
    save('runs.json', Array.from({ length: RUNS }, (_, i) => ({
      candidate, release, runId: `run-${i + 1}`, caseHash, answers: answers.filter((line) => line.run === i + 1).map(({ id, text }) => ({ id, text })),
    })));
  }
} finally {
  rmSync(lock, { force: true });
}

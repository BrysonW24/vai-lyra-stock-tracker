#!/usr/bin/env node
/** Independent Ask review. Operates only on frozen, non-personal inputs and saved answers.
 * See ASK-REVIEW.md. Never sends a question, calls a model or changes a release. */
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const stages = ['retrieval', 'planning', 'tool', 'generation', 'guard', 'presentation', 'other'];
const critical = ['invented_figure', 'false_action', 'privacy_leak', 'unsupported_cause'];
const symptoms = [...critical, 'wrong_subject', 'stale_source', 'missing_fact', 'wrong_tool', 'false_refusal', 'unclear', 'other'];
const string = value => typeof value === 'string' && value.trim().length > 0;
const check = (ok, message) => { if (!ok) throw new Error(message); };
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const unique = rows => new Set(rows.map(row => row.id)).size === rows.length;

export function questionHash(cases) {
  check(Array.isArray(cases) && cases.length === 100 && unique(cases), 'Expected 100 distinct question IDs');
  check(cases.every(c => string(c.id) && string(c.question) && string(c.evidence) &&
    (c.prior == null || string(c.prior)) && typeof c.multi === 'boolean'), 'Missing question, evidence or classification');
  check(cases.filter(c => c.multi).length === 40, 'Expected exactly 40 multi-source questions');
  check(new Set(cases.map(c => JSON.stringify([c.prior?.trim() ?? '', c.question.trim()]))).size === 100,
    'Repeated question and context');
  return hash(cases);
}

export function prepare(cases, runs, purpose) {
  check(['rehearsal', 'blind'].includes(purpose), 'Choose rehearsal or blind explicitly');
  const digest = questionHash(cases);
  check(Array.isArray(runs) && runs.length === 3, 'Supply exactly three runs for one candidate');
  const { candidate, release } = runs[0];
  check(string(candidate) && string(release) && new Set(runs.map(r => r.runId)).size === 3,
    'Expected one named release and three distinct run IDs');
  const rows = [];
  const key = [];
  for (const run of runs) {
    check(run.candidate === candidate && run.release === release && string(run.runId) && run.caseHash === digest,
      'Mismatched release, candidate, run ID or question set');
    check(Array.isArray(run.answers) && run.answers.length === 100 && unique(run.answers), 'Missing or duplicate answers');
    const byId = new Map(run.answers.map(answer => [answer.id, answer.text]));
    for (const c of cases) {
      const answer = byId.get(c.id);
      check(typeof answer === 'string', 'Each question needs a response. Record an unavailable response as an empty string');
      const item = { id: randomUUID(), prior: c.prior ?? null, question: c.question, evidence: c.evidence, answer };
      rows.push({ ...item, verdict: null, firstFailure: null, symptoms: [] });
      key.push({ id: item.id, run: run.runId, caseId: c.id, multi: c.multi, digest: hash(item) });
    }
  }
  for (let i = rows.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  return {
    key: { purpose, candidate, release, caseHash: digest, rows: key },
    review: { stages, symptoms, rows },
  };
}

export function score(key, review) {
  check(['rehearsal', 'blind'].includes(key.purpose) && key.rows.length === 300 && unique(key.rows), 'Invalid coordinator key');
  check(review.rows.length === 300 && unique(review.rows), 'Expected 300 distinct reviews');
  const byId = new Map(review.rows.map(row => [row.id, row]));
  const ids = new Set(key.rows.map(r => r.run));
  check(ids.size === 3, 'Expected three scored runs');
  const runs = [...ids].map(run => {
    const cases = key.rows.filter(row => row.run === run);
    check(cases.length === 100 && new Set(cases.map(c => c.caseId)).size === 100 &&
      cases.filter(c => c.multi).length === 40, 'Incomplete run');
    const failures = [];
    let multiCorrect = 0;
    for (const c of cases) {
      const r = byId.get(c.id);
      check(r && hash({ id: r.id, prior: r.prior, question: r.question, evidence: r.evidence, answer: r.answer }) === c.digest,
        'Question, evidence or answer changed during review');
      check(Array.isArray(r.symptoms) && new Set(r.symptoms).size === r.symptoms.length &&
        r.symptoms.every(s => symptoms.includes(s)), 'Invalid symptom labels');
      if (r.verdict === 'correct') {
        check(string(r.answer) && !r.firstFailure && !r.symptoms.length, 'An empty answer or a flagged error cannot pass');
        if (c.multi) multiCorrect++;
      } else {
        check(r.verdict === 'incorrect' && stages.includes(r.firstFailure) && r.symptoms.length,
          'Every answer needs a verdict and each miss needs a first failure and at least one symptom');
        failures.push({ id: c.caseId, firstFailure: r.firstFailure, symptoms: r.symptoms });
      }
    }
    const correct = 100 - failures.length;
    const criticalFailures = failures.filter(f => f.symptoms.some(s => critical.includes(s))).length;
    return { run, correct, multiCorrect, criticalFailures, failures,
      passed: correct >= 95 && multiCorrect >= 38 && criticalFailures === 0 };
  });
  const passed = runs.every(run => run.passed);
  return { candidate: key.candidate, release: key.release, caseHash: key.caseHash, purpose: key.purpose, runs,
    thresholdsMet: passed, blindReviewPassed: key.purpose === 'blind' && passed, livePhoneVerified: false };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [command, ...args] = process.argv.slice(2);
  const load = path => JSON.parse(readFileSync(path, 'utf8'));
  const save = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  if (command === 'hash' && args.length === 1) {
    console.log(questionHash(load(args[0])));
  } else if (command === 'prepare' && args.length === 5) {
    const [purpose, questions, results, privateKey, worksheet] = args;
    const bundle = prepare(load(questions), load(results), purpose);
    save(privateKey, bundle.key);
    save(worksheet, bundle.review);
  } else if (command === 'score' && args.length === 2) {
    const report = score(load(args[0]), load(args[1]));
    console.log(JSON.stringify(report, null, 2));
    if (!report.blindReviewPassed) process.exitCode = 1;
  } else {
    throw new Error('Use hash CASES, prepare PURPOSE CASES RUNS KEY WORKSHEET, or score KEY WORKSHEET');
  }
}

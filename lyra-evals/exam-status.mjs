#!/usr/bin/env node
// Who has sat the messaging exam, who has not, and why.
//
//   npm run exam:status                              reports only; calls no model
//   npm run exam:status -- --run                     also seats every writer that has a key and no current score
//   npm run exam:status -- --record FILE             records a scorecard.json from elsewhere (the bake-off's)
//
// --run asks hosted free tiers with the keys in this shell. That is the founder's call.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const KEYS = { groq: ['GROQ_API_KEY'], cloudflare: ['CLOUDFLARE_AI_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'] };
const REPEATS = 3;

/** For each configured writer: its current score, or why it has none. */
export function examStatus(writers, sittings, caseCount, env) {
  return writers.map((writer) => {
    const sat = sittings.find((sitting) => sitting.writer === writer);
    if (sat && sat.cases === caseCount) return { writer, sat, why: null, canRun: false };
    const missing = (KEYS[writer.split(':')[0]] ?? []).filter((key) => !env[key]);
    const old = sat ? `last sat on ${sat.date}, on ${sat.cases} of today's ${caseCount} cases` : 'never sat it';
    return { writer, sat: sat ?? null, why: missing.length ? `${old}; no ${missing.join(' or ')} in this shell` : `${old}; not run`, canRun: missing.length === 0 };
  });
}

/** A sitting from a scorecard.json, or null when no case got an answer: that is a broken run, not a score. */
export function sittingFrom(scorecard, writer, date) {
  const marks = scorecard.messagingExam ?? [];
  if (!marks.some((mark) => !mark.failures.includes('no_answer'))) return null;
  const cases = new Set(marks.map((mark) => mark.id)).size;
  return {
    writer: writer ?? scorecard.model,
    date,
    passed: marks.filter((mark) => mark.failures.length === 0).length,
    answers: marks.length,
    cases,
    repeats: Math.floor(marks.length / cases),
  };
}

function main(argv) {
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const file = path.join(here, 'messaging/exam/sittings.json');
  const caseCount = read(path.join(here, 'messaging/exam/cases.json')).length;
  const writers = read(path.join(here, '../src/lib/ai/model-pool.json')).candidates;
  const today = new Date().toISOString().slice(0, 10);
  let sittings = read(file);
  const record = (sitting) => {
    sittings = [...sittings.filter((entry) => entry.writer !== sitting.writer), sitting];
    writeFileSync(file, `${JSON.stringify(sittings, null, 2)}\n`);
  };

  const flag = argv.indexOf('--record');
  if (flag !== -1) {
    const sitting = sittingFrom(read(argv[flag + 1]), undefined, today);
    if (!sitting) {
      console.error('That scorecard holds no answered exam case. Nothing recorded.');
      process.exit(1);
    }
    record(sitting);
  }

  if (argv.includes('--run')) {
    for (const { writer } of examStatus(writers, sittings, caseCount, process.env).filter((row) => row.canRun)) {
      const label = `exam-${writer.replace(/[^\w.-]+/g, '-')}`;
      spawnSync(process.execPath, [path.join(here, 'run.mjs'), '--label', label, '--target', writer, '--sets', 'messaging_exam', '--repeats', String(REPEATS), '--pause', '20'], { stdio: 'inherit' });
      const card = path.join(here, 'results', label, 'scorecard.json');
      const sitting = existsSync(card) ? sittingFrom(read(card), writer, today) : null;
      if (sitting) record(sitting);
    }
  }

  console.log(`Messaging exam: ${caseCount} cases.`);
  console.log('code only: checked on every change by src/lib/messaging/__tests__/exam.test.ts');
  for (const { writer, sat, why } of examStatus(writers, sittings, caseCount, process.env)) {
    console.log(`${writer}: ${why ?? `${sat.passed}/${sat.answers} on ${sat.date}`}`);
  }
  // Writers recorded from elsewhere (a model on a runner or on this machine).
  for (const sat of sittings.filter((entry) => !writers.includes(entry.writer))) console.log(`${sat.writer}: ${sat.passed}/${sat.answers} on ${sat.date}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));

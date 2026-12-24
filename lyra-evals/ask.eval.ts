/** Scores saved Ask answers again. Started by ask.mjs, never by the normal test run, and it calls no model. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadAskCases } from '@/lib/ai/eval/ask-cases';
import { ASK_JUDGE_VERSION } from '@/lib/ai/eval/ask-judge';
import { askReport, readResults } from '@/lib/ai/eval/ask-report';
import { askLines, askRow } from '@/lib/ai/eval/ask-score';
import { CHAT_ANSWER } from '@/lib/ai/prompts/chat';

const files = (process.env.LYRA_ASK_RESULTS ?? '').split(',').filter(Boolean);
const out = process.env.LYRA_ASK_OUT ?? '';

describe.skipIf(!files.length || !out)('Ask scorecard', () => {
  it('is written from the results files', () => {
    const cases = loadAskCases();
    const results = files.map((file) => readResults(JSON.parse(readFileSync(file, 'utf8'))));
    const answers = results.flatMap((r) => r.answers);
    const rows = answers.flatMap((answer) => {
      const c = cases.find((x) => x.id === answer.case);
      return c ? [askRow(c, answer)] : [];
    });
    // A question is replaced when the app starts sending its source itself: an old run's answer to it cannot be marked now.
    if (rows.length < answers.length) console.log(`${answers.length - rows.length} of ${answers.length} saved answers are to questions no longer asked, and were left out.`);
    expect(rows.length).toBeGreaterThan(0);
    const saved = results.flatMap((r) => r.saved);
    const report = askReport(cases, rows, saved);
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, 'scorecard.json'), `${JSON.stringify({ commit: process.env.LYRA_ASK_COMMIT, promptVersion: CHAT_ANSWER.promptVersion, judgeVersion: ASK_JUDGE_VERSION, lines: askLines(rows), judgesOnSavedAnswers: saved, rows }, null, 1)}\n`);
    writeFileSync(join(out, 'scorecard.md'), report);
    console.log(report);
  });
});

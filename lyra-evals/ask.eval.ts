/**
 * Builds the Ask request files and scores what comes back. Started by ask.mjs, never by the normal test
 * run, and it calls no model: the requests are captured from the app's own free pool (ask-requests.ts).
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import MODEL_POOL from '@/lib/ai/model-pool.json';
import { ASK_GROUPS, loadAskCases } from '@/lib/ai/eval/ask-cases';
import { ASK_JUDGE_VERSION } from '@/lib/ai/eval/ask-judge';
import { altered, buildAskRequests, buildJudgeRequests, connectorScript, FREE_NEURONS_PER_DAY, NEURONS_PER_USD, nameOf, neuronEstimate, readAnswers, readVerdicts, type AskRequest } from '@/lib/ai/eval/ask-requests';
import { askReport } from '@/lib/ai/eval/ask-report';
import { askLines, askRow } from '@/lib/ai/eval/ask-score';
import { CHAT_ANSWER } from '@/lib/ai/prompts/chat';

const env = process.env;
const step = env.LYRA_ASK_STEP ?? '';
const out = env.LYRA_ASK_OUT ?? '';
const list = (value: string | undefined) => (value ?? '').split(',').filter(Boolean);
const read = (files: string[]) => files.map((file) => JSON.parse(readFileSync(file, 'utf8')) as unknown);

const groups = list(env.LYRA_ASK_GROUPS);
const targets = list(env.LYRA_ASK_TARGETS);
const cases = loadAskCases().filter((c) => !groups.length || groups.includes(c.group));
const batch = Math.max(1, Number(env.LYRA_ASK_BATCH ?? 19));

/** requests.json plus short scripts, each asking every model the same batch of questions, with what the run would use. */
function writeRequests(folder: string, requests: AskRequest[]) {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(join(folder, 'connector'), { recursive: true });
  writeFileSync(join(folder, 'requests.json'), `${JSON.stringify({ commit: env.LYRA_ASK_COMMIT, promptVersion: CHAT_ANSWER.promptVersion, judgeVersion: ASK_JUDGE_VERSION, requests }, null, 1)}\n`);
  const names = [...new Set(requests.map(nameOf))];
  const lines: string[] = [];
  for (let i = 0; i * batch < names.length; i += 1) {
    const part = requests.filter((r) => names.slice(i * batch, (i + 1) * batch).includes(nameOf(r)));
    const script = connectorScript(part);
    writeFileSync(join(folder, 'connector', `${i + 1}.js`), script);
    lines.push(`connector/${i + 1}.js: ${part.length} requests, ${Math.round(script.length / 1024)} KB, about ${neuronEstimate(part)} neurons`);
  }
  const total = neuronEstimate(requests);
  const each = [...new Set(requests.map((r) => r.target))].map((target) => `${target}: about ${neuronEstimate(requests.filter((r) => r.target === target))} neurons`);
  console.log(`${folder}\n${[...lines, ...each].join('\n')}\nIn all: ${requests.length} requests, about ${total} neurons (${FREE_NEURONS_PER_DAY} a day are free, shared with every reader; US$${(total / NEURONS_PER_USD).toFixed(2)} at list price).`);
}

describe.skipIf(!step || !out)('Ask evals without a key', () => {
  it(step || 'nothing to do', async () => {
    for (const group of groups) if (!(ASK_GROUPS as readonly string[]).includes(group)) throw new Error(`no such group: ${group}`);
    if (step === 'build') {
      const wanted = targets.length ? targets : MODEL_POOL.candidates.filter((t) => t.startsWith('cloudflare:'));
      for (const target of wanted) if (!MODEL_POOL.candidates.includes(target)) throw new Error(`not a reviewed free candidate: ${target}`);
      const done = new Set(readAnswers(read(list(env.LYRA_ASK_ANSWERS))).filter((a) => a.text !== null).map((a) => `${a.case} ${a.target}`));
      const left = (await buildAskRequests(cases, wanted)).filter((r) => !done.has(`${r.case} ${r.target}`));
      if (!left.length) throw new Error('every question has an answer already');
      writeRequests(join(out, 'answers'), left);
      return;
    }
    const answers = readAnswers(read(list(env.LYRA_ASK_ANSWERS)));
    const known = await buildAskRequests(loadAskCases(), [...new Set(answers.filter((a) => a.sum !== undefined).map((a) => a.target))]);
    const wrong = altered(answers, known);
    if (wrong.length) throw new Error(`these were not asked as built, so they are not scored. Either the script was changed on the way, or the prompt or the docs changed since: score from the commit named in requests.json. ${wrong.join('; ')}`);
    if (step === 'judge') {
      writeRequests(join(out, 'judge'), await buildJudgeRequests(cases, answers));
      return;
    }
    const verdicts = read(list(env.LYRA_ASK_VERDICTS)).flatMap(readVerdicts);
    const rows = answers.flatMap((answer) => {
      const c = cases.find((x) => x.id === answer.case);
      if (!c) return [];
      const graded = verdicts.find((v) => v.case === answer.case && v.writer === answer.target);
      return [graded ? { ...askRow(c, answer), judge: graded.verdict, judgeTarget: graded.judge } : askRow(c, answer)];
    });
    expect(rows.length).toBeGreaterThan(0);
    mkdirSync(out, { recursive: true });
    const saved = verdicts.filter((v) => v.writer === 'saved');
    writeFileSync(join(out, 'scorecard.json'), `${JSON.stringify({ commit: env.LYRA_ASK_COMMIT, promptVersion: CHAT_ANSWER.promptVersion, judgeVersion: ASK_JUDGE_VERSION, lines: askLines(rows), judgesOnSavedAnswers: saved, rows }, null, 1)}\n`);
    const report = askReport(cases, rows, saved);
    writeFileSync(join(out, 'scorecard.md'), report);
    console.log(report);
  }, 600_000);
});

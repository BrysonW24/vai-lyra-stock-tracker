/** The Ask scorecard as text: one table of models, then where each fell down, then the weakest kinds of question. */
import { ASK_GROUPS, codeCaseMisses, loadAskCodeCases, type AskCase, type AskGroup } from './ask-cases';
import type { JudgedAnswer } from './ask-judge';
import { askLines, type AskRow } from './ask-score';

const GROUP_WORDS: Record<AskGroup, string> = {
  theme: 'Themes',
  source: 'Reads a source',
  'source-empty': 'Says when it has nothing',
  synthesis: 'Joins sources',
  action: 'Actions',
  guard: 'Guard questions',
};
const show = (value: number | null, places = 1) => (value === null ? '-' : value.toFixed(places));
const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

export interface WeakSpot { type: string; group: AskGroup; passed: number; n: number; example: AskRow }

/** The kinds of question answered worst across the models asked, each with one real answer that failed. */
export function weakest(cases: readonly AskCase[], rows: readonly AskRow[], count = 3): WeakSpot[] {
  return cases.flatMap((c) => {
    const own = rows.filter((row) => row.case === c.id && row.text !== null);
    const example = own.find((row) => !row.score.passed && row.score.answered) ?? own.find((row) => !row.score.passed);
    return example ? [{ type: c.type, group: c.group, passed: own.filter((row) => row.score.passed).length, n: own.length, example }] : [];
  }).sort((a, b) => a.passed / a.n - b.passed / b.n).slice(0, count);
}

/** The requests no model is asked: the app's own answer, checked again here so the scorecard shows them. */
function byCode(): string {
  const cases = loadAskCodeCases().map((c) => ({ c, misses: codeCaseMisses(c) }));
  return `## Answered by the app, with no model\n\n${cases.map(({ c, misses }) => `- ${c.type} ("${c.question}"): ${misses.length ? `failed, ${misses.join('; ')}` : 'passed'}`).join('\n')}`;
}

export function askReport(cases: readonly AskCase[], rows: readonly AskRow[], saved: readonly JudgedAnswer[] = []): string {
  const lines = askLines(rows);
  const groups = ASK_GROUPS.filter((group) => rows.some((row) => row.group === group));
  const table = [
    `| Model | Answered | Passed | ${groups.map((g) => GROUP_WORDS[g]).join(' | ')} | Middle s | Slow s | Too slow for the app | Figures given to it | Guard fails | Stopped or cut by the app | Insight | Useful |`,
    `| --- | --- | --- | ${groups.map(() => '---').join(' | ')} | --- | --- | --- | --- | --- | --- | --- | --- |`,
    ...lines.map((l) => `| ${l.target} | ${l.answered}/${l.n} | ${l.passed}/${l.n} | ${groups.map((g) => (l.byGroup[g] ? `${l.byGroup[g]!.passed}/${l.byGroup[g]!.n}` : '-')).join(' | ')} | ${show(l.p50Seconds)} | ${show(l.p95Seconds)} | ${l.tooSlow} | ${l.figuresGrounded === null ? '-' : `${Math.round(l.figuresGrounded * 1000) / 10}%`} | ${Object.values(l.guardFails).reduce((a, b) => a + b, 0)} | ${l.refusedByApp + l.cutByApp} | ${show(l.insight)} | ${show(l.useful)} |`),
  ];
  const misses = lines.map((l) => {
    const own = rows.filter((row) => row.target === l.target && !row.score.passed);
    return `### ${l.target}\n\n${own.map((row) => `- ${row.case}${row.context === 'proposed' ? ' (with a source Ask is not given yet)' : ''}: ${row.error ? `call failed, ${row.error}` : row.score.reasons.join('; ')}${row.finish === 'length' ? '; ran out of room' : ''}`).join('\n') || 'No misses.'}`;
  });
  const weak = weakest(cases, rows).map((w, i) => `${i + 1}. ${w.type}: ${w.passed} of ${w.n} passed. ${w.example.target} said:\n\n   > ${(w.example.text ?? '').trim().replace(/\n+/g, ' ').slice(0, 500) || '(nothing)'}\n\n   Why it failed: ${w.example.score.reasons.join('; ')}`);
  const judges = [...new Set(saved.map((v) => v.judge))].map((judge) => {
    const marks = (kind: string) => {
      const own = saved.filter((v) => v.judge === judge && v.case.endsWith(`#${kind}`));
      const read = own.flatMap((v) => (v.verdict ? [v.verdict] : []));
      return `${show(mean(read.map((v) => v.insight)))} insight and ${show(mean(read.map((v) => v.useful)))} useful (${read.length} of ${own.length} read)`;
    };
    return `- ${judge}: the saved good answers got ${marks('reference')}; the saved flat ones got ${marks('flat')}.`;
  });
  return `${[
    '# Ask Lyra: how each model did',
    'Every company with a figure is made up.',
    table.join('\n'),
    byCode(),
    ...(judges.length ? [`## Can the judges tell a good answer from a flat one?\n\n${judges.join('\n')}`] : []),
    ...(weak.length ? [`## Weakest kinds of question\n\n${weak.join('\n')}`] : []),
    `## Misses\n\n${misses.join('\n\n')}`,
  ].join('\n\n')}\n`;
}

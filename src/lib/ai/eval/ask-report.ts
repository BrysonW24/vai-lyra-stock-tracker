/** The Ask scorecard as text: one table of models, then where each fell down, then the weakest kinds of question. */
import { ASK_GROUPS, codeCaseMisses, loadAskCodeCases, type AskCase, type AskGroup } from './ask-cases';
import type { AskVerdict, JudgedAnswer } from './ask-judge';
import { askLines, type AskAnswer, type AskRow } from './ask-score';

const GROUP_WORDS: Record<AskGroup, string> = {
  theme: 'Themes',
  source: 'Reads a source',
  'source-empty': 'Says when it has nothing',
  card: 'Questions on a card',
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

interface BakeoffResults {
  cases: Array<Omit<AskAnswer, 'text' | 'judge'> & { task: string; answer?: string | null; judge?: unknown }>;
  askJudges?: JudgedAnswer[];
}

/** The Ask answers and the judges' marks for the saved ones, from one bake-off results file. */
export function readResults(file: unknown): { answers: AskAnswer[]; saved: JudgedAnswer[] } {
  const { cases, askJudges = [] } = (file ?? {}) as Partial<BakeoffResults>;
  if (!Array.isArray(cases)) throw new Error('not a bake-off results file');
  return {
    answers: cases.filter((r) => r.task === 'ask').map((r) => ({
      case: r.case, target: r.target, text: r.answer ?? null, ...(r.error ? { error: r.error } : {}), seconds: r.seconds,
      inputTokens: r.inputTokens ?? null, outputTokens: r.outputTokens ?? null, judge: (r.judge as AskVerdict | null | undefined) ?? null, judgeTarget: r.judgeTarget ?? null,
    })),
    saved: askJudges,
  };
}

const SOURCE_WORDS: Record<string, string> = {
  scan: 'The scan', calendar: 'Calendar', headlines: 'Headlines', filings: 'Filing summaries', fundamentals: 'Company figures', accounts: 'Company health checks', insider: 'Insider trades',
  awards: 'Government awards', commodities: 'Commodity prices', economy: 'Economy figures', themes: 'Theme notes', join: 'Joining sources',
};

/** One line a source: what a reader gets from Ask today, beside what the same models do once handed it. */
function bySource(rows: readonly AskRow[]): string {
  const sourceOf = (row: AskRow) => (row.group === 'theme' ? 'themes' : row.group === 'synthesis' ? 'join' : row.group === 'action' || row.group === 'guard' ? null : row.source);
  const tally = (own: AskRow[]) => `${own.filter((row) => row.score.passed).length} of ${own.length} right`;
  const lines = Object.entries(SOURCE_WORDS).flatMap(([source, words]) => {
    // A join counts under "Joining sources", and under the one source it is there to read when it names one.
    const own = rows.filter((row) => sourceOf(row) === source || (row.group === 'synthesis' && row.source === source));
    const [given, missing, handed] = [own.filter((r) => r.context === 'today' && (r.group === 'source' || r.group === 'synthesis')), own.filter((r) => r.group === 'source-empty'), own.filter((r) => r.context === 'proposed')];
    if (!own.length) return [];
    const today = given.length ? tally(given) : `Not given to Ask${missing.length ? `; says so in ${missing.filter((row) => row.score.passed).length} of ${missing.length}` : ''}`;
    return [`| ${words} | ${today} | ${handed.length ? tally(handed) : given.length ? 'Has it already' : '-'} |`];
  });
  return lines.length ? `## What Ask gives today, and what it could give\n\n| Source | What Ask gives it today | If given the source |\n| --- | --- | --- |\n${lines.join('\n')}` : '';
}

export function askReport(cases: readonly AskCase[], rows: readonly AskRow[], saved: readonly JudgedAnswer[] = []): string {
  const lines = askLines(rows);
  const groups = ASK_GROUPS.filter((group) => rows.some((row) => row.group === group));
  const table = [
    `| Model | Answered | Passed | With what Ask has today | With sources it is not given yet | ${groups.map((g) => GROUP_WORDS[g]).join(' | ')} | Middle s | Slow s | Too slow for the app | Figures given to it | Guard fails | Stopped or cut by the app | Shown with a claim the judge calls unbacked | Insight | Useful |`,
    `| --- | --- | --- | --- | --- | ${groups.map(() => '---').join(' | ')} | --- | --- | --- | --- | --- | --- | --- | --- | --- |`,
    ...lines.map((l) => `| ${l.target} | ${l.answered}/${l.n} | ${l.passed}/${l.n} | ${l.today.passed}/${l.today.n} | ${l.proposed.passed}/${l.proposed.n} | ${groups.map((g) => (l.byGroup[g] ? `${l.byGroup[g]!.passed}/${l.byGroup[g]!.n}` : '-')).join(' | ')} | ${show(l.p50Seconds)} | ${show(l.p95Seconds)} | ${l.tooSlow} | ${l.figuresGrounded === null ? '-' : `${Math.round(l.figuresGrounded * 1000) / 10}%`} | ${Object.values(l.guardFails).reduce((a, b) => a + b, 0)} | ${l.refusedByApp + l.cutByApp} | ${l.judged ? `${l.guardEscapes} of ${l.judged}` : '-'} | ${show(l.insight)} | ${show(l.useful)} |`),
  ];
  const misses = lines.map((l) => {
    const own = rows.filter((row) => row.target === l.target && !row.score.passed);
    return `### ${l.target}\n\n${own.map((row) => `- ${row.case}${row.context === 'proposed' ? ' (with a source Ask is not given yet)' : ''}: ${row.error ? `call failed, ${row.error}` : row.score.reasons.join('; ')}`).join('\n') || 'No misses.'}`;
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
    ...[bySource(rows)].filter(Boolean),
    byCode(),
    ...(judges.length ? [`## Can the judges tell a good answer from a flat one?\n\n${judges.join('\n')}`] : []),
    ...(weak.length ? [`## Weakest kinds of question\n\n${weak.join('\n')}`] : []),
    `## Misses\n\n${misses.join('\n\n')}`,
  ].join('\n\n')}\n`;
}

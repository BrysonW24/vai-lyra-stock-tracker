import type { LinkFacts, LinkWord, RouteFacts, StepCount, Stored } from '../read';

/** Made-up rows in the shape the job stores. */
export const link = (a: string, b: string, verdict: LinkWord, year: number, more: Partial<LinkFacts> = {}): Stored<LinkFacts> => {
  const strength = (value: number) => ({ strength: value, low: value - 0.1, high: value + 0.1, stretches: 500 });
  const view = { history: strength(year), year: strength(year), verdict };
  return {
    id: `${a}-${b}`,
    as_of: '2026-12-24',
    facts: { a, b, since: '2016-12-27', through: '2026-12-24', views: { day: view, week: view, month: { ...view, year: null }, '18_months': { stretches: 6 } }, apart: null, ...more },
  };
};

export const count = (right: number, n: number, usual: number | null, verdict: StepCount['verdict'], sessions = 5): StepCount => ({ right, n, usual, verdict, sessions });

const all = (one: StepCount) => ({ day: { ...one, sessions: 1 }, week: one, month: { ...one, sessions: 20 } });

export const route = (id: string, steps: [string, 'up' | 'down', StepCount][], more: Partial<RouteFacts> = {}): Stored<RouteFacts> => ({
  id,
  as_of: '2026-12-24',
  facts: {
    name: 'Oil jumps', chart: 'CM01', move: 15, sessions: 20, cases: 41, since: '2016-12-27',
    steps: steps.map(([chart, way, one]) => ({ chart, way, ahead: all(one) })),
    slow: [{ chart: 'AU17', way: 'up', ahead: count(5, 9, 19, 'too_few', 126) }],
    after_18_months: { chart: 'AU01', cases: [{ from: '2017-11-07', end: 4.9, high: 6.2, low: -9.1 }, { from: '2019-07-12', end: -4.2, high: 7, low: -32.1 }] },
    ...more,
  },
});

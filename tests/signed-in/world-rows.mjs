/**
 * Made-up rows for The world today, for the stand-in database: one full weekday run over the real chart list
 * (lyra-harness/indicators.json). No figure here is real. It is a busy day on purpose: every chart with a longer name
 * turned, so the pictures show whether a name fits. Two charts are late and one is stuck.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { charts } = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../lyra-harness/indicators.json'), 'utf8'));
const DAY = 86_400_000;
const EVENTS = [
  ['monthly_trend_up', 'up'], ['monthly_trend_down', 'down'], ['weekly_trend_up', 'up'], ['weekly_trend_down', 'down'], ['daily_trend_up', 'up'], ['daily_trend_down', 'down'],
  ['crossed_above_200d', 'up'], ['crossed_below_200d', 'down'], ['crossed_above_50d', 'up'], ['crossed_below_50d', 'down'], ['new_52w_high', 'up'], ['new_52w_low', 'down'],
];
const TRENDS = ['up', 'up', 'flat', 'down', 'up', 'down', 'flat'];
const LEVELS = { yield: 3.2, rate: 3.6, curve: 0.4, spread: 0.9, breadth: 42, fx: 1.2, ratio: 1.8 };
const RECORDS = [
  { n: 44, right: 26, rate: 59, usual: 60, verdict: 'no_better_than_usual' },
  { n: 17, right: 12, rate: 71, usual: 58, verdict: 'too_few_cases' },
  { n: 61, right: 29, rate: 48, usual: 57, verdict: 'no_better_than_usual' },
];

/** Each theme's last three weeks against the index, made up: [points ahead over a month, points gained this week], oldest first. */
const THEMES = {
  'quantum-computing': [[5, 1], [8, 3], [12, 4], [18, 6.4]], 'defence-drones': [[16, 6], [16, 5.8], [17, 3], [19, 0.8]], 'power-grid': [[0, 1], [1, 2], [2.5, 3.2], [6, 4]],
  semiconductors: [[13, 1], [12, -2], [10, -4], [7, -5.2]], 'agi-infrastructure': [[20, 2], [18, -1], [16, -3.6], [13, -6]], cybersecurity: [[-14, -4], [-12, -2], [-10, 1.6], [-7, 4.8]],
  'robotics-automation': [[-5, 0], [-4, 1], [-3, 2], [-2, 2.8]], 'critical-minerals': [[-4, -2], [-6, -3], [-8, -4], [-10, -4.4]], 'space-economy': [[-10, -3], [-14, -4], [-17, -6], [-20, -7.2]],
  'nuclear-uranium': [[-6, -6], [-8, -7], [-12, -6], [-15, -3]], 'fusion-energy': [],
};
/** A year of closes: every session of the last month, one a week before it. */
function heldDays(at) {
  const sessions = [];
  for (let back = 0; sessions.length < 252; back += 1) if (![0, 6].includes(new Date(at - back * DAY).getUTCDay())) sessions.push(back);
  return sessions.filter((_, i) => i < 21 || i % 5 === 0).reverse().map((back) => {
    const above = Math.round(back < 28 ? 77 - (28 - back) * 0.68 : 60 + 17 * Math.sin((back + 6) / 34) + (back % 4));
    return [new Date(at - back * DAY).toISOString().slice(0, 10), above, 99];
  });
}

/** The newest weekday whose run, late in the US evening, was before `now`. */
function lastRun(now) {
  let at = Date.parse(`${new Date(now).toISOString().slice(0, 10)}T21:12:00Z`);
  while (at > now || [0, 6].includes(new Date(at).getUTCDay())) at -= DAY;
  return at;
}

export function worldRows(now) {
  const at = lastRun(now);
  const day = (ago) => new Date(at - ago * DAY).toISOString().slice(0, 10);
  const part = (name, score, measure, unit, from) => ({ part: name, score, measure, unit, as_of: day(0), source: 'Yahoo Finance', from, why: null });
  const mood = {
    as_of: day(0), reading: 44, parts_used: 5, parts_total: 5,
    parts: [
      part('trend', 31.4, 1.2, 'percent', ['SPY']), part('calm', 62.6, 11.8, 'percent', ['SPY']), part('spread', 47.5, 54.5, 'percent', ['XLK', 'XLF']),
      part('shares_or_bonds', 55.1, 0.9, 'points', ['SPY', 'IEF']), part('appetite', 23.2, -0.4, 'points', ['HYG', 'IEF']),
    ],
  };
  const late = charts.filter(({ kind, source }) => source === 'rba' && kind === 'yield').slice(0, 2);
  const stuck = charts.find(({ kind }) => kind === 'crypto');
  const notCurrent = new Map([...late.map((chart) => [chart, 'behind']), [stuck, 'not_updating']]);
  let turns = 0;
  const rows = charts.map((chart, i) => {
    const current = !notCurrent.has(chart);
    const long = (chart.alone ?? chart.short ?? chart.name).length > 8;
    const turn = current && long ? turns++ : null;
    const swing = (((i * 37) % 90) - 45) / 10;
    const points = chart.unit === 'points';
    return {
      chart_id: chart.id, as_of: day(late.includes(chart) ? 8 : 0), close: LEVELS[chart.kind] ?? (points ? 0.4 : 90 + ((i * 53) % 700)), unit: chart.unit,
      trend_d: TRENDS[i % 7], trend_w: TRENDS[(i * 3 + 1) % 7], trend_m: TRENDS[(i * 5 + 2) % 7],
      vs50: swing < 0 ? 'below' : 'above', vs200: i % 3 ? 'above' : 'below', gap50: swing / (points ? 20 : 1), gap200: (i % 3 ? 6.4 : -3.1) / (points ? 20 : 1), from_high: -((i * 7) % 24) / (points ? 20 : 1),
      chg20: (long ? swing * 3 : swing) / (points ? 20 : 1),
      divergence: null, changed_today: turn === null ? [] : [{ event: EVENTS[turn % 12][0], dir: EVENTS[turn % 12][1], record: RECORDS[turn % 3] }],
      stale: null, held_as_roll: false, written_at: new Date(at - (late.includes(chart) ? 8 : 0) * DAY).toISOString(),
    };
  });
  const apart = rows.filter(({ chart_id, chg20 }) => chg20 !== 0 && charts.find(({ id }) => id === chart_id).unit === 'percent');
  const rose = apart.find(({ chg20 }) => chg20 > 8);
  const fell = apart.find(({ chg20 }) => chg20 < -8);
  rose.divergence = { with: fell.chart_id, corr: 0.7, z: 1.9, pair_z: -1.8, diverging: true };
  return {
    indicator_days: rows,
    // `mood` is Market mood as the same run stores it. This database answers whole rows whatever columns are asked for,
    // so the names the app's reads give its parts (mood, day, reading) are here beside it.
    indicator_summaries: [{
      mood, day: mood.as_of, reading: mood.reading,
      as_of: day(0), charts: charts.length, current: charts.length - notCurrent.size, compiled_at: new Date(at + 5_000).toISOString(),
      summary: { mood, enough_for_a_read: true, not_current: [...notCurrent].map(([{ name }, why]) => ({ chart: name, why })),
        holding_up: { as_of: day(0), names: 99, average: 50, days: heldDays(at) },
        themes_against_index: { as_of: day(0), index: '^GSPC', month: 21, week: 5, themes: Object.entries(THEMES).map(([theme, points]) => ({
          theme, companies: 12, counted: points.length ? 12 : 2, points: points.map(([ahead, week], i) => ({ on: day((points.length - 1 - i) * 7), ahead, week })),
        })) } },
    }],
  };
}

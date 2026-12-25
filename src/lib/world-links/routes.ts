/** What "If this, then what" shows, from the stored rows. Server only: it reads the registry and the list of routes. */
import connections from '../../../lyra-harness/connections.json';
import { CHARTS, publishers, type ChartEntry } from '@/lib/world-today/registry';
import { shortName } from './links';
import type { RouteFacts, StepCount, Stored, View } from './read';
import { ENOUGH, NOT_READ, VIEWS, monthLabel } from './words';

export const ROUTES = connections.routes.map(({ id, name }) => ({ id, name }));
export const ROUTE_IDS = ROUTES.map(({ id }) => id);

/** "If oil jumps", "If US yields jump". */
export const routeTitle = (name: string) => `If ${/^[A-Z]{2}/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1)}`;

export type Kind = 'commodity' | 'currency' | 'shares' | 'rates' | 'bank';

const KINDS: Record<string, Kind> = { commodities: 'commodity', currencies: 'currency', bonds_rates: 'rates' };
/** A central bank's own rate is its own kind; an Australian yield or dollar sits with the others of its kind. */
function kindOf(chart: ChartEntry): Kind {
  if (chart.kind === 'rate') return 'bank';
  if (chart.kind === 'yield') return 'rates';
  return KINDS[chart.class] ?? (chart.kind === 'fx' ? 'currency' : 'shares');
}

export interface Counted {
  /** `unread`: a chart was not read in this run, so nothing is counted. */
  verdict: StepCount['verdict'] | 'unread';
  right: number;
  n: number;
  usual: number;
  /** "5 days", "6 months". */
  span: string;
}

export interface Step {
  chart: string;
  name: string;
  kind: Kind;
  way: 'up' | 'down';
  ahead: Record<View, Counted>;
}

export interface Route {
  id: string;
  name: string;
  title: string;
  chart: string;
  chartName: string;
  kind: Kind;
  /** "Oil up 15% in 20 days", and "20 times since Dec 2016" under it. */
  trigger: string;
  times: string;
  steps: Step[];
  /** Past cases behind each tab: the most any step has, so a tab is never called enough on the strength of the trigger alone. Null: no step was read. */
  cases: Record<View, number | null>;
  /** `unread`: the chart that did not arrive, so its cases are not known. */
  long: { name: string; unread: string | null; cases: { from: string; end: number; high: number; low: number }[] };
}

const span = (sessions: number) => (sessions === 1 ? '1 day' : sessions < 100 ? `${sessions} days` : `${Math.round(sessions / 21)} months`);

const counted = (count: StepCount): Counted => ({
  // Under the floor nothing is claimed, whatever a stored row says.
  verdict: count.missing || count.usual === null ? 'unread' : count.n < ENOUGH ? 'too_few' : count.verdict,
  right: count.right,
  n: count.n,
  usual: count.usual ?? 0,
  span: span(count.sessions),
});

export function routesOf(rows: Stored<RouteFacts>[], charts: ChartEntry[] = CHARTS): { routes: Route[]; publishers: string } {
  const by = new Map(charts.map((chart) => [chart.id, chart]));
  const used = new Set<ChartEntry>();
  const get = (id: string) => {
    const chart = by.get(id) ?? null;
    if (chart) used.add(chart);
    return chart;
  };
  const routes = rows.flatMap(({ id, facts }): Route[] => {
    const cause = get(facts.chart);
    const last = get(facts.after_18_months.chart);
    if (!cause || !last) return [];
    const step = (one: { chart: string; way: 'up' | 'down' }, ahead: Record<View, Counted>): Step[] => {
      const chart = get(one.chart);
      return chart ? [{ chart: chart.id, name: shortName(chart), kind: kindOf(chart), way: one.way, ahead }] : [];
    };
    const each = (pick: (view: View) => StepCount) => Object.fromEntries(VIEWS.map((view) => [view, counted(pick(view))])) as Record<View, Counted>;
    const quick = facts.steps.flatMap((one) => step(one, each((view) => one.ahead[view])));
    const most = (view: View) => {
      const read = quick.flatMap(({ ahead }) => (ahead[view].verdict === 'unread' ? [] : [ahead[view].n]));
      return read.length ? Math.max(...read) : null;
    };
    const size = cause.unit === 'percent' ? `${Math.abs(facts.move)}%` : `${Math.abs(facts.move)} points`;
    return [{
      id,
      name: facts.name,
      title: routeTitle(facts.name),
      chart: cause.id,
      chartName: shortName(cause),
      kind: kindOf(cause),
      trigger: `${shortName(cause)} ${facts.move > 0 ? 'up' : 'down'} ${size} in ${facts.sessions} days`,
      times: facts.since === null ? NOT_READ : `${facts.cases} ${facts.cases === 1 ? 'time' : 'times'} since ${monthLabel(facts.since)}`,
      // A slow step looks one fixed way ahead, so it reads the same under every tab.
      steps: [...quick, ...facts.slow.flatMap((one) => step(one, each(() => one.ahead)))],
      cases: Object.fromEntries(VIEWS.map((view) => [view, most(view)])) as Route['cases'],
      long: { name: shortName(last), unread: facts.since === null ? shortName(cause) : facts.after_18_months.missing ? shortName(last) : null, cases: facts.after_18_months.cases },
    }];
  });
  return { routes, publishers: publishers([...used]) };
}

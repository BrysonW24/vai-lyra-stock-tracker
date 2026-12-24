/**
 * The daily read of every ABS series (.github/workflows/economy-figures.yml, through POST /api/ingestion/economy), so a
 * page opens with stored figures and does not wait on the ABS. A read that fails, or that brings only a part of the
 * series, changes nothing: the last copy stays, for up to 120 days from the day it was read. Counts only.
 */
import { fetchAbsSeries } from './abs';
import { absSwitchedOff, newerDueSince } from './release-dates';
import { CONTEXT_SERIES, ECONOMY_SERIES, type AbsSeriesSpec } from './series';
import { loadKept, loadStandIn, sourceOf, storeDaily, type EconomySnapshotOptions } from './snapshot';

export interface EconomyRefresh {
  /** ABS series Lyra shows a figure from. */
  series: number;
  /** Read from the ABS just now and stored. */
  read: number;
  /** Not read, and an earlier copy is still held. */
  held: number;
  /** Figures with no ABS copy at all that the RBA's tables stand in for. */
  throughRba: number;
  /** The ABS is inside the shutdown it announced, so reading nothing is expected. */
  switchedOff: boolean;
}

const ABS_DEFS = [...ECONOMY_SERIES, ...CONTEXT_SERIES].filter((def) => def.source.agency === 'ABS');

interface AbsRequest {
  spec: AbsSeriesSpec;
  /** The figure it is behind. */
  id: string;
}

/** Every ABS request behind the figures, each once. */
function absRequests(): AbsRequest[] {
  const requests = ABS_DEFS.flatMap((def) => [def.source, def.levels].flatMap((spec) => (spec?.agency === 'ABS' ? [{ spec, id: def.id }] : [])));
  return [...new Map(requests.map((request) => [sourceOf(request.spec), request])).values()];
}

const DAY_MS = 24 * 60 * 60 * 1000;

export async function refreshAbsFigures(options: Pick<EconomySnapshotOptions, 'fetchImpl' | 'sleep'> = {}): Promise<EconomyRefresh> {
  const now = new Date();
  const switchedOff = absSwitchedOff(now);
  const requests = absRequests();
  const stored = new Set<string>();
  const readOne = async ({ spec, id }: AbsRequest) => {
    const observations = await fetchAbsSeries(spec, { ...options, ...(switchedOff ? { maxAttempts: 1 } : {}) });
    const releaseDay = newerDueSince(id, new Date(now.getTime() - DAY_MS), now) !== null;
    if (await storeDaily(sourceOf(spec), observations, releaseDay)) stored.add(sourceOf(spec));
    return observations.length > 0;
  };

  // One request at a time until one answers, from three different datasets. When none does, the ABS is down: ask no more.
  const probes = [...new Map(requests.map((request) => [request.spec.dataflow, request])).values()].slice(0, 3);
  const asked = new Set<AbsRequest>();
  let up = false;
  for (const probe of probes) {
    asked.add(probe);
    up = await readOne(probe);
    if (up) break;
  }
  if (up) await Promise.all(requests.filter((request) => !asked.has(request)).map(readOne));

  const missed = requests.map(({ spec }) => sourceOf(spec)).filter((source) => !stored.has(source));
  const copies = await Promise.all(missed.map(async (source) => ((await loadKept(source)) ? source : null)));
  const held = new Set(copies.filter((source) => source !== null));
  const bare = ABS_DEFS.filter((def) => !stored.has(sourceOf(def.source)) && !held.has(sourceOf(def.source)));
  const throughRba = (await Promise.all(bare.map((def) => loadStandIn(def.id, options)))).filter(Boolean).length;
  return { series: requests.length, read: stored.size, held: held.size, throughRba, switchedOff };
}

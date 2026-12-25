/**
 * The map as it stands when the page opens. SERVER-ONLY: it reads the app's switches and three stored
 * times. A switch that is off turns its part to "Built, switched off", and a time that cannot be read is
 * said as "couldn't check", never guessed.
 */
import components from '@/lib/ai/ai-components.json';
import { AI_COMPANIES } from '@/lib/ai/companies';
import { DEFAULT_POOL, parsePool, poolTargets } from '@/lib/ai/free-pool';
import { readConfig } from '@/lib/ai/langfuse/transport';
import { CAN_DO, MODEL_NAMES, PARTS, type Group, type Item, type LiveId, type SwitchId } from '@/lib/ai/system-map/parts';
import { APP_JOBS, COMING_JOBS, NIGHT_JOBS, type Job } from '@/lib/ai/system-map/limits';
import { ROUTES, type Route } from '@/lib/ai/system-map/routes';
import { readLatestBriefing } from '@/lib/briefing-live';
import { cuesOn } from '@/lib/circle/cues';
import { noticingOn } from '@/lib/circle/learning';
import { readScannerHealth } from '@/app/api/health/scanner';
import { writtenDay } from '@/lib/local-day';
import { accountReadsOn } from '@/lib/preferences/market-reads';
import { latestReadForPage } from '@/lib/updates/last-read';
import { updatesAvailable } from '@/lib/updates/store';

const SWITCHES: Record<SwitchId, () => boolean> = {
  accountReads: accountReadsOn,
  cues: cuesOn,
  interests: noticingOn,
  traces: () => readConfig(process.env).config !== null,
};

const settled = (item: Item): Item => (item.switch && !SWITCHES[item.switch]() ? { ...item, state: 'off' } : item);

const PLACE = ['Asked first in the app.', 'Asked second.', 'Asked third.', 'Asked fourth.'];

/** The free models in the order the app asks them; one it holds no key for is off. */
export function modelItems(): Item[] {
  const inUse = poolTargets().map((target) => `${target.provider}:${target.model}`);
  return parsePool(process.env.LYRA_FREE_POOL?.trim() || DEFAULT_POOL).map((target) => {
    const known = MODEL_NAMES[target.model];
    const short = target.model.split('/').at(-1) ?? target.model;
    const at = inUse.indexOf(`${target.provider}:${target.model}`);
    const today = [known?.line ?? 'A free and open model.'];
    if (at >= 0) today.push(PLACE[at] ?? 'Asked after the others.');
    return {
      id: known?.id ?? short.replace(/[^a-z0-9]+/gi, '-').toLowerCase(),
      name: known?.name ?? short,
      state: at >= 0 ? ('working' as const) : ('off' as const),
      today,
      by: AI_COMPANIES[target.provider].name,
    };
  });
}

export function partsNow(): Group[] {
  return PARTS.map((group) => ({ ...group, items: [...(group.id === 'models' ? modelItems() : []), ...group.items.map(settled)] }));
}

export function canDoNow(): Group[] {
  return CAN_DO.map((group) => ({ ...group, items: group.items.map(settled) }));
}

/** The routes, with the models in use, in their live order, at the head of "When a model fails". */
export function routesNow(): Route[] {
  const models = modelItems().filter((item) => item.state === 'working');
  return ROUTES.map((route) =>
    route.id === 'model-fails'
      ? { ...route, steps: [...models.map((item, at) => ({ kind: 'model' as const, title: item.name, line: at ? 'If the one before is busy' : 'Asked first', by: item.by })), ...route.steps] }
      : route,
  );
}

/** Every job a model does, with the models each asks today, and how many of them run on free, open models. */
export function jobsNow(): { app: Job[]; night: Job[]; coming: Job[]; free: number; all: number } {
  const order = modelItems().filter((item) => item.state === 'working').map((item) => item.id);
  const every = Object.values(components.components);
  return { app: APP_JOBS.map((job) => ({ ...job, order, state: 'working' })), night: NIGHT_JOBS, coming: COMING_JOBS.map((job) => ({ ...job, order: [], state: 'planned' })), free: every.filter((one) => one.mode === 'open').length, all: every.length };
}

/** "9:41pm, 14 Dec" in Sydney. */
function sydney(iso: string): string {
  const at = new Date(iso);
  const time = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', minute: '2-digit', hour12: true }).format(at).replace(/\s/g, '').toLowerCase();
  return `${time}, ${new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'short' }).format(at)}`;
}

const COULD_NOT = "Couldn't check just now";
const NONE_YET = 'None written yet';
const WAIT_MS = 3_000;

const READS: Record<LiveId, { name: string; read: () => Promise<string> }> = {
  scan: {
    name: 'Last scan finished',
    read: async () => {
      const scan = await readScannerHealth();
      if (scan.status === 'sample') return 'No live scan here, sample data only';
      return scan.completedAt ? `${sydney(scan.completedAt)}, Sydney time` : COULD_NOT;
    },
  },
  marketRead: {
    name: 'Last one written',
    read: async () => {
      if (!updatesAvailable()) return COULD_NOT;
      const latest = await latestReadForPage();
      if (latest.failed) return COULD_NOT;
      return latest.read ? `${sydney(latest.read.publishedAt)}, Sydney time` : NONE_YET;
    },
  },
  eveningNews: {
    name: 'Last one written',
    read: async () => {
      if (!updatesAvailable()) return COULD_NOT;
      const latest = await readLatestBriefing();
      if (latest.status === 'failed') return COULD_NOT;
      return latest.status === 'stored' ? writtenDay(latest.briefing.date) : NONE_YET;
    },
  },
};

/** One stored time for a part, or that it couldn't be checked. A slow store counts as one that did not answer. */
export async function liveFact(id: LiveId): Promise<{ name: string; value: string }> {
  const { name, read } = READS[id];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<string>((resolve) => { timer = setTimeout(() => resolve(COULD_NOT), WAIT_MS); });
  const value = await Promise.race([read().catch(() => COULD_NOT), late]);
  clearTimeout(timer);
  return { name, value };
}

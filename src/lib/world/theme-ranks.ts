/**
 * Where each theme ranks this week against last week, from the recorded closes (world_sessions), so
 * "new in the top five" is a fact and not an impression.
 *
 * "This week" is each company's last five sessions; "last week" is the five before those. Both ranks are
 * worked from the SAME companies, so a theme cannot move because a name joined or dropped out. A name
 * needs both windows and a close within four days of the newest one; a theme needs three such names.
 */
import { WORLD_INSTRUMENTS, WORLD_THEMES, type WorldInstrument } from './instruments';
import { readThemeSessions, type StoredSeries } from './stored';

export const TOP_THEMES = 5;
const MIN_NAMES = 3;
const STALE_DAYS = 4;
const DAY_MS = 86_400_000;

export interface ThemeRank {
  theme: string;
  label: string;
  /** 1 is the strongest average over the last five sessions. */
  rankNow: number;
  rankWeekAgo: number;
  newInTopFive: boolean;
  /** Average five-session change now, in percent. */
  avg5d: number;
  /** Companies counted. */
  count: number;
  /** Of those, how many are lower than five sessions ago. */
  down5d: number;
}

export type ThemeRanks =
  | {
      status: 'ok';
      /** The newest recorded close in any market. */
      asOf: string;
      /** The newest recorded close among the US companies, which the US figures run to. Markets that close earlier in the day are recorded first, so this can be a session behind `asOf`. */
      usAsOf: string | null;
      themes: ThemeRank[];
      /** The newest closes did not load: these are from the last good read. */
      old?: true;
    }
  | { status: 'unavailable' };

const pct = (now: number, then: number) => (now / then - 1) * 100;
const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

export function rankThemes(
  stored: ReadonlyMap<string, StoredSeries>,
  instruments: readonly WorldInstrument[] = WORLD_INSTRUMENTS,
): ThemeRanks {
  const companies = instruments.filter((i) => i.kind === 'stock' && i.themes?.length);
  const latest = companies.map((i) => stored.get(i.symbol)?.latest ?? '').sort().pop();
  if (!latest) return { status: 'unavailable' };
  const oldest = new Date(Date.parse(`${latest}T12:00:00Z`) - STALE_DAYS * DAY_MS).toISOString().slice(0, 10);
  const changes = companies.flatMap((instrument) => {
    const series = stored.get(instrument.symbol);
    const closes = series?.bars.closes ?? [];
    if (!series || series.latest < oldest || closes.length < 11 || closes.slice(-11).some((c) => !(c > 0))) return [];
    const at = (back: number) => closes[closes.length - 1 - back]!;
    return [{ themes: instrument.themes!, now: pct(at(0), at(5)), before: pct(at(5), at(10)) }];
  });
  const themes = Object.entries(WORLD_THEMES).flatMap(([theme, label]) => {
    const names = changes.filter((c) => c.themes.includes(theme));
    return names.length < MIN_NAMES ? [] : [{ theme, label, count: names.length, down: names.filter((n) => n.now < 0).length, now: mean(names.map((n) => n.now)), before: mean(names.map((n) => n.before)) }];
  });
  if (!themes.length) return { status: 'unavailable' };
  const rank = (by: 'now' | 'before') => new Map([...themes].sort((a, b) => b[by] - a[by] || a.theme.localeCompare(b.theme)).map((t, i) => [t.theme, i + 1]));
  const now = rank('now');
  const before = rank('before');
  return {
    status: 'ok',
    asOf: latest,
    usAsOf: companies.filter((i) => i.region === 'us').map((i) => stored.get(i.symbol)?.latest ?? '').sort().pop() || null,
    themes: themes
      .map((t) => ({
        theme: t.theme,
        label: t.label,
        rankNow: now.get(t.theme)!,
        rankWeekAgo: before.get(t.theme)!,
        newInTopFive: now.get(t.theme)! <= TOP_THEMES && before.get(t.theme)! > TOP_THEMES,
        avg5d: Math.round(t.now * 10) / 10,
        count: t.count,
        down5d: t.down,
      }))
      .sort((a, b) => a.rankNow - b.rankNow),
  };
}

/** For Home. When the newest closes do not load, the ranks of the last good read marked `old`, if this server has one. */
export async function readThemeRanksOrLast(nowMs: number = Date.now()): Promise<ThemeRanks> {
  const read = await readThemeSessions(nowMs);
  if (read.status === 'failed') return { status: 'unavailable' };
  const ranks = rankThemes(read.value);
  return ranks.status === 'ok' && read.status === 'old' ? { ...ranks, old: true } : ranks;
}

/** For the messages, which have no room to say a figure is old. Closes that cannot be read are `unavailable`, never "nothing changed". */
export async function readThemeRanks(nowMs: number = Date.now()): Promise<ThemeRanks> {
  const ranks = await readThemeRanksOrLast(nowMs);
  return ranks.status === 'ok' && ranks.old ? { status: 'unavailable' } : ranks;
}

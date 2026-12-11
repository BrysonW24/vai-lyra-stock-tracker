import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { StoryCrossover } from './build-facts';

const FAMILY = new Set(['filings', 'insider', 'institutions', 'awards', 'tape', 'market_events', 'news']);
const WINDOW_CALENDAR_DAYS = 14; // workers/crossover/main.py: WINDOW_DAYS
const MAX_ROWS = 100;

export type CrossoverRead =
  | { status: 'available'; crossovers: StoryCrossover[] }
  | { status: 'unconfigured' | 'unavailable' | 'incomplete'; crossovers: [] };

function sourced(url: string, readAt: string): boolean {
  try { return new URL(url).protocol === 'https:' && Number.isFinite(Date.parse(readAt)); }
  catch { return false; }
}

/** Map migration 101's stored family shape to the existing sourced story fact contract. */
export function crossoverForStory(value: unknown): StoryCrossover | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if ((row.kind !== 'symbol' && row.kind !== 'theme') || typeof row.subject !== 'string' || !row.subject.trim()) return null;
  if (typeof row.window_end !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.window_end)) return null;
  if (!Number.isInteger(row.k) || (row.k as number) < 2 || !Array.isArray(row.families)) return null;
  const families: StoryCrossover['families'] = [];
  for (const value of row.families) {
    if (!value || typeof value !== 'object') return null;
    const family = value as Record<string, unknown>;
    if (typeof family.family !== 'string' || !FAMILY.has(family.family) || typeof family.text !== 'string' || !Array.isArray(family.sources)) return null;
    const sources: StoryCrossover['families'][number]['sources'] = [];
    for (const value of family.sources) {
      if (!value || typeof value !== 'object') return null;
      const source = value as Record<string, unknown>;
      if (typeof source.name !== 'string' || !source.name.trim() || typeof source.url !== 'string' || typeof source.read_at !== 'string') return null;
      if (!sourced(source.url, source.read_at)) return null;
      sources.push({ name: source.name, url: source.url, readAt: source.read_at });
    }
    if (sources.length === 0) return null;
    families.push({ family: family.family as StoryCrossover['families'][number]['family'], reading: family.text, sources });
  }
  if (families.length !== row.k || new Set(families.map((family) => family.family)).size !== row.k) return null;
  return {
    subject: { kind: row.kind, id: row.subject },
    windowEnd: row.window_end,
    windowCalendarDays: WINDOW_CALENDAR_DAYS,
    k: row.k as number,
    families,
  };
}

/** A successful empty table is a known zero; a failed or malformed read stays unavailable. */
export async function readCrossovers(): Promise<CrossoverRead> {
  try {
    const client = await createSupabaseServerClient();
    if (!client) return { status: 'unconfigured', crossovers: [] };
    const { data, error } = await client.from('crossover_signals')
      .select('kind,subject,window_end,k,families')
      .order('k', { ascending: false })
      .order('intensity', { ascending: false })
      .order('id')
      .limit(MAX_ROWS);
    if (error || !data) return { status: 'unavailable', crossovers: [] };
    if (data.length === MAX_ROWS) return { status: 'incomplete', crossovers: [] };
    const crossovers = data.map(crossoverForStory);
    if (crossovers.some((row) => row === null)) return { status: 'incomplete', crossovers: [] };
    return { status: 'available', crossovers: crossovers as StoryCrossover[] };
  } catch {
    return { status: 'unavailable', crossovers: [] };
  }
}

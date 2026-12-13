/**
 * The switch for who answers each AI component: src/lib/ai/ai-components.json, read here.
 *
 * Every component defaults to open models. A component moves to `paid` (a key Lyra pays for may
 * answer an entitled reader) or `byok` (only the reader's own key) by changing its `mode` in that
 * file, and only to a mode its `allows` lists. Anything else in the file - a mode it does not allow,
 * a misspelt mode - is read as `open`, so a bad edit can never start paying for calls.
 *
 * resolveAiCredentials() (credentials.ts) is where the mode takes effect: every route names its
 * component when it resolves a key.
 */
import file from '@/lib/ai/ai-components.json';

export const AI_MODES = ['open', 'paid', 'byok'] as const;
export type AiMode = (typeof AI_MODES)[number];

export type AiComponentId = keyof typeof file.components;

export interface AiComponentEntry {
  runs: 'app' | 'worker';
  mode: AiMode;
  allows: readonly AiMode[];
  what: string;
}

const isMode = (value: unknown): value is AiMode => typeof value === 'string' && (AI_MODES as readonly string[]).includes(value);

/** One entry as written, cleaned: `open` is always allowed, and a mode outside `allows` reads as `open`. */
export function readComponent(raw: { runs?: unknown; mode?: unknown; allows?: unknown; what?: unknown } | undefined): AiComponentEntry {
  const allows = Array.isArray(raw?.allows) ? raw.allows.filter(isMode) : [];
  const allowed: AiMode[] = allows.includes('open') ? allows : ['open', ...allows];
  const runs = raw?.runs === 'worker' ? 'worker' : 'app';
  // A worker has no reader, so it has no reader's key to use.
  const usable = runs === 'worker' ? allowed.filter((mode) => mode !== 'byok') : allowed;
  const mode = isMode(raw?.mode) && usable.includes(raw.mode) ? raw.mode : 'open';
  return { runs, mode, allows: usable, what: typeof raw?.what === 'string' ? raw.what : '' };
}

const COMPONENTS = Object.fromEntries(
  Object.entries(file.components).map(([id, raw]) => [id, readComponent(raw)]),
) as Record<AiComponentId, AiComponentEntry>;

export const AI_COMPONENT_IDS = Object.keys(COMPONENTS) as AiComponentId[];

export function aiComponent(id: AiComponentId): AiComponentEntry {
  return COMPONENTS[id];
}

/** Who answers this component: `open` unless the switch file says otherwise and allows it. */
export function componentMode(id: AiComponentId): AiMode {
  return COMPONENTS[id]?.mode ?? 'open';
}

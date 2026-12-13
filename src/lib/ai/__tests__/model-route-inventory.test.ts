/**
 * Every route that can ask a model, and who pays when the free pool cannot answer.
 *
 * Lyra's AI runs on the free pool of open models. A key Lyra pays for (the house OpenAI key, the shared
 * Google key) may answer ONLY a signed-in reader whose plan includes AI, and only on a route that
 * passes that entitlement on - with open-first on (the default) it answers them only when the pool
 * could not, and that call is logged and counted (answer.ts). Every other route resolves with no
 * entitlement at all, so when the pool fails its reader gets the route's own honest state - the
 * engine's figures, the template, "no key" - and never a paid call.
 *
 * This file pins that in three ways:
 *   1. INVENTORY lists every page and API route whose imports reach a model call. A new one that is
 *      not listed fails here, so nobody adds a model call without saying who pays for it.
 *   2. Each listed route's credential calls are read from source, and must say what the list says.
 *   3. For each route, every reader (signed in or not, AI in the plan or not, any provider, open-first
 *      on or off) is run through the real resolver and the real answerWith() with the pool failing,
 *      and the test watches which keys reach a provider.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const providerCalls = vi.hoisted(() => ({ keys: [] as string[] }));

vi.mock('@/lib/ai/free-pool', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/ai/free-pool')>();
  return {
    ...real,
    // The pool is configured (a key is set) but cannot answer: every model in it is busy or used up.
    chargeFreeCaps: vi.fn(async () => ({ ok: true })),
    completeFromPool: vi.fn(async () => ({ ok: false, reason: 'free_pool_exhausted', tried: [] })),
  };
});
vi.mock('@/lib/ai/gateway', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/ai/gateway')>();
  return {
    ...real,
    complete: vi.fn(async (req: { provider: string; apiKey: string; model?: string }) => {
      providerCalls.keys.push(req.apiKey);
      return { text: 'answer', provider: req.provider, model: req.model ?? 'm', usage: null, costUsd: null };
    }),
  };
});
vi.mock('@/lib/ai/budget-tracker', () => ({ chargeHostedBudgetShared: vi.fn(async () => ({ decision: 'allow' })) }));
vi.mock('@/lib/ai/pool-tally', () => ({ countPool: vi.fn(async () => {}) }));
vi.mock('@/lib/cache', () => ({ sharedStoreConfigured: () => false, upstashCommand: async () => null }));

import { resolveAiCredentials } from '@/lib/ai/credentials';
import { answerWith } from '@/lib/ai/answer';
import { countPool } from '@/lib/ai/pool-tally';
import type { AiProvider } from '@/lib/ai/gateway';
import { AI_COMPONENT_IDS, type AiComponentId } from '@/lib/ai/components';

/**
 * Who may be answered by a key Lyra pays for when the pool cannot answer.
 *   never    - resolves with no entitlement: the reader's own key or the free pool, nothing else.
 *   entitled - passes the reader's entitlement on: a signed-in reader whose plan includes AI may get
 *              the house key (first with LYRA_OPEN_FIRST=0, as the counted fall-back otherwise).
 *   pool     - calls the free pool directly and never resolves a key at all (the Telegram circle).
 */
type Payer = 'never' | 'entitled' | 'pool';

interface Entry {
  payer: Payer;
  /** The files holding this route's resolveAiCredentials calls (empty for `pool`). */
  resolvedIn: string[];
  /** What a reader sees when the pool cannot answer them. */
  whenPoolFails: string;
  /** The component it is in the switch file (src/lib/ai/ai-components.json), whose mode decides who may answer. */
  component: AiComponentId;
}

const INVENTORY: Record<string, Entry> = {
  'src/app/api/ai/chat/route.ts': { payer: 'entitled', resolvedIn: ['src/app/api/ai/chat/route.ts'], whenPoolFails: 'the deterministic figures answer', component: 'chat' },
  'src/app/api/ai/explain-signal/route.ts': { payer: 'entitled', resolvedIn: ['src/app/api/ai/explain-signal/route.ts'], whenPoolFails: "the engine's rows, no prose", component: 'explain_signal' },
  'src/app/api/ai/brief/route.ts': { payer: 'entitled', resolvedIn: ['src/app/api/ai/brief/route.ts'], whenPoolFails: 'the deterministic daily brief', component: 'daily_brief' },
  'src/app/api/findings/genui/route.ts': { payer: 'never', resolvedIn: ['src/app/api/findings/genui/route.ts'], whenPoolFails: 'the default view built from the finding', component: 'findings_view' },
  'src/app/api/ai/market-story/route.ts': { payer: 'never', resolvedIn: ['src/app/api/ai/market-story/route.ts'], whenPoolFails: 'the story without model prose', component: 'market_story' },
  'src/app/smart-money/page.tsx': { payer: 'never', resolvedIn: ['src/lib/smart-money-live.ts'], whenPoolFails: 'the sourced headlines', component: 'smart_money' },
  'src/app/api/community/ideas/brief/route.ts': { payer: 'never', resolvedIn: ['src/app/api/community/ideas/brief/route.ts'], whenPoolFails: "the card's template text", component: 'scout_brief' },
  'src/app/api/ai/agent/route.ts': { payer: 'never', resolvedIn: ['src/app/api/ai/agent/route.ts'], whenPoolFails: 'a plain reason, no summary', component: 'research_analyst' },
  'src/app/api/trading/paper-bot/route.ts': { payer: 'never', resolvedIn: ['src/lib/trading/proposal-credentials.ts'], whenPoolFails: 'no draft, a plain reason', component: 'trade_readiness' },
  'src/app/api/trading/paper-bot/command/route.ts': { payer: 'never', resolvedIn: ['src/lib/trading/proposal-credentials.ts'], whenPoolFails: 'no draft, a plain reason', component: 'trade_readiness' },
  'src/app/api/webhooks/telegram/route.ts': { payer: 'pool', resolvedIn: [], whenPoolFails: 'a figures-only reply', component: 'circle_chat' },
  'src/app/api/circle/broadcast/route.ts': { payer: 'pool', resolvedIn: [], whenPoolFails: 'the read without model prose', component: 'circle_note' },
};

// --- 1. which routes reach a model --------------------------------------------------------------

const ROOT = process.cwd();
const SRC = join(ROOT, 'src');

/** The model door and the provider layer: they make calls, they are not routes that ask for one. */
const DOOR = new Set(['src/lib/ai/model.ts', 'src/lib/ai/answer.ts', 'src/lib/ai/free-pool.ts', 'src/lib/ai/gateway.ts']);
/** Using any of these (as a value, not a type) asks a model. */
const CALLS = ['askModel', 'answerWith', 'completeFromPool', 'complete'];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'generated' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name) ? [path] : [];
  });
}

const rel = (path: string) => relative(ROOT, path);
const read = (file: string) => readFileSync(join(ROOT, file), 'utf8');

/** Resolve an import specifier to a repo-relative source file, or null for a package. */
function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith('@/')) base = join(SRC, spec.slice(2));
  else if (spec.startsWith('.')) base = join(ROOT, dirname(from), spec);
  else return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    try {
      if (statSync(candidate).isFile() && /\.tsx?$/.test(candidate)) return rel(candidate);
    } catch {
      /* not this one */
    }
  }
  return null;
}

/** Value imports only: `import type { X }` and `{ type X }` carry no code. Re-exports and import() count. */
function valueImports(file: string, text: string): Array<{ target: string; names: string[] }> {
  const out: Array<{ target: string; names: string[] }> = [];
  // An import clause is names, braces, commas, `*` and `as` - never `(`, `=`, `;` or a quote - so the
  // match cannot run from an `export function` or `export type X =` down to a later `from '...'`.
  const statement = /(?:^|\n)\s*(import|export)\s+(type\s+)?((?:(?!\b(?:import|export)\b)[\w$\s{},*])*?)\s*from\s+['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = statement.exec(text)) !== null) {
    const [, , typeOnly, clause, spec] = m;
    if (typeOnly) continue;
    const target = resolveImport(file, spec);
    if (!target) continue;
    const braces = clause.match(/\{([\s\S]*)\}/);
    const named = braces
      ? braces[1].split(',').map((part) => part.trim()).filter((part) => part && !part.startsWith('type ')).map((part) => part.split(/\s+as\s+/)[0].trim())
      : [];
    const hasDefaultOrStar = /^[\w$]+\s*(,|$)|\*\s+as\s+/.test(clause.trim());
    if (named.length === 0 && !hasDefaultOrStar && braces) continue;
    out.push({ target, names: named });
  }
  const dynamic = /import\(\s*['"]([^'"]+)['"]\s*\)/g;
  while ((m = dynamic.exec(text)) !== null) {
    const target = resolveImport(file, m[1]);
    if (target) out.push({ target, names: ['*'] });
  }
  return out;
}

const files = sourceFiles(SRC).map(rel);
const texts = new Map(files.map((file) => [file, read(file)]));
const graph = new Map(files.map((file) => [file, valueImports(file, texts.get(file)!)]));

/** Modules outside the door that ask a model themselves. */
const callSites = new Set(
  files.filter((file) => !DOOR.has(file) && (graph.get(file) ?? []).some((edge) => DOOR.has(edge.target) && edge.names.some((name) => CALLS.includes(name) || name === '*'))),
);

function closure(entry: string): Set<string> {
  const seen = new Set<string>();
  const stack = [entry];
  while (stack.length) {
    const file = stack.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const edge of graph.get(file) ?? []) if (!DOOR.has(edge.target)) stack.push(edge.target);
  }
  return seen;
}

/** Every file Next.js runs on its own: routes, pages and their special files, and the middleware. */
const NEXT_FILE = /^src\/app\/(?:.*\/)?(route|page|layout|template|default|loading|error|global-error|not-found|opengraph-image|twitter-image|icon|apple-icon|sitemap|robots|manifest)\.tsx?$/;
const entries = files.filter((file) => NEXT_FILE.test(file) || /^src\/(middleware|instrumentation)\.ts$/.test(file));
const modelRoutes = entries.filter((entry) => [...closure(entry)].some((file) => callSites.has(file))).sort();

describe('the inventory of routes that ask a model', () => {
  it('finds the model calls it is meant to find (the scan itself works)', () => {
    for (const site of ['src/app/api/ai/chat/route.ts', 'src/lib/ai/run-agent.ts', 'src/lib/smart-money-live.ts', 'src/lib/circle/converse.ts']) {
      expect(callSites.has(site), site).toBe(true);
    }
  });

  it('lists every route that can ask a model, and nothing that cannot', () => {
    // A failure here names the route: add it to INVENTORY with who pays when the pool fails.
    expect(modelRoutes).toEqual(Object.keys(INVENTORY).sort());
  });

  it('names, for each route, the files that resolve its key - and they are on its import path', () => {
    for (const [route, entry] of Object.entries(INVENTORY)) {
      const reach = closure(route);
      for (const file of entry.resolvedIn) expect(reach.has(file), `${route} -> ${file}`).toBe(true);
      expect(entry.whenPoolFails.length, route).toBeGreaterThan(0);
    }
  });
});

// --- 2. what each route's credential calls say ---------------------------------------------------

/** The full text of every resolveAiCredentials(...) call in a file, brackets matched. */
function resolveCalls(text: string): string[] {
  const calls: string[] = [];
  const name = 'resolveAiCredentials(';
  let at = text.indexOf(name);
  while (at >= 0) {
    let depth = 0;
    let end = at + name.length - 1;
    for (; end < text.length; end++) {
      if (text[end] === '(') depth++;
      else if (text[end] === ')' && --depth === 0) break;
    }
    calls.push(text.slice(at, end + 1));
    at = text.indexOf(name, end);
  }
  return calls;
}

/**
 * `never` when the call passes no entitlement: `authenticated` and `aiIncluded` are both the literal
 * false. Anything else (a variable, a shorthand, an expression) passes the reader's standing on.
 */
function payerOf(call: string): Payer {
  const value = (key: string) => call.match(new RegExp(`\\b${key}\\s*:\\s*([^,}]+)`))?.[1]?.trim() ?? key;
  return value('authenticated') === 'false' && value('aiIncluded') === 'false' ? 'never' : 'entitled';
}

describe("each route's key resolution says what the inventory says", () => {
  for (const [route, entry] of Object.entries(INVENTORY)) {
    it(route, () => {
      if (entry.payer === 'pool') {
        // The circle never resolves a key: only the pool's own free-tier keys can be used.
        for (const file of closure(route)) {
          if (!callSites.has(file)) continue;
          expect(texts.get(file), file).not.toMatch(/resolveAiCredentials\(|answerWith\(|askModel\(/);
        }
        return;
      }
      const calls = entry.resolvedIn.flatMap((file) => resolveCalls(texts.get(file) ?? ''));
      expect(calls.length, `${route}: no resolveAiCredentials call found`).toBeGreaterThan(0);
      for (const call of calls) expect(payerOf(call), `${route}: ${call}`).toBe(entry.payer);
      // The switch decides only for a call that names its component; left out, the old rule applies.
      expect(AI_COMPONENT_IDS, route).toContain(entry.component);
      for (const call of calls) expect(call, `${route}: name component '${entry.component}'`).toMatch(new RegExp(`\\bcomponent\\s*:\\s*'${entry.component}'`));
    });
  }

  it('no module outside the resolver reads a paid key, so no route can build its own paid credentials', () => {
    const paid = /process\.env(?:\.|\[\s*['"])(?:OPENAI_API_KEY|GOOGLE_AI_KEY|ANTHROPIC_API_KEY|XAI_API_KEY)\b/;
    expect(files.filter((file) => file !== 'src/lib/ai/credentials.ts' && paid.test(texts.get(file)!))).toEqual([]);
  });
});

// --- 3. who answers when the pool cannot ---------------------------------------------------------

const PROVIDERS: AiProvider[] = ['openai', 'google', 'anthropic', 'openrouter', 'xai'];
const HOUSE_KEYS = ['sk-house-openai', 'g-house-shared'];
const BOOL = [false, true];

/** The one rule: a paid key answers only a signed-in reader whose plan includes AI, on a route that passes that on. */
function mayReachHouse(payer: Payer, reader: { authenticated: boolean; aiIncluded: boolean }): boolean {
  return payer === 'entitled' && reader.authenticated && reader.aiIncluded;
}

describe('when the pool cannot answer, who pays', () => {
  beforeEach(() => {
    vi.stubEnv('OPENAI_API_KEY', HOUSE_KEYS[0]);
    vi.stubEnv('GOOGLE_AI_KEY', HOUSE_KEYS[1]);
    vi.stubEnv('GROQ_API_KEY', 'groq-free');
    vi.stubEnv('CLOUDFLARE_AI_TOKEN', '');
    vi.stubEnv('OPENROUTER_API_KEY', '');
    vi.stubEnv('VERCEL', '');
    providerCalls.keys = [];
  });
  afterEach(() => vi.unstubAllEnvs());

  for (const [route, entry] of Object.entries(INVENTORY)) {
    if (entry.payer === 'pool') continue;
    it(`${route} (${entry.payer})`, async () => {
      let cases = 0;
      let paidCases = 0;
      for (const openFirst of BOOL) for (const authenticated of BOOL) for (const aiIncluded of BOOL) for (const allowFreePool of BOOL) for (const provider of PROVIDERS) {
        vi.stubEnv('LYRA_OPEN_FIRST', openFirst ? '1' : '0');
        providerCalls.keys = [];
        vi.mocked(countPool).mockClear();
        const reader = { authenticated, aiIncluded };
        // What the route passes: nothing for a `never` route (and it always opts into the pool), the
        // reader's own standing for an `entitled` one.
        const passes = entry.payer === 'never' ? { authenticated: false, aiIncluded: false, allowFreePool: true } : { ...reader, allowFreePool };
        const creds = resolveAiCredentials({ provider, apiKey: '' }, passes);
        await answerWith(creds, 'reader', { system: 's', prompt: 'p', maxTokens: 10, budgetTokens: 10 });
        const paid = providerCalls.keys.some((key) => HOUSE_KEYS.includes(key));
        const where = JSON.stringify({ route, openFirst, reader, allowFreePool, provider, source: creds.source });
        if (paid) {
          paidCases += 1;
          expect(mayReachHouse(entry.payer, reader), where).toBe(true);
          // Open-first on: the house key answered only because the pool could not, and that is counted.
          if (openFirst && allowFreePool) expect(vi.mocked(countPool), where).toHaveBeenCalledWith('house_fallback', expect.any(Number));
        }
        if (entry.payer === 'never') expect(['free_pool', 'none'], where).toContain(creds.source);
        cases += 1;
      }
      expect(cases).toBe(80);
      // Not a vacuous pass: an entitled route does reach the house key for an entitled reader.
      if (entry.payer === 'entitled') expect(paidCases).toBeGreaterThan(0);
      else expect(paidCases).toBe(0);
    });
  }

  it("a reader's own key is never swapped for a paid one on any route", async () => {
    for (const [, entry] of Object.entries(INVENTORY)) {
      if (entry.payer === 'pool') continue;
      providerCalls.keys = [];
      const passes = entry.payer === 'never' ? { authenticated: false, aiIncluded: false } : { authenticated: true, aiIncluded: true };
      const creds = resolveAiCredentials({ provider: 'openai', apiKey: 'reader-own-key' }, { ...passes, allowFreePool: true });
      await answerWith(creds, 'reader', { system: 's', prompt: 'p', maxTokens: 10, budgetTokens: 10 });
      expect(providerCalls.keys).toEqual(['reader-own-key']);
    }
  });
});

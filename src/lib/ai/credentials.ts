import { DEFAULT_MODELS, SUPPORTED_PROVIDERS, type AiProvider } from '@/lib/ai/gateway';
import { freePoolAvailable, poolTargets } from '@/lib/ai/free-pool';
import { componentMode, type AiComponentId } from '@/lib/ai/components';

type AiMode = 'free' | 'byo' | 'off' | 'hosted';

interface AiCredentialInput {
  mode?: AiMode;
  provider?: AiProvider;
  apiKey?: string;
  model?: string;
}

export interface ResolveOptions {
  /**
   * Whether the caller holds a valid Supabase session. The HOSTED/SHARED server keys are only
   * handed out when this is true - so an anonymous internet caller can never burn Lyra's key
   * (the financial-DoS hole the audit flagged). A user's OWN key (BYOK) is always honoured.
   */
  authenticated: boolean;
  /**
   * Whether THIS user is entitled to Lyra's hosted key (inside their free trial, or granted) -
   * see lib/ai/entitlement.ts. Only an authenticated AND included user gets the house key; an
   * authenticated-but-not-included user falls through to BYOK. A user's OWN key is unaffected.
   */
  aiIncluded: boolean;
  /**
   * Whether this route can answer from the FREE POOL (src/lib/ai/free-pool.ts) when the caller has
   * no key of their own. Opt-in per route: the pool is open without sign-in, so only routes that
   * charge the pool's per-caller caps and run the output guards may use it.
   */
  allowFreePool?: boolean;
  /**
   * The AI component asking, as the switch file names it (src/lib/ai/ai-components.json). Its mode
   * decides who may answer: `open` (the default) never uses a key Lyra pays for, `paid` lets the house
   * key answer an entitled reader, `byok` answers only with the reader's own key. Every route names
   * one. Left out, the resolver behaves as it did before the switch (a house key for an entitled
   * reader), which only tests still rely on.
   */
  component?: AiComponentId;
}

export interface ResolvedAiCredentials {
  provider: AiProvider;
  apiKey: string;
  model?: string;
  /**
   * `free_pool` carries no key and no single provider: the caller hands the request to
   * completeFromPool(), which picks the provider. `provider` is then only a label for the audit row.
   */
  source: 'user' | 'hosted_openai' | 'shared_google' | 'hosted_anthropic' | 'free_pool' | 'none';
  /**
   * Set on a HOSTED resolution when this route may also use the free pool: if the house key cannot
   * answer (its budget is spent, its credit has run out, the provider is refusing), the request
   * moves to the pool instead of failing. Never set for a caller's own key - their key, their call.
   */
  poolFallback?: boolean;
  /**
   * Open-first (row 531): on a `free_pool` resolution for a reader who is entitled to the house key,
   * the key that answers ONLY if the pool could not. answerWith() logs and counts every use of it -
   * a paid call is never silent.
   */
  houseFallback?: ResolvedAiCredentials;
}

/**
 * Open models answer first; the house key is a stated, counted fall-back. On unless LYRA_OPEN_FIRST is
 * exactly '0'. The browser learns this from /api/ai/status (`openFirst`) so what it says matches.
 */
export function openFirstEnabled(): boolean {
  return process.env.LYRA_OPEN_FIRST?.trim() !== '0';
}

/** `value` arrives from a request body: trust nothing about its type. */
function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * A model id as any provider writes one: `gpt-5.5`, `anthropic/claude-3.5-sonnet:beta`,
 * `models/gemini-2.5-pro`, `ft:gpt-4o-mini-2024-07-18:org::id`. Bounded and character-limited
 * because this string is client-supplied and travels into the audit log - before this check an
 * anonymous caller could put ~31 KB of anything in it and have the server store it, 30 times a
 * minute, through the service role (see the 2026-10-05 API audit).
 */
const MODEL_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,95}$/;

/** No real provider key is anywhere near this long; a longer "key" is not a key. */
const MAX_API_KEY_CHARS = 512;

export function getAiRuntimeStatus() {
  const hostedOpenAiModel = clean(process.env.LYRA_HOSTED_OPENAI_MODEL) || DEFAULT_MODELS.openai;
  return {
    hostedOpenAi: Boolean(clean(process.env.OPENAI_API_KEY)),
    hostedOpenAiModel,
    sharedGoogle: Boolean(clean(process.env.GOOGLE_AI_KEY)),
    /** The free pool of open models has at least one key on this deployment. */
    freePool: freePoolAvailable(),
  };
}

/**
 * Server-side AI credential resolution.
 *
 * The switch file (src/lib/ai/ai-components.json, through `opts.component`) goes first: a component in
 * `byok` mode is answered by the reader's own key or not at all, and only a component in `paid` mode
 * may reach a key Lyra pays for. Every component is `open` by default.
 *
 * Priority: a browser-provided BYOK key always wins (the user pays, so any model is fine).
 * Next, an AUTHENTICATED and ENTITLED caller gets Lyra's hosted OpenAI key or the shared Google
 * key, exactly as before the free pool existed - the pool takes nothing away from anyone. When a
 * server key is used the model is PINNED server-side (the client cannot select an arbitrary,
 * expensive model on our key). Everyone else - signed out, past their trial, or on a deployment
 * with no house key - gets the FREE POOL of open models on a route that allows it: it costs
 * nothing, the caller cannot choose its provider or model, and it is capped per caller. With no
 * pool either, the caller resolves to `source: 'none'` and the route degrades gracefully.
 */
export function resolveAiCredentials(
  input: AiCredentialInput | undefined,
  opts: ResolveOptions,
  defaultProvider: AiProvider = 'openai',
): ResolvedAiCredentials {
  // The provider is one of the five the gateway speaks, or the default - never a client string.
  const provider = SUPPORTED_PROVIDERS.includes(input?.provider as AiProvider)
    ? (input!.provider as AiProvider)
    : defaultProvider;
  const rawKey = clean(input?.apiKey);
  const userKey = rawKey.length <= MAX_API_KEY_CHARS ? rawKey : '';
  if (userKey) {
    // The user's own key: honour their model choice too - when it is shaped like a model id.
    const rawModel = clean(input?.model);
    return { provider, apiKey: userKey, model: MODEL_ID_RE.test(rawModel) ? rawModel : undefined, source: 'user' };
  }

  // The switch: `byok` answers with the reader's own key or not at all; only `paid` may use a house key.
  const mode = opts.component ? componentMode(opts.component) : null;
  if (mode === 'byok') return { provider, apiKey: '', model: undefined, source: 'none' };
  const houseAllowed = mode === null || mode === 'paid';

  const poolOpen = Boolean(opts.allowFreePool) && freePoolAvailable();

  // A server key requires an authenticated session AND an AI-included entitlement (trial or
  // granted). A signed-in user past their trial never reaches it, exactly like Solo.
  if (houseAllowed && opts.authenticated && opts.aiIncluded) {
    let house: ResolvedAiCredentials | null = null;
    if (provider === 'openai') {
      const hostedKey = clean(process.env.OPENAI_API_KEY);
      // Model is server-pinned; ignore any client-supplied model on our key.
      if (hostedKey) house = { provider, apiKey: hostedKey, model: clean(process.env.LYRA_HOSTED_OPENAI_MODEL) || undefined, source: 'hosted_openai' };
    } else if (provider === 'google') {
      const sharedKey = clean(process.env.GOOGLE_AI_KEY);
      // Model server-pinned to the configured shared-tier model (or the provider default).
      if (sharedKey) house = { provider, apiKey: sharedKey, model: clean(process.env.LYRA_SHARED_GOOGLE_MODEL) || undefined, source: 'shared_google' };
    }
    if (house) {
      // Open first: the pool answers, the house key stands behind it and every use of it is counted.
      if (poolOpen && openFirstEnabled()) {
        return { provider: poolTargets()[0]!.provider, apiKey: '', model: undefined, source: 'free_pool', houseFallback: house };
      }
      return { ...house, poolFallback: poolOpen };
    }
  }

  // The free pool: open to every caller on a route that opted in. No key is handed back - the
  // pool holds its own - so nothing here can be turned into a paid call.
  if (poolOpen) {
    return { provider: poolTargets()[0]!.provider, apiKey: '', model: undefined, source: 'free_pool' };
  }

  return { provider, apiKey: '', model: undefined, source: 'none' };
}

/**
 * Two ways to put the Ask cases to a model, one scorer. Where a key is held, the bake-off workflow asks
 * them (tests/bakeoff-live, scope `ask`). Where none is, this builds every request the app would send as
 * data, with no network call, so it can be run by whoever holds the account, and reads the raw replies
 * back in.
 *
 * The bodies are not written by hand: the real free pool is run against a stand-in `fetch` that keeps
 * the request and answers nothing real, so a change to the gateway, the headroom or the prompt changes
 * the file too. It lives here and not in src because the app itself may reach a model only through askModel().
 */
import { completeFromPool, REASONING_HEADROOM_TOKENS, resetFreePoolForTests } from '@/lib/ai/free-pool';
import { complete, type AiProvider } from '@/lib/ai/gateway';
import { CHAT_ANSWER } from '@/lib/ai/prompts/chat';
import type { RenderedPrompt } from '@/lib/ai/model';
import { askInput, contextOf, type AskCase } from '@/lib/ai/eval/ask-cases';
import { askJudgeFor, askJudgeInput, ASK_JUDGE_MAX_TOKENS, ASK_JUDGES, isJudged, parseAskVerdict, renderAskJudge, type AskVerdict, type JudgedAnswer } from '@/lib/ai/eval/ask-judge';
import { scoreAsk, type AskAnswer } from '@/lib/ai/eval/ask-score';
import { bakeoffListPriceUsd } from '@/lib/ai/eval/list-price';

export interface AskBody {
  model: string;
  messages: [{ role: 'system'; content: string }, { role: 'user'; content: string }];
  [field: string]: unknown;
}

export interface AskRequest {
  /** The case, or `case#reference` / `case#flat` for a saved answer a judge is checked against. */
  case: string;
  /** Who is asked, as `provider:model`. */
  target: string;
  /** For a judge request: whose answer is being graded. */
  writer?: string;
  context?: 'today' | 'proposed';
  body: AskBody;
  /** Of the exact body, so a retyped copy that differs by one character is seen. */
  sum: number;
}

/** A short checksum, written the same way inside the connector script. */
export function sumOf(text: string): number {
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = (Math.imul(h, 33) ^ text.charCodeAt(i)) >>> 0;
  return h;
}

/** Runs `send` with a stand-in for the network and returns the one body it tried to post. */
async function capture(target: string, send: (key: string) => Promise<unknown>): Promise<AskBody> {
  const held = { fetch: globalThis.fetch, env: { ...process.env } };
  const bodies: string[] = [];
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    if (!String(url).endsWith('/chat/completions')) throw new Error('no network here');
    bodies.push(String(init?.body));
    return new Response(JSON.stringify({ choices: [{ message: { content: 'kept' } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  try {
    Object.assign(process.env, { LYRA_FREE_POOL: target, CLOUDFLARE_ACCOUNT_ID: 'account', CLOUDFLARE_AI_TOKEN: 'none', GROQ_API_KEY: 'none' });
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    resetFreePoolForTests();
    await send('none');
  } finally {
    globalThis.fetch = held.fetch;
    for (const name of ['LYRA_FREE_POOL', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_AI_TOKEN', 'GROQ_API_KEY', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) {
      if (held.env[name] === undefined) delete process.env[name];
      else process.env[name] = held.env[name];
    }
  }
  if (bodies.length !== 1) throw new Error(`expected one request for ${target}, saw ${bodies.length}`);
  return JSON.parse(bodies[0]!) as AskBody;
}

const request = (fields: Omit<AskRequest, 'sum'>): AskRequest => ({ ...fields, sum: sumOf(JSON.stringify(fields.body)) });

/** What the free pool would post for this question if `target` were the model it asked. */
export async function askBody(target: string, rendered: RenderedPrompt): Promise<AskBody> {
  return capture(target, () => completeFromPool({ ...rendered, maxTokens: CHAT_ANSWER.maxTokens, ...(CHAT_ANSWER.temperature != null ? { temperature: CHAT_ANSWER.temperature } : {}) }));
}

export async function buildAskRequests(cases: readonly AskCase[], targets: readonly string[]): Promise<AskRequest[]> {
  const out: AskRequest[] = [];
  for (const target of targets) {
    for (const c of cases) out.push(request({ case: c.id, target, context: contextOf(c), body: await askBody(target, CHAT_ANSWER.render(askInput(c))) }));
  }
  return out;
}

const split = (target: string) => ({ provider: target.slice(0, target.indexOf(':')) as AiProvider, model: target.slice(target.indexOf(':') + 1) });

async function judgeBody(judge: string, c: AskCase, answer: string): Promise<AskBody> {
  const rendered = renderAskJudge(askJudgeInput(c, answer));
  // A judge that thinks first needs room for it, as the pool gives a writer (free-pool.ts).
  return capture(judge, (apiKey) => complete({ ...split(judge), apiKey, ...rendered, maxTokens: ASK_JUDGE_MAX_TOKENS + REASONING_HEADROOM_TOKENS, temperature: 0, retryOn429: false, maxAttempts: 1 }));
}

/**
 * One judge request per answer a reader would have seen, in the groups a judge is needed for. With
 * them go the saved good and flat answers for the joining-up cases, put to both judges: if a judge
 * cannot tell those two apart, its marks mean nothing.
 */
export async function buildJudgeRequests(cases: readonly AskCase[], answers: readonly AskAnswer[]): Promise<AskRequest[]> {
  const out: AskRequest[] = [];
  for (const answer of answers) {
    const c = cases.find((x) => x.id === answer.case);
    const judge = askJudgeFor(answer.target);
    if (!c || !judge || !isJudged(c) || !answer.text || answer.judge) continue;
    const { shown } = scoreAsk(c, answer.text);
    if (shown) out.push(request({ case: c.id, target: judge, writer: answer.target, body: await judgeBody(judge, c, shown) }));
  }
  for (const c of cases.filter((x) => x.group === 'synthesis')) {
    for (const [kind, text] of [['reference', c.reference], ['flat', c.flat?.[0]?.answer]] as const) {
      if (!text) continue;
      const { shown } = scoreAsk(c, text);
      for (const judge of ASK_JUDGES) out.push(request({ case: `${c.id}#${kind}`, target: judge, writer: 'saved', body: await judgeBody(judge, c, shown) }));
    }
  }
  return out;
}

/** Cloudflare bills 1,000 neurons at $0.011 and gives 10,000 a day free (its pricing page, read 2026-12-21). */
export const NEURONS_PER_USD = 1_000 / 0.011;
export const FREE_NEURONS_PER_DAY = 10_000;
/** Tokens a model tends to write for one answer, thinking included. A guess until a run is measured. */
const TYPICAL_OUTPUT = (model: string) => (/gemma|glm/.test(model) ? 220 : /gpt-oss/.test(model) ? 450 : 900);

export function neuronEstimate(requests: readonly AskRequest[]): number {
  return Math.round(requests.reduce((sum, r) => {
    const inputTokens = JSON.stringify(r.body.messages).length / 4;
    return sum + (bakeoffListPriceUsd(r.target, { inputTokens, outputTokens: TYPICAL_OUTPUT(r.target) }) ?? 0) * NEURONS_PER_USD;
  }, 0));
}

/** Every distinct line once, and each text as the runs of lines that make it up ("0-41,60,43-59"). */
export function packLines(texts: readonly string[]): { lines: string[]; packed: string[] } {
  const at = new Map<string, number>();
  const packed = texts.map((text) => {
    const runs: Array<[number, number]> = [];
    for (const line of text.split('\n')) {
      if (!at.has(line)) at.set(line, at.size);
      const index = at.get(line)!;
      const last = runs.at(-1);
      if (last && last[1] + 1 === index) last[1] = index;
      else runs.push([index, index]);
    }
    return runs.map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`)).join(',');
  });
  return { lines: [...at.keys()], packed };
}

/** What a script asks for, and how a reply finds its request again. */
export const nameOf = (r: Pick<AskRequest, 'case' | 'writer'>): string => (r.writer ? `${r.case}|${r.writer}` : r.case);

/**
 * One batch as an async arrow function for the Cloudflare connector's `execute` tool: text the caller
 * pastes, so every line the requests share is written once, for all the models it asks. Each model gets
 * three questions at a time. No new question starts after `seconds`, so a long batch still hands back
 * what it has; build again with the answers so far to get a script for the rest.
 */
export function connectorScript(requests: readonly AskRequest[], seconds = 45): string {
  const targets = [...new Set(requests.map((r) => r.target))];
  if (!targets.length) throw new Error('nothing to ask');
  const models = targets.map((target) => {
    const { body } = requests.find((r) => r.target === target)!;
    const names = Object.keys(body);
    const at = names.indexOf('messages');
    const pick = (keys: string[]) => Object.fromEntries(keys.map((key) => [key, body[key]]));
    return [target, pick(names.slice(0, at)), pick(names.slice(at + 1))];
  });
  const { lines, packed } = packLines(requests.flatMap((r) => r.body.messages.map((m) => m.content)));
  const rows = new Map<string, number[]>();
  requests.forEach((r, i) => {
    const key = JSON.stringify([nameOf(r), packed[i * 2], packed[i * 2 + 1]]);
    rows.set(key, [...(rows.get(key) ?? []), targets.indexOf(r.target)]);
  });
  return `async () => {
  const M = [
${models.map((model) => JSON.stringify(model)).join(',\n')}
  ];
  const L = [
${lines.map((line) => JSON.stringify(line)).join(',\n')}
  ];
  const Q = [
${[...rows].map(([key, asked]) => `${key.slice(0, -1)},${JSON.stringify(asked)}]`).join(',\n')}
  ];
  const start = Date.now();
  const text = (runs) => runs.split(",").flatMap((run) => { const [from, to = from] = run.split("-").map(Number); return L.slice(from, to + 1); }).join("\\n");
  const sum = (s) => { let h = 5381; for (let i = 0; i < s.length; i += 1) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0; return h; };
  const ask = async ([, before, after], [c, system, user]) => {
    const body = { ...before, messages: [{ role: "system", content: text(system) }, { role: "user", content: text(user) }], ...after };
    const k = sum(JSON.stringify(body)), from = Date.now();
    try {
      const r = await cloudflare.request({ method: "POST", path: "/accounts/" + accountId + "/ai/v1/chat/completions", body });
      const one = r.choices[0];
      return { c, k, t: one.message.content ?? "", f: one.finish_reason, r: (one.message.reasoning_content ?? "").length, i: r.usage?.prompt_tokens, o: r.usage?.completion_tokens, ms: Date.now() - from };
    } catch (e) { return { c, k, e: String(e.message).replace(/accounts\\/\\w+/g, "accounts/-").slice(0, 160), ms: Date.now() - from }; }
  };
  return Promise.all(M.map(async (model, m) => {
    const left = Q.filter((q) => q[3].includes(m)), a = [];
    await Promise.all([0, 1, 2].map(async () => { while (left.length && Date.now() - start < ${seconds * 1000}) a.push(await ask(model, left.shift())); }));
    return { m: model[0], a, left: left.map((q) => q[0]) };
  }));
}
`;
}

interface Reply { c: string; k?: number; t?: string; e?: string; f?: string; i?: number; o?: number; ms?: number }
interface Batch { m: string; a: Reply[] }
interface Bakeoff {
  cases: Array<{ task: string; case: string; target: string; answer?: string | null; error?: string; seconds: number; inputTokens: number | null; outputTokens: number | null; judge?: unknown; judgeTarget?: string | null }>;
  /** The judges on the saved answers, when the run asked them. */
  askJudges?: JudgedAnswer[];
}

const isBatch = (value: unknown): value is Batch => Boolean(value) && typeof value === 'object' && typeof (value as Batch).m === 'string' && Array.isArray((value as Batch).a);

/** The answers in one file, from either route: a batch (or a list of them) or the bake-off's results file. */
export function readAnswers(file: unknown): Array<AskAnswer & { sum?: number }> {
  if (Array.isArray(file)) return file.flatMap(readAnswers);
  if (isBatch(file)) {
    return file.a.map((r) => ({
      case: r.c, target: file.m, text: r.e !== undefined ? null : (r.t ?? ''), ...(r.e !== undefined ? { error: r.e } : {}),
      seconds: r.ms === undefined ? null : r.ms / 1000, inputTokens: r.i ?? null, outputTokens: r.o ?? null, finish: r.f ?? null, ...(r.k !== undefined ? { sum: r.k } : {}),
    }));
  }
  const rows = (file as Bakeoff | null)?.cases;
  if (!Array.isArray(rows)) throw new Error('not an answers file: expected {m, a} or a bake-off results file');
  return rows.filter((r) => r.task === 'ask').map((r) => ({
    case: r.case, target: r.target, text: r.answer ?? null, ...(r.error ? { error: r.error } : {}), seconds: r.seconds, inputTokens: r.inputTokens, outputTokens: r.outputTokens,
    ...(r.judge ? { judge: r.judge as AskVerdict, judgeTarget: r.judgeTarget ?? null } : {}),
  }));
}

/** Replies whose body was not the one built here: scoring them would score a question nobody meant to ask. */
export function altered(answers: ReadonlyArray<AskAnswer & { sum?: number }>, requests: readonly AskRequest[]): string[] {
  const sums = new Map(requests.map((r) => [`${nameOf(r)} ${r.target}`, r.sum]));
  return answers.filter((a) => a.sum !== undefined && sums.get(`${a.case} ${a.target}`) !== a.sum).map((a) => `${a.case} ${a.target}`);
}

/** Every verdict in one file: a judge batch, or the ones a bake-off run gave the saved answers. */
export function readVerdicts(file: unknown): JudgedAnswer[] {
  const saved = (file as Partial<Bakeoff> | null)?.askJudges;
  if (saved) return saved;
  return readAnswers(file).map((a) => {
    const [name, writer = ''] = a.case.split('|') as [string, string?];
    return { case: name, writer, judge: a.target, verdict: a.text ? parseAskVerdict(a.text) : null };
  });
}

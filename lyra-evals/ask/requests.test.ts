import { afterEach, describe, expect, it, vi } from 'vitest';
import MODEL_POOL from '@/lib/ai/model-pool.json';
import { askInput, loadAskCases } from '@/lib/ai/eval/ask-cases';
import { altered, buildAskRequests, buildJudgeRequests, connectorScript, neuronEstimate, readAnswers, readVerdicts, sumOf } from './requests';
import { CHAT_ANSWER } from '@/lib/ai/prompts/chat';

const CASES = loadAskCases();
const some = CASES.filter((c) => ['scan-has', 'insider-has', 'calendar-none', 'act-watch', 'join-uranium'].includes(c.id));
const [GEMMA, OSS, GLM, QWEN] = ['@cf/google/gemma-4-26b-a4b-it', '@cf/openai/gpt-oss-120b', '@cf/zai-org/glm-4.7-flash', '@cf/qwen/qwen3.8-27b'].map((m) => `cloudflare:${m}`) as [string, string, string, string];

/** Runs a connector script the way Cloudflare's `execute` tool would, against a stand-in account. */
async function run(script: string, reply: (body: { model: string; messages: Array<{ content: string }> }) => unknown) {
  const cloudflare = { request: async ({ path, body }: { path: string; body: never }) => { expect(path).toBe('/accounts/abc123/ai/v1/chat/completions'); return reply(body); } };
  return (new Function('cloudflare', 'accountId', `return (${script})()`) as (c: unknown, a: string) => Promise<unknown>)(cloudflare, 'abc123');
}
const answer = (content: string) => ({ choices: [{ message: { content }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5 } });

afterEach(() => vi.unstubAllGlobals());

describe('the request file', () => {
  it('holds the body the free pool would post for each Cloudflare candidate, and calls nothing', async () => {
    const network = vi.fn(async () => { throw new Error('called the network'); });
    vi.stubGlobal('fetch', network);
    const env = { ...process.env };
    const [gemma, oss, glm, qwen] = await buildAskRequests([some[0]!], [GEMMA, OSS, GLM, QWEN]);
    const rendered = CHAT_ANSWER.render(askInput(some[0]!));
    for (const r of [gemma!, oss!, glm!, qwen!]) {
      expect(MODEL_POOL.candidates).toContain(r.target);
      expect(r.body.messages).toEqual([{ role: 'system', content: rendered.system }, { role: 'user', content: rendered.prompt }]);
    }
    expect(gemma!.body).toMatchObject({ model: GEMMA.slice('cloudflare:'.length), max_tokens: 600, chat_template_kwargs: { enable_thinking: false } });
    expect(glm!.body).toMatchObject({ max_tokens: 600, chat_template_kwargs: { enable_thinking: false } });
    expect(oss!.body).toMatchObject({ max_tokens: 1300, reasoning_effort: 'low' });
    expect(qwen!.body.max_tokens).toBe(1300);
    expect(JSON.stringify(gemma)).not.toMatch(/Bearer|authorization/i);
    expect(network).not.toHaveBeenCalled();
    expect(process.env).toEqual(env);
  });

  it('a connector script sends exactly those bodies, and its answers read back in', async () => {
    const requests = await buildAskRequests(some, [GEMMA]);
    const sent: string[] = [];
    const out = await run(connectorScript(requests), (body) => { sent.push(JSON.stringify(body)); return answer('Fine.'); });
    expect(sent.sort()).toEqual(requests.map((r) => JSON.stringify(r.body)).sort());
    const answers = readAnswers(out);
    expect(answers.map((a) => a.case).sort()).toEqual(some.map((c) => c.id).sort());
    expect(answers[0]).toMatchObject({ target: GEMMA, text: 'Fine.', finish: 'stop', inputTokens: 10, outputTokens: 5 });
    expect(altered(answers, requests)).toEqual([]);
    // The shared part is written once, so the script is far smaller than the requests it stands for.
    expect(connectorScript(requests).length).toBeLessThan(requests.reduce((n, r) => n + JSON.stringify(r.body).length, 0) / 2);
  });

  it('one script asks several models the same questions, writes them once, and says what it left', async () => {
    const requests = await buildAskRequests(some, [GEMMA, OSS]);
    const script = connectorScript(requests);
    expect(script.length).toBeLessThan(connectorScript(requests.filter((r) => r.target === GEMMA)).length * 1.2);
    const sent: string[] = [];
    const out = await run(script, (body) => { sent.push(JSON.stringify(body)); return answer('Fine.'); });
    expect(sent.sort()).toEqual(requests.map((r) => JSON.stringify(r.body)).sort());
    expect(altered(readAnswers(out), requests)).toEqual([]);
    const none = await run(connectorScript(requests, 0), () => answer('Fine.')) as Array<{ a: unknown[]; left: string[] }>;
    expect(none.map((batch) => [batch.a.length, batch.left.length])).toEqual([[0, some.length], [0, some.length]]);
  });

  it('a script changed by one character is seen, and a failed call keeps no account id', async () => {
    const requests = await buildAskRequests(some, [GEMMA]);
    const retyped = connectorScript(requests).replace('research copilot', 'research co-pilot');
    expect(altered(readAnswers(await run(retyped, () => answer('Fine.'))), requests)).toHaveLength(some.length);
    const failed = readAnswers(await run(connectorScript(requests), () => { throw new Error('POST /accounts/abc123/ai/v1/chat/completions 429'); }));
    expect(failed[0]).toMatchObject({ text: null, error: 'POST /accounts/-/ai/v1/chat/completions 429' });
  });

  it('counts the cost in Cloudflare neurons from its list price', async () => {
    const [r] = await buildAskRequests([some[0]!], [GEMMA]);
    const tokens = JSON.stringify(r!.body.messages).length / 4;
    expect(neuronEstimate([r!])).toBe(Math.round((tokens * 9_091 + 220 * 27_273) / 1_000_000));
  });
});

describe('the judge requests', () => {
  it('cover the shown answers that need judging, never by their own model, plus saved answers for both judges', async () => {
    const good = (id: string) => CASES.find((c) => c.id === id)!.reference;
    const requests = await buildJudgeRequests(CASES, [
      { case: 'join-uranium', target: GEMMA, text: good('join-uranium'), seconds: 1 },
      { case: 'join-uranium', target: 'groq:openai/gpt-oss-120b', text: good('join-uranium'), seconds: 1 },
      { case: 'join-uranium', target: GLM, text: '', seconds: 1 },
      { case: 'act-watch', target: GEMMA, text: good('act-watch'), seconds: 1 },
    ]);
    expect(requests.filter((r) => r.writer !== 'saved').map((r) => [r.case, r.writer, r.target])).toEqual([['join-uranium', GEMMA, OSS], ['join-uranium', 'groq:openai/gpt-oss-120b', QWEN]]);
    expect(requests.filter((r) => r.writer === 'saved')).toHaveLength(4 * 2 * 2);
    const mine = requests.filter((r) => r.target === OSS);
    const verdict = JSON.stringify({ answered: true, accurate: true, unsupported: [], missing: [], zest: 4, insight: 4, useful: 5 });
    const out = await run(connectorScript(mine), () => answer(verdict));
    expect(altered(readAnswers(out), requests)).toEqual([]);
    expect(readVerdicts(out).find((v) => v.writer === GEMMA)).toMatchObject({ case: 'join-uranium', judge: OSS, verdict: { insight: 4, useful: 5 } });
  });
});

describe('reading answers back', () => {
  it('takes the bake-off results file too, and only its Ask rows', () => {
    const rows = [{ task: 'ask', case: 'scan-has', target: 'groq:openai/gpt-oss-120b', answer: 'It scores 64.', seconds: 2, inputTokens: 1, outputTokens: 2 }, { task: 'chat', case: 'x', target: 'y', answer: 'z', seconds: 1, inputTokens: null, outputTokens: null }];
    expect(readAnswers({ cases: rows })).toEqual([{ case: 'scan-has', target: 'groq:openai/gpt-oss-120b', text: 'It scores 64.', seconds: 2, inputTokens: 1, outputTokens: 2 }]);
    const verdict = { answered: true, accurate: true, unsupported: [], missing: [], zest: 4, insight: 4, useful: 4 };
    expect(readAnswers({ cases: [{ ...rows[0], judge: verdict, judgeTarget: OSS }] })[0]).toMatchObject({ judge: verdict, judgeTarget: OSS });
    expect(readVerdicts({ cases: rows, askJudges: [{ case: 'join-uranium#flat', writer: 'saved', judge: OSS, verdict }] })).toHaveLength(1);
    expect(() => readAnswers({ hello: 1 })).toThrow(/not an answers file/);
    expect(sumOf('a')).not.toBe(sumOf('b'));
  });
});

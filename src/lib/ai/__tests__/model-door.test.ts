import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const answerMock = vi.fn();
vi.mock('@/lib/ai/answer', () => ({ answerWith: (...a: unknown[]) => answerMock(...a) }));
const recordMock = vi.fn();
vi.mock('@/lib/ai/audit', () => ({ recordAiRun: (r: unknown) => recordMock(r), hashInput: (v: unknown) => `h:${JSON.stringify(v).length}` }));

import { askModel, type PromptSpec } from '@/lib/ai/model';
import { PROMPTS } from '@/lib/ai/prompts';

const SPEC: PromptSpec<{ fact: string }, string> = {
  feature: 'daily_brief',
  promptVersion: 'test-v1',
  words: { fact: 'engine' },
  maxTokens: 10,
  budgetTokens: 20,
  render: ({ fact }) => ({ system: 'sys', prompt: fact }),
  check: (text) =>
    text.includes('bad')
      ? { status: 'refused', reason: 'guardrail_block: bad', audited: text }
      : { status: 'ok', value: text.toUpperCase(), audited: text },
};

const creds = { provider: 'openai' as const, apiKey: 'k', source: 'user' as const };
const asker = { creds, identity: 'reader-1' };
const answered = (text: string) => ({ ok: true, text, provider: 'openai', model: 'm', usage: { inputTokens: 3, outputTokens: 4 }, costUsd: null, via: 'user' });

describe('the one door', () => {
  beforeEach(() => {
    answerMock.mockReset();
    recordMock.mockReset();
  });

  it('sends the rendered prompt with the spec limits and records the version and feature', async () => {
    answerMock.mockResolvedValue(answered('fine'));
    const reply = await askModel(SPEC, { fact: 'RSI 41' }, asker);
    expect(reply).toMatchObject({ ok: true, value: 'FINE', via: 'user' });
    // The feature travels with the request, so the call telemetry (src/lib/ai/usage.ts) files it under that feature.
    expect(answerMock).toHaveBeenCalledWith(creds, 'reader-1', { system: 'sys', prompt: 'RSI 41', maxTokens: 10, budgetTokens: 20, component: 'daily_brief' });
    expect(recordMock).toHaveBeenCalledTimes(1);
    expect(recordMock.mock.calls[0][0]).toMatchObject({ feature: 'daily_brief', promptVersion: 'test-v1', status: 'ok', inputTokens: 3, outputTokens: 4 });
  });

  it('never hands back a refused answer, and records the refusal', async () => {
    answerMock.mockResolvedValue(answered('bad words'));
    const reply = await askModel(SPEC, { fact: 'x' }, asker);
    expect(reply).toMatchObject({ ok: false, failed: 'check' });
    expect(JSON.stringify(reply)).not.toContain('bad words');
    expect(recordMock.mock.calls[0][0]).toMatchObject({ status: 'refused', refusalReason: 'guardrail_block: bad' });
  });

  it('records a failed attempt once', async () => {
    answerMock.mockResolvedValue({ ok: false, reason: 'rate_limit', provider: 'openai', model: 'm', via: 'user' });
    const reply = await askModel(SPEC, { fact: 'x' }, asker);
    expect(reply).toMatchObject({ ok: false, failed: 'model', reason: 'rate_limit' });
    expect(recordMock).toHaveBeenCalledTimes(1);
    expect(recordMock.mock.calls[0][0]).toMatchObject({ status: 'error', refusalReason: 'provider:rate_limit' });
  });
});

/**
 * Who may reach a provider. Everything else asks through askModel(), which cannot return an answer
 * that skipped its check or its usage row. The two circle files are the circle's own (they ride the
 * free pool and have not moved yet); take them off this list when they do.
 */
const MAY_CALL_A_PROVIDER = ['src/lib/ai/answer.ts', 'src/lib/ai/free-pool.ts', 'src/lib/circle/converse.ts', 'src/lib/circle/reads.ts'];
/** And who may use answerWith directly: only the door. */
const MAY_CALL_ANSWER_WITH = ['src/lib/ai/model.ts'];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

function importersOf(pattern: RegExp): string[] {
  const root = process.cwd();
  return sources(join(root, 'src'))
    .filter((path) => pattern.test(readFileSync(path, 'utf8')))
    .map((path) => relative(root, path))
    .sort();
}

const importing = (name: string) => new RegExp(`import\\s*\\{[^}]*(?<!type\\s)\\b${name}\\b[^}]*\\}\\s*from`);

describe('no way round the door', () => {
  it('only the door and the circle reach the gateway or the free pool', () => {
    const reach = [...new Set([...importersOf(importing('complete')), ...importersOf(importing('completeFromPool'))])].sort();
    expect(reach.filter((path) => !MAY_CALL_A_PROVIDER.includes(path))).toEqual([]);
  });

  it('only the door uses answerWith', () => {
    expect(importersOf(importing('answerWith'))).toEqual(MAY_CALL_ANSWER_WITH);
  });
});

describe('every prompt says which version it is', () => {
  it('is named <name>-v<n> and no two share a name', () => {
    const versions = Object.values(PROMPTS).map((spec) => spec.promptVersion);
    expect(versions.filter((version) => !/^[a-z]+(?:-[a-z]+)*-v\d+$/.test(version))).toEqual([]);
    expect(new Set(versions).size).toBe(versions.length);
  });
});

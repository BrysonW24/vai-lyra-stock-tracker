import { afterEach, describe, expect, it, vi } from 'vitest';
import { askEndpoint } from '../endpoint';

const question = { endpoint: 'http://127.0.0.1:8080/v1/', model: 'made-up-model', system: 'S', prompt: 'P', maxTokens: 100 };

const answering = (status: number, content: string) => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

afterEach(() => vi.unstubAllGlobals());

describe('asking an OpenAI-compatible endpoint', () => {
  it('sends the model, both messages and room to think, and strips the thinking', async () => {
    const fetchMock = answering(200, '<think>working</think>The facts.');
    expect(await askEndpoint(question)).toBe('The facts.');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:8080/v1/chat/completions');
    const sent = JSON.parse(String(init.body)) as { model: string; messages: Array<{ content: string }>; max_tokens: number };
    expect(sent.model).toBe('made-up-model');
    expect(sent.messages.map((message) => message.content)).toEqual(['S', 'P']);
    expect(sent.max_tokens).toBeGreaterThan(100);
  });

  it('fails loudly on a refusal, so a case never scores as an empty answer by accident', async () => {
    answering(503, '');
    await expect(askEndpoint(question)).rejects.toThrow('endpoint 503');
  });
});

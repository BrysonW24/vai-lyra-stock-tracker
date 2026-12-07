/** One question to any OpenAI-compatible endpoint, as the eval runner asks it. */
import { REASONING_HEADROOM_TOKENS } from '@/lib/ai/free-pool';
import { stripThinking } from '@/lib/ai/gateway';

export interface EndpointQuestion {
  /** The base address, ending /v1. */
  endpoint: string;
  model: string;
  /** A local server ignores it. */
  key?: string;
  system: string;
  prompt: string;
  maxTokens: number;
  temperature?: number;
}

export async function askEndpoint({ endpoint, model, key = 'local', system, prompt, maxTokens, temperature }: EndpointQuestion): Promise<string> {
  const response = await fetch(`${endpoint.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
      max_tokens: maxTokens + REASONING_HEADROOM_TOKENS,
      temperature: temperature ?? 0.3,
    }),
  });
  if (!response.ok) throw new Error(`endpoint ${response.status}`);
  const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return stripThinking(body.choices?.[0]?.message?.content ?? '');
}

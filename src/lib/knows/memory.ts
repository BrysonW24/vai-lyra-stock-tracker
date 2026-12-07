/**
 * The facts Lyra remembers about a signed-in reader, through /api/memory. `off` covers both "the
 * table is not applied" (ready:false) and a deployment without the route: neither is an error.
 */
export interface MemoryFact {
  id: string;
  fact: string;
  source: 'chat' | 'settings';
  createdAt: string;
  expiresAt: string | null;
}

export type Memory = { status: 'off' } | { status: 'unavailable' } | { status: 'ready'; facts: MemoryFact[] };

type Fetch = typeof fetch;

export async function readMemory(fetcher: Fetch = fetch): Promise<Memory> {
  try {
    const response = await fetcher('/api/memory', { cache: 'no-store' });
    if (response.status === 404) return { status: 'off' };
    const body = (await response.json()) as { ok?: boolean; ready?: boolean; facts?: MemoryFact[] };
    if (response.ok && body.ready === false) return { status: 'off' };
    if (!response.ok || !body.ok || !Array.isArray(body.facts)) return { status: 'unavailable' };
    return { status: 'ready', facts: body.facts };
  } catch {
    return { status: 'unavailable' };
  }
}

/** Add a fact (POST) or forget one or all (DELETE). False when it did not land. */
export async function writeMemory(change: { fact: string } | { id: string } | { all: true }, fetcher: Fetch = fetch): Promise<boolean> {
  try {
    const response = await fetcher('/api/memory', {
      method: 'fact' in change ? 'POST' : 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(change),
    });
    return response.ok && ((await response.json()) as { ok?: boolean }).ok === true;
  } catch {
    return false;
  }
}

export function memoryLine(fact: MemoryFact): string {
  const source = fact.source === 'chat' ? 'Told to Lyra in chat' : 'Added in settings';
  const expires = fact.expiresAt ? `, forgotten after ${fact.expiresAt.slice(0, 10)}` : '';
  return `${source} on ${fact.createdAt.slice(0, 10)}${expires}`;
}

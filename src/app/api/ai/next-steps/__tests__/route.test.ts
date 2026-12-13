import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ authenticated: false, loadReaderCard: vi.fn(), client: null as unknown }));
vi.mock('@/lib/api/ai-guard', () => ({
  guardAiRoute: async (request: NextRequest) => ({ ok: true, body: await request.json(), authenticated: mocks.authenticated, aiIncluded: false, identity: 'ip:test' }),
}));
vi.mock('@/lib/ai/card-grounding', () => ({ loadReaderCard: mocks.loadReaderCard }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => mocks.client }));

import { POST } from '@/app/api/ai/next-steps/route';

const ask = async (body: unknown) =>
  (await POST(new NextRequest('http://localhost/api/ai/next-steps', { method: 'POST', body: JSON.stringify(body) })) as NextResponse).json() as Promise<{
    suggestions: string[];
    nextSteps: Array<{ text: string; from: string; symbol?: string }>;
  }>;

const book = { holdings: [{ symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 }], watchlist: [{ symbol: 'ADBE' }] };

beforeEach(() => {
  mocks.authenticated = false;
  mocks.client = null;
  mocks.loadReaderCard.mockReset().mockResolvedValue(null);
});

describe('POST /api/ai/next-steps', () => {
  it('uses the book a Solo browser sends, and none of it when withheld', async () => {
    const sent = await ask({ soloContext: book });
    expect(sent.nextSteps.map((step) => step.symbol).slice(0, 2)).toEqual(['NVDA', 'ADBE']);
    expect(sent.suggestions).toEqual(sent.nextSteps.map((step) => step.text));

    const withheld = await ask({ soloContext: { ...book, withheld: true } });
    expect(JSON.stringify(withheld)).not.toMatch(/NVDA|ADBE|\bmy\b/);
    expect(mocks.loadReaderCard).not.toHaveBeenCalled();
  });

  it('reads an account under its own session: card, noticed names and memory', async () => {
    mocks.authenticated = true;
    mocks.loadReaderCard.mockResolvedValue({ holdings: [{ symbol: 'TXN' }], follows: { watch: [], subjects: ['cybersecurity'], capTiers: [] } });
    const eqs: unknown[][] = [];
    const rowsFor: Record<string, unknown[]> = {
      preference_profiles: [{ profile: { noticed: [{ symbol: 'SWKS', at: new Date().toISOString() }] } }],
      person_facts: [],
    };
    const query = (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const method of ['select', 'order', 'limit', 'or', 'is', 'gt']) chain[method] = () => chain;
      chain.eq = (...args: unknown[]) => (eqs.push([table, ...args]), chain);
      chain.then = (resolve: (value: unknown) => void) => resolve({ data: rowsFor[table], error: null });
      return chain;
    };
    mocks.client = { auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) }, from: query };

    const reply = await ask({});
    expect(reply.nextSteps.map((step) => step.symbol ?? step.from)).toEqual(['TXN', 'SWKS', 'subject']);
    expect(eqs).toContainEqual(['preference_profiles', 'user_id', 'me']);
    expect(eqs).toContainEqual(['person_facts', 'user_id', 'me']);
  });

  it('still answers when the account cannot be read', async () => {
    mocks.authenticated = true;
    mocks.client = { auth: { getUser: async () => { throw new Error('down'); } } };
    expect((await ask({})).suggestions).toHaveLength(3);
  });
});

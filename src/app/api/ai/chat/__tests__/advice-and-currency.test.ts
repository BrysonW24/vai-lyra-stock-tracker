/**
 * Two faults from the live walk: an advice question in Solo got a different answer every try, and
 * chat refused a BHP.AX buy that the trade form recorded.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  body: {} as Record<string, unknown>,
  answerWith: vi.fn(),
  quote: null as unknown,
  account: false,
}));

vi.mock('@/lib/env', async (original) => {
  const real = await original<typeof import('@/lib/env')>();
  return {
    ...real,
    env: new Proxy(real.env, {
      get: (target, key) => (mocks.account && (key === 'NEXT_PUBLIC_SUPABASE_URL' || key === 'NEXT_PUBLIC_SUPABASE_ANON_KEY') ? 'set' : Reflect.get(target, key)),
    }),
  };
});
vi.mock('@/lib/api/ai-guard', () => ({
  guardAiRoute: async () => ({ ok: true, body: mocks.body, authenticated: false, aiIncluded: false, identity: 'ip:203.0.113.7' }),
}));
vi.mock('@/lib/ai/free-pool', () => ({
  freePoolAvailable: () => true,
  poolTargets: () => [{ provider: 'groq', model: 'openai/gpt-oss-120b' }],
}));
vi.mock('@/lib/ai/answer', () => ({ answerWith: mocks.answerWith }));
vi.mock('@/lib/ai/audit', () => ({ recordAiRun: vi.fn(), hashInput: () => 'hash' }));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => null, buildConstraintsBlock: () => '' }));
vi.mock('@/lib/market/quote', () => ({ lookupMarketQuote: async () => mocks.quote }));

import { asksForAdvice } from '@/lib/ai/advice-question';
import { guardProse } from '@/lib/ai/guardrails/prose';
import { POST } from '../route';

interface Reply {
  ok: boolean;
  text: string;
  suggestions: string[];
  action?: { type: string; symbol: string; notional: number; estCashAfter?: number };
}

const ask = async (question: string, extra: Record<string, unknown> = {}): Promise<Reply> => {
  mocks.body = { messages: [{ role: 'user', content: question }], ai: { mode: 'free', provider: 'openai', apiKey: '' }, ...extra };
  return (await (await POST({} as NextRequest)).json()) as Reply;
};

beforeEach(() => {
  mocks.account = false;
  mocks.quote = null;
  mocks.answerWith.mockReset();
});

describe('a question that asks for advice', () => {
  it.each(['should I sell Samsung now?', 'Should I sell Samsung?', 'Is NVDA a buy?', 'What should I buy this week?', 'Is it a good time to sell?', 'sell or hold AMD?', 'would you buy it here?'])(
    'gets one plain refusal and no model: %s',
    async (question) => {
      const reply = await ask(question);
      expect(reply.text.startsWith('Lyra is research only, so I will not tell you whether to buy, sell or hold.')).toBe(true);
      expect(reply.text).toContain('I can show you');
      expect(reply.text).not.toMatch(/draft|guardrail|you'd need/i);
      expect(reply.action).toBeUndefined();
      expect(mocks.answerWith).not.toHaveBeenCalled();
      expect(guardProse(reply.text, [reply.text]).ok).toBe(true);
    },
  );

  it('names a ticker it was asked about, and offers no book when the book stayed on the device', async () => {
    expect((await ask('Should I sell NVDA now?')).text).toContain('what the scan reads for NVDA');
    const withheld = await ask('should I sell Samsung now?', { soloContext: { withheld: true, holdings: [] } });
    expect(withheld.text).not.toContain('your holdings');
    expect(withheld.suggestions).not.toContain('Show my portfolio');
  });

  it.each(['How does the score decide when to buy or sell?', 'Should I have bought NVDA?', 'Should I add NVDA to my watchlist?', 'Is this a buy signal?', 'What should I check before the open?', 'What does the scan look like?'])(
    'is not this: %s',
    (question) => expect(asksForAdvice(question)).toBe(false),
  );
});

describe('logging an ASX buy with cash held in US dollars', () => {
  const bhp = { valid: true, symbol: 'BHP.AX', price: 40, currency: 'AUD' };
  const holding = (cashAvailable: number) => ({ soloContext: { holdings: [], watchlist: [], capital: { cashAvailable, baseCurrency: 'USD' } } });
  const cash = holding(1000);

  it('offers the card with no accounts, as the trade form records it, in A$ and with no cash sum', async () => {
    mocks.quote = bhp;
    const reply = await ask('I bought 10 shares of BHP.AX at $40', cash);
    expect(reply.action).toMatchObject({ type: 'log_trade', symbol: 'BHP.AX', notional: 400 });
    expect(reply.action!.estCashAfter).toBeUndefined();
    expect(reply.text).toContain('A$400.00 in all');
    expect(reply.text).toContain('does not convert currencies');
    expect(reply.text).not.toContain('more than your');
    expect(reply.suggestions).not.toContain('How much cash will I have left?');
  });

  it('says before the card when the saved cash number is too small for the device log to take it', async () => {
    mocks.quote = bhp;
    const reply = await ask('I bought 10 shares of BHP.AX at $40', holding(100));
    expect(reply.text).toContain('It will not record yet');
    expect(reply.text).toContain('$100 USD cash');
  });

  it('still declines on an account deploy, where the database refuses the same buy from the form', async () => {
    mocks.account = true;
    mocks.quote = bhp;
    const reply = await ask('I bought 10 shares of BHP.AX at $40', cash);
    expect(reply.action).toBeUndefined();
    expect(reply.text).toContain("can't log a cross-currency buy");
  });
});

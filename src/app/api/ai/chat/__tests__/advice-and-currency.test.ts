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
// No live prices: whether a price source answers GitHub must not decide which answer these get. Every row is an example, as when none answers.
vi.mock('@/lib/data', async () => {
  const { demoDashboardData } = await import('@/lib/demo-data');
  return { getDashboardData: async () => ({ ...demoDashboardData, mode: 'solo', signals: demoDashboardData.signals.map((row) => ({ ...row, sample: true })) }) };
});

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
    expect(reply.text).toContain('on confirm Lyra converts this at its latest AUD to USD close');
    expect(reply.text).not.toContain('does not convert currencies');
    expect(reply.text).not.toContain('more than your');
    expect(reply.suggestions).not.toContain('How much cash will I have left?');
  });

  it('says before the card that a buy coming to more than the saved cash, once converted, will not be logged', async () => {
    mocks.quote = bhp;
    const reply = await ask('I bought 10 shares of BHP.AX at $40', holding(100));
    expect(reply.text).toContain('does not log it if that is over the $100 USD saved here');
  });

  it('never prices a London name with no quoted currency as dollars, and says the cash will not change', async () => {
    mocks.quote = { valid: true, symbol: 'VOD.L', price: 70 };
    const reply = await ask('I bought 10 shares of VOD.L at 70', cash);
    expect(reply.text).not.toMatch(/\$70|\$700|US\$/);
    expect(reply.text).toContain('Lyra could not tell which currency VOD.L trades in, so your saved cash will not change.');
  });

  it('declines a name of unknown currency on an account deploy, without calling it dollars', async () => {
    mocks.account = true;
    mocks.quote = { valid: true, symbol: 'VOD.L', price: 70 };
    const reply = await ask('I bought 10 shares of VOD.L at 70', cash);
    expect(reply.action).toBeUndefined();
    expect(reply.text).toContain('Lyra could not tell which currency VOD.L trades in');
  });

  it('names no currency for the reader\'s cash when none could be read: it is not called US dollars', async () => {
    mocks.account = true;
    mocks.quote = { valid: true, symbol: 'VOD.L', price: 70 };
    const reply = await ask('I bought 10 shares of VOD.L at 70', { soloContext: { holdings: [], watchlist: [], capital: { cashAvailable: 1000 } } });
    expect(reply.action).toBeUndefined();
    expect(reply.text).toContain('Lyra could not tell which currency VOD.L trades in, so it cannot log it against your cash.');
    expect(reply.text).not.toMatch(/USD|US\$/);
    // With a currency saved, the sentence still names it.
    const named = await ask('I bought 10 shares of VOD.L at 70', cash);
    expect(named.text).toContain('against your USD cash');
  });

  it('decides the currency with no price: a failed quote for a London name is still declined, never carded in dollars', async () => {
    mocks.account = true;
    mocks.quote = null;
    const declined = await ask('I bought 10 shares of VOD.L at 70', cash);
    expect(declined.action).toBeUndefined();
    expect(declined.text).toContain('Lyra could not tell which currency VOD.L trades in');
    mocks.account = false;
    const carded = await ask('I bought 10 shares of VOD.L at 70', cash);
    expect(carded.text).not.toMatch(/\$70|\$700|US\$/);
    expect(carded.text).toContain('Lyra could not tell which currency VOD.L trades in, so your saved cash will not change.');
  });

  it('declines an ASX buy on an account deploy when its quote fails too', async () => {
    mocks.account = true;
    mocks.quote = null;
    const reply = await ask('I bought 10 shares of BHP.AX at $40', cash);
    expect(reply.action).toBeUndefined();
    expect(reply.text).toContain("can't log a cross-currency buy");
  });

  it('still declines on an account deploy, where the database refuses the same buy from the form', async () => {
    mocks.account = true;
    mocks.quote = bhp;
    const reply = await ask('I bought 10 shares of BHP.AX at $40', cash);
    expect(reply.action).toBeUndefined();
    expect(reply.text).toContain("can't log a cross-currency buy");
  });
});

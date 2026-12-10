/** The paper bot's propose path rides the house budget when it uses the hosted key (row 284). */
import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/api/ai-guard', () => ({ guardAiRoute: vi.fn() }));
vi.mock('@/lib/trading/paper-bot', () => ({ proposeBotRun: vi.fn(), executeBotRun: vi.fn() }));
vi.mock('@/lib/ai/credentials', () => ({ resolveAiCredentials: vi.fn() }));
vi.mock('@/lib/ai/budget-tracker', () => ({ chargeHostedBudgetShared: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: vi.fn(async () => null) }));
vi.mock('@/lib/notifications/dispatch', () => ({ dispatchNotificationEvent: vi.fn(async () => {}) }));

import { POST } from '../route';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { resolveAiCredentials } from '@/lib/ai/credentials';
import { chargeHostedBudgetShared } from '@/lib/ai/budget-tracker';
import { proposeBotRun } from '@/lib/trading/paper-bot';

const post = async () => {
  (guardAiRoute as unknown as Mock).mockResolvedValueOnce({
    ok: true, authenticated: true, identity: 'user:1',
    body: { action: 'propose', symbol: 'NVDA', quantity: 10, ai: { provider: 'anthropic', apiKey: '' }, tour: false },
  });
  const res = await POST(new NextRequest('http://localhost/api/trading/paper-bot', { method: 'POST' }));
  return (await res.json()) as Record<string, unknown>;
};

beforeEach(() => {
  process.env.PAPER_BOT_INTENT_SECRET = 'budget-test-secret';
  vi.clearAllMocks();
});

describe('paper-bot propose: hosted key budget', () => {
  it('refuses before the model call when the house budget blocks', async () => {
    (resolveAiCredentials as unknown as Mock).mockReturnValue({ provider: 'anthropic', apiKey: 'hosted', model: 'm', source: 'server' });
    (chargeHostedBudgetShared as unknown as Mock).mockResolvedValue({ decision: 'block' });
    const json = await post();
    expect(json).toMatchObject({ ok: false, reason: 'budget' });
    expect(proposeBotRun).not.toHaveBeenCalled();
  });

  it("does not charge the house for a reader's own key", async () => {
    (resolveAiCredentials as unknown as Mock).mockReturnValue({ provider: 'anthropic', apiKey: 'mine', model: 'm', source: 'user' });
    (proposeBotRun as unknown as Mock).mockResolvedValue({ status: 'blocked', report: { passed: false }, verdict: {} });
    await post();
    expect(chargeHostedBudgetShared).not.toHaveBeenCalled();
    expect(proposeBotRun).toHaveBeenCalled();
  });
});

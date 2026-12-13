/**
 * The paper bot's proposal reads the evidence on the reader's own key or the FREE POOL of open models -
 * never a key Lyra pays for. (Before this the propose button and the command line charged the house
 * budget and rode Lyra's hosted key for an entitled reader; row 284 is superseded.) The verdict is one
 * step in a draft the reader still approves: no verdict means no draft and no approvable token, and the
 * reason is put in words.
 */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

vi.mock('@/lib/api/ai-guard', () => ({ guardAiRoute: vi.fn() }));
vi.mock('@/lib/trading/paper-bot', () => ({ proposeBotRun: vi.fn(), executeBotRun: vi.fn(), runClose: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: vi.fn(async () => null) }));
vi.mock('@/lib/notifications/dispatch', () => ({ dispatchNotificationEvent: vi.fn(async () => {}) }));
vi.mock('@/lib/cache', () => ({ sharedStoreConfigured: () => false, upstashCommand: async () => null }));
vi.mock('@/lib/ai/budget-tracker', () => ({ chargeHostedBudgetShared: vi.fn(async () => ({ decision: 'allow' })) }));

import { POST } from '../route';
import { POST as COMMAND } from '../command/route';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { proposeBotRun } from '@/lib/trading/paper-bot';
import { chargeHostedBudgetShared } from '@/lib/ai/budget-tracker';

const READER = { authenticated: true, aiIncluded: true, identity: 'user:9' };

const propose = async (ai: Record<string, unknown> | undefined, guard = READER) => {
  (guardAiRoute as unknown as Mock).mockResolvedValueOnce({ ok: true, ...guard, body: { action: 'propose', symbol: 'NVDA', quantity: 5, ai, tour: false } });
  const res = await POST(new NextRequest('http://localhost/api/trading/paper-bot', { method: 'POST' }));
  return (await res.json()) as Record<string, unknown>;
};

const command = async (line: string, ai: Record<string, unknown> | undefined, guard = READER) => {
  (guardAiRoute as unknown as Mock).mockResolvedValueOnce({ ok: true, ...guard, body: { line, ai } });
  const res = await COMMAND(new NextRequest('http://localhost/api/trading/paper-bot/command', { method: 'POST' }));
  return (await res.json()) as { ok: boolean; lines: string[] };
};

beforeEach(() => {
  process.env.PAPER_BOT_INTENT_SECRET = 'pool-test-secret';
  vi.clearAllMocks();
  vi.stubEnv('OPENAI_API_KEY', 'sk-house');
  vi.stubEnv('GOOGLE_AI_KEY', 'g-house');
  vi.stubEnv('ANTHROPIC_API_KEY', 'sk-ant-house');
  vi.stubEnv('GROQ_API_KEY', 'groq-free');
  vi.stubEnv('CLOUDFLARE_AI_TOKEN', '');
  vi.stubEnv('VERCEL', '');
});
afterEach(() => vi.unstubAllEnvs());

describe('paper bot propose button on the free pool', () => {
  it('drafts from the pool for an entitled reader, with no house key and no house budget', async () => {
    (proposeBotRun as unknown as Mock).mockResolvedValue({ status: 'research_only', verdict: { readiness: 'research_only' } });
    const json = await propose({ provider: 'openai', apiKey: '' });
    expect(json).toMatchObject({ ok: true, status: 'research_only' });
    const [params] = (proposeBotRun as unknown as Mock).mock.calls[0];
    expect(params.creds).toMatchObject({ source: 'free_pool', apiKey: '' });
    expect(params.identity).toBe('user:9');
    expect(chargeHostedBudgetShared).not.toHaveBeenCalled();
  });

  it("uses the reader's own key when they have one", async () => {
    (proposeBotRun as unknown as Mock).mockResolvedValue({ status: 'research_only', verdict: {} });
    await propose({ provider: 'anthropic', apiKey: 'reader-key' });
    const [params] = (proposeBotRun as unknown as Mock).mock.calls[0];
    expect(params.creds).toMatchObject({ source: 'user', apiKey: 'reader-key' });
  });

  it("says no_key - and never reaches the house key - with no pool and no reader's key", async () => {
    vi.stubEnv('GROQ_API_KEY', '');
    expect(await propose({ provider: 'openai', apiKey: '' })).toEqual({ ok: false, reason: 'no_key' });
    expect(proposeBotRun).not.toHaveBeenCalled();
  });

  it('issues no draft and no approvable token when the verdict could not be read, and says why', async () => {
    (proposeBotRun as unknown as Mock).mockResolvedValue({ status: 'error', error: 'failed_check' });
    const json = await propose({ provider: 'openai', apiKey: '' });
    expect(json).toEqual({ ok: false, reason: 'failed_check' });
    expect(json.token).toBeUndefined();
  });

  it('puts an unscanned symbol into words', async () => {
    (proposeBotRun as unknown as Mock).mockResolvedValue({ status: 'error', error: 'unknown_symbol' });
    const json = await propose({ provider: 'openai', apiKey: '' });
    expect(json.ok).toBe(false);
    expect(String(json.reason)).toMatch(/no scan for NVDA/);
  });
});

describe('paper bot command line on the same resolution', () => {
  it('proposes from the pool for an entitled reader, never the house key', async () => {
    (proposeBotRun as unknown as Mock).mockResolvedValue({ status: 'research_only', verdict: { readiness: 'research_only', reasons: [] } });
    await command('propose NVDA 5', { provider: 'openai', apiKey: '' });
    const [params] = (proposeBotRun as unknown as Mock).mock.calls[0];
    expect(params.creds).toMatchObject({ source: 'free_pool', apiKey: '' });
    expect(params.identity).toBe('user:9');
    expect(chargeHostedBudgetShared).not.toHaveBeenCalled();
  });

  it('ignores a source the client claims', async () => {
    (proposeBotRun as unknown as Mock).mockResolvedValue({ status: 'research_only', verdict: { reasons: [] } });
    await command('propose NVDA 5', { provider: 'openai', apiKey: '', source: 'hosted_openai' });
    const [params] = (proposeBotRun as unknown as Mock).mock.calls[0];
    expect(params.creds.source).toBe('free_pool');
  });

  it('says why in words when the verdict could not be read', async () => {
    (proposeBotRun as unknown as Mock).mockResolvedValue({ status: 'error', error: 'free_pool_exhausted' });
    const json = await command('propose NVDA 5', { provider: 'openai', apiKey: '' });
    expect(json.ok).toBe(false);
    expect(json.lines.join(' ')).toMatch(/free answers are busy or used up/);
    expect(json.lines.join(' ')).not.toContain('free_pool_exhausted');
  });
});

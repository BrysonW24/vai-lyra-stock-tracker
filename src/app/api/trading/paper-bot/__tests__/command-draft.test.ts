/** A typed draft waiting for approval belongs to the page that made it: only that page can approve or fill it. */
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

vi.mock('@/lib/api/ai-guard', () => ({ guardAiRoute: vi.fn() }));
vi.mock('@/lib/trading/paper-bot', () => ({ proposeBotRun: vi.fn(), executeBotRun: vi.fn(), runClose: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: vi.fn(async () => null) }));

import { POST } from '../command/route';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { executeBotRun, proposeBotRun } from '@/lib/trading/paper-bot';
import type { SignedDraft } from '@/lib/trading/paper-bot-commands';

const ONE_ADDRESS = 'ip:203.0.113.9';
const INTENT = { id: 'draft-1', symbol: 'NVDA', side: 'buy', quantity: 10, notionalValue: 1000, status: 'pending_approval' };
const NOTHING = { ok: false, kind: 'nothing' };

interface Answer { ok: boolean; kind: string; lines: string[]; draft?: SignedDraft | null }

/** One open page: it sends back whatever draft it was last given, as PaperBotView does. */
function page(identity = ONE_ADDRESS) {
  const held: { draft: SignedDraft | null } = { draft: null };
  const type = async (line: string, draft: unknown = held.draft ?? undefined): Promise<Answer> => {
    (guardAiRoute as unknown as Mock).mockResolvedValueOnce({ ok: true, authenticated: !identity.startsWith('ip:'), aiIncluded: false, identity, body: { line, draft } });
    const answer = (await (await POST(new NextRequest('http://localhost/api/trading/paper-bot/command', { method: 'POST' }))).json()) as Answer;
    if (answer.draft !== undefined) held.draft = answer.draft;
    return answer;
  };
  return { type, held };
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.PAPER_BOT_INTENT_SECRET = 'draft-test-secret';
  (proposeBotRun as unknown as Mock).mockResolvedValue({ status: 'proposed', intent: INTENT, verdict: { reasons: [], confidence: 0.8 } });
  (executeBotRun as unknown as Mock).mockResolvedValue({ status: 'paper_executed', fill: { side: 'buy', quantity: 10, symbol: 'NVDA', fillPrice: 100, notional: 1000, simulatedFee: 1, simulatedSlippage: 0 } });
});

describe('a typed draft', () => {
  it('is approved and filled by the page that made it, once', async () => {
    const mine = page();
    await mine.type('propose NVDA 10');
    expect(await mine.type('execute')).toMatchObject({ ok: false, kind: 'guard' });
    expect(await mine.type('approve')).toMatchObject({ ok: true, kind: 'approved' });
    expect(await mine.type('execute')).toMatchObject({ ok: true, kind: 'filled' });
    expect((executeBotRun as unknown as Mock).mock.calls[0]![0]).toMatchObject({ id: 'draft-1', quantity: 10, status: 'approved' });
    expect(await mine.type('execute')).toMatchObject(NOTHING);
    expect(executeBotRun).toHaveBeenCalledTimes(1);
  });

  it.each([ONE_ADDRESS, 'reader-1'])('cannot be seen, approved or filled from another page (%s)', async (identity) => {
    const mine = page(identity);
    const theirs = page(identity);
    await mine.type('propose NVDA 10');
    expect(await theirs.type('approve')).toMatchObject(NOTHING);
    await mine.type('approve');
    const answer = await theirs.type('execute');
    expect(answer).toMatchObject(NOTHING);
    expect(answer.lines.join()).not.toContain('NVDA');
    expect(executeBotRun).not.toHaveBeenCalled();
  });

  it('is refused when it was changed, made up, or signed for someone else', async () => {
    const mine = page('reader-1');
    await mine.type('propose NVDA 10');
    const approved = (await mine.type('approve')).draft!;
    for (const draft of [
      { ...approved, intent: { ...approved.intent, quantity: 5000 } },
      { ...approved, intent: { ...approved.intent, symbol: 'TSLA' } },
      { ...approved, token: 'made-up' },
      { intent: null, token: approved.token },
      'approve',
    ]) {
      expect(await mine.type('execute', draft)).toMatchObject(NOTHING);
    }
    expect(await page('reader-2').type('execute', approved)).toMatchObject(NOTHING);
    expect(executeBotRun).not.toHaveBeenCalled();
  });

  it('is approved only by its signature, whatever status the page sends', async () => {
    const mine = page();
    const draft = (await mine.type('propose NVDA 10')).draft!;
    expect(await mine.type('execute', { ...draft, intent: { ...draft.intent, status: 'approved' } })).toMatchObject({ ok: false, kind: 'guard' });
    expect(executeBotRun).not.toHaveBeenCalled();
  });

  it('is kept to try again when nothing was saved, and dropped when that is not known', async () => {
    const mine = page();
    await mine.type('propose NVDA 10');
    await mine.type('approve');
    (executeBotRun as unknown as Mock).mockResolvedValueOnce({ status: 'error', saved: 'not_saved', error: 'Not saved.' });
    expect(await mine.type('execute')).toMatchObject({ ok: false, kind: 'not_saved' });
    expect(mine.held.draft).not.toBeNull();
    (executeBotRun as unknown as Mock).mockResolvedValueOnce({ status: 'error', saved: 'unsure', error: 'Not known.' });
    expect(await mine.type('execute')).toMatchObject({ ok: false, kind: 'unsure' });
    expect(mine.held.draft).toBeNull();
  });
});

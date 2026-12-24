/** A typed draft waiting for approval belongs to the page that made it: only that page can approve or fill it. */
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

vi.mock('@/lib/api/ai-guard', () => ({ guardAiRoute: vi.fn() }));
vi.mock('@/lib/trading/paper-bot', () => ({ proposeBotRun: vi.fn(), executeBotRun: vi.fn(), runClose: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: vi.fn(async () => null) }));

import { POST } from '../command/route';
import { guardAiRoute } from '@/lib/api/ai-guard';
import { executeBotRun, proposeBotRun } from '@/lib/trading/paper-bot';
import { DRAFT_GOOD_FOR_MS, type SignedDraft } from '@/lib/trading/paper-bot-commands';

const ONE_ADDRESS = 'ip:203.0.113.9';
const MADE = Date.parse('2026-12-24T02:00:00Z');
const ID = `intent_NVDA_${MADE}`;
const INTENT = { id: ID, symbol: 'NVDA', side: 'buy', quantity: 10, notionalValue: 1000, status: 'pending_approval' };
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
  vi.useFakeTimers({ now: MADE + 1000, toFake: ['Date'] });
  vi.clearAllMocks();
  process.env.PAPER_BOT_INTENT_SECRET = 'draft-test-secret';
  (proposeBotRun as unknown as Mock).mockResolvedValue({ status: 'proposed', intent: INTENT, verdict: { reasons: [], confidence: 0.8 } });
  (executeBotRun as unknown as Mock).mockResolvedValue({ status: 'paper_executed', fill: { side: 'buy', quantity: 10, symbol: 'NVDA', fillPrice: 100, notional: 1000, simulatedFee: 1, simulatedSlippage: 0 } });
});

afterEach(() => void vi.useRealTimers());

describe('a typed draft', () => {
  it('is approved and filled by the page that made it, once', async () => {
    const mine = page();
    await mine.type('propose NVDA 10');
    expect(await mine.type('execute')).toMatchObject({ ok: false, kind: 'guard' });
    expect(await mine.type('approve')).toMatchObject({ ok: true, kind: 'approved' });
    expect(await mine.type('execute')).toMatchObject({ ok: true, kind: 'filled' });
    expect((executeBotRun as unknown as Mock).mock.calls[0]![0]).toMatchObject({ id: ID, quantity: 10, status: 'approved' });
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
      { ...approved, intent: { ...approved.intent, side: 'sell' } },
      { ...approved, intent: { ...approved.intent, id: `intent_NVDA_${MADE + 60_000}` } },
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

  it('runs out after 15 minutes, before and after it is approved', async () => {
    const mine = page();
    await mine.type('propose NVDA 10');
    const proposed = mine.held.draft;
    const approved = (await mine.type('approve')).draft;
    vi.setSystemTime(MADE + DRAFT_GOOD_FOR_MS + 1);
    for (const [line, draft] of [['approve', proposed], ['execute', approved]] as const) {
      expect(await mine.type(line, draft)).toEqual({ ok: false, kind: 'expired', lines: ['This order is more than 15 minutes old, so `propose` it again.'], draft: null });
    }
    expect(executeBotRun).not.toHaveBeenCalled();
    vi.setSystemTime(MADE + DRAFT_GOOD_FOR_MS);
    expect(await mine.type('execute', approved)).toMatchObject({ ok: true, kind: 'filled' });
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

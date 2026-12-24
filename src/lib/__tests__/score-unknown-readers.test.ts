/**
 * The readers the type checker cannot see: a missing score or change reaches the AI tools, the paper
 * bot's prompt and stored snapshot, the watchlist gate, Solo's blank shell row and WhatsApp as words or
 * as null, never as a bare null for a model to read, a 0, a stand-in 50, or "+0".
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SignalRow } from '@/types/scanner';

vi.mock('@/lib/data', async (original) => ({ ...(await original<object>()), getDashboardData: vi.fn() }));
vi.mock('@/lib/ai/user-context', async (original) => ({ ...(await original<object>()), getUserConstraints: vi.fn() }));
vi.mock('@/lib/ai/run-agent', async (original) => ({ ...(await original<object>()), runTradeReadiness: vi.fn() }));

import { getDashboardData, soloShellRow } from '@/lib/data';
import { demoDashboardData } from '@/lib/demo-data';
import { getUserConstraints } from '@/lib/ai/user-context';
import { runTradeReadiness } from '@/lib/ai/run-agent';
import { readSignals, readTradePlan } from '@/lib/ai/tools';
import { proposeBotRun } from '@/lib/trading/paper-bot';
import { buildLocalWatchlistRows } from '@/lib/local-dashboard';
import { buildWhatsAppMessageForEvent } from '@/lib/notifications/whatsapp-templates';
import { getThemeCompanies } from '@/lib/world-radar';

const base = demoDashboardData.signals[0]!;
const row = (symbol: string, score: number | null, scoreDelta: number | null): SignalRow => ({ ...base, symbol, companyName: symbol, score, scoreDelta, sample: false, close: 50 });

const withSignals = (signals: SignalRow[]) =>
  vi.mocked(getDashboardData).mockResolvedValue({ ...demoDashboardData, signals } as Awaited<ReturnType<typeof getDashboardData>>);

beforeEach(() => vi.clearAllMocks());

describe('the AI tools', () => {
  it('readSignals hands the model words for a missing score and a first scan, never bare nulls', async () => {
    withSignals([row('AAA', 72, 3), row('BBB', 60, null), row('CCC', null, null)]);
    const out = await readSignals();
    const by = Object.fromEntries(out.map((s) => [s.symbol, s]));
    expect(by.AAA).toMatchObject({ score: 72, scoreChange: '+3' });
    expect(by.BBB).toMatchObject({ score: 60, scoreChange: 'first scan' });
    expect(by.CCC).toMatchObject({ score: 'no score yet', scoreChange: 'no score yet' });
    expect(JSON.stringify(out)).not.toContain('null');
  });

  it('readTradePlan stands no 50 in for a missing score: the stage is left out and the plan says what is missing', async () => {
    const company = getThemeCompanies().find((c) => !c.symbol.includes('.'))!;
    vi.mocked(getUserConstraints).mockResolvedValue({ cashAvailable: 10_000, baseCurrency: 'USD', maxPositionSizePct: 20 } as never);
    withSignals([row(company.symbol, null, null)]);
    const result = (await readTradePlan({ symbol: company.symbol, entryPrice: 50, stopPrice: 45 })) as { hasPlan: boolean; missing?: string; plan?: { lifecycleStage?: string } };
    expect(result.hasPlan).toBe(true);
    expect(result.missing).toBe(`${company.symbol} has no score yet, so its lifecycle stage was not worked out and is left out of the plan.`);
    expect(result.plan?.lifecycleStage).toBeUndefined();
  });
});

describe('the paper bot', () => {
  it('blocks a name with no score in code, without asking the model', async () => {
    withSignals([row('CCC', null, null)]);
    const run = await proposeBotRun({ symbol: 'CCC', quantity: 1, creds: {} as never, owner: 'local' });
    expect(run.status).toBe('blocked_missing_evidence');
    expect(runTradeReadiness).not.toHaveBeenCalled();
    expect(JSON.stringify(run.verdict)).toContain('CCC has no score yet');
  });

  it('blocks a share it cannot count in US dollars, without asking the model', async () => {
    withSignals([row('ABBN.SW', 70, 1)]);
    const run = await proposeBotRun({ symbol: 'ABBN.SW', quantity: 1, creds: {} as never, owner: 'local' });
    expect(run.status).toBe('blocked_missing_evidence');
    expect(run.intent).toBeUndefined();
    expect(runTradeReadiness).not.toHaveBeenCalled();
  });

  it('gives the readiness prompt the change in words: a first scan is "first scan", not a null', async () => {
    withSignals([row('BBB', 60, null)]);
    vi.mocked(runTradeReadiness).mockResolvedValue({ ok: true, result: { readiness: 'research_only', reasons: [] }, evidenceIds: [] } as never);
    await proposeBotRun({ symbol: 'BBB', quantity: 1, creds: {} as never, owner: 'local' });
    const snapshot = vi.mocked(runTradeReadiness).mock.calls[0]![0].signalSnapshot;
    expect(snapshot).toMatchObject({ score: 60, scoreChange: 'first scan' });
    expect(Object.values(snapshot)).not.toContain(null);
  });
});

describe('the watchlist gate and Solo shell row', () => {
  it('an unscored name never meets the score gate, even with a target of 0', () => {
    const [watch] = buildLocalWatchlistRows([{ symbol: 'CCC', targetBuyPrice: 100, targetSignalScore: 0 } as never], [row('CCC', null, null)]);
    expect(watch!.signalScore).toBeNull();
    expect(watch!.triggerState).not.toBe('triggered');
  });

  it("Solo's blank shell row is unknown (null), never a 0 score or 0 parts", () => {
    const shell = soloShellRow('ZZZ', 'Zed');
    expect(shell.score).toBeNull();
    expect(shell.scoreDelta).toBeNull();
    expect(Object.values(shell.scoreBreakdown)).toEqual([null, null, null, null, null]);
  });
});

describe('WhatsApp', () => {
  it('sends an unknown change as "change not known", never "+0"', () => {
    const message = buildWhatsAppMessageForEvent({
      id: 'evt-1', type: 'signal_alert', severity: 'high', userId: 'user-1', triggerReason: 'RSI reset', title: 'NVDA', body: 'NVDA turn',
      evidenceRefs: [], relatedEntityType: 'symbol', relatedEntityId: 'NVDA', url: '/tickers/NVDA', relevanceScore: 82,
      dedupeKey: 'k', idempotencyKey: 'i', createdAt: '2026-06-18T01:00:00.000Z',
    });
    if (message.kind !== 'template') throw new Error('expected the signal template');
    const params = message.components[0]!.parameters.map((p) => p.text);
    expect(params[2]).toBe('change not known');
    expect(message.previewText).not.toContain('+0');
    expect(message.previewText).toContain('(change not known vs last scan)');
  });

  it('sends a missing relevance score as "no score yet", never 0', () => {
    const message = buildWhatsAppMessageForEvent({
      id: 'evt-2', type: 'signal_alert', severity: 'high', userId: 'user-1', triggerReason: 'RSI reset', title: 'NVDA', body: 'NVDA turn',
      evidenceRefs: [], relatedEntityType: 'symbol', relatedEntityId: 'NVDA', url: '/tickers/NVDA', relevanceScore: Number.NaN,
      dedupeKey: 'k2', idempotencyKey: 'i2', createdAt: '2026-06-18T01:00:00.000Z',
    });
    if (message.kind !== 'template') throw new Error('expected the signal template');
    expect(message.components[0]!.parameters[1]!.text).toBe('no score yet');
  });
});

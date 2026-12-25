/**
 * Direct buy, trim and exit wording is for the founder's own account only. Everyone else, and Solo
 * always, reads what was measured.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adviceFindings, predictionFindings } from '@/lib/ai/guardrails/engine';
import { directCallsAllowed } from '@/lib/ai/recommend/levels';
import { computeNextBestActions } from '@/lib/next-best-actions';
import { RISK_READ, computePortfolioActions, type PortfolioActionKind, type PortfolioActionsInput } from '@/lib/portfolio-actions';
import type { PortfolioHolding } from '@/types/scanner';

/** The gain and value behind a percentage on 1,000 paid: the loss mark works its own from these. */
const gainOf = (percent = 0) => ({ marketValue: 1000 + percent * 10, unrealisedPnl: percent * 10 });
const mk = (over: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'TST', unrealisedPnlPercent: 0, portfolioWeight: 10, signalScore: 60, scoreDelta: -4, riskState: 'neutral', ...gainOf(over.unrealisedPnlPercent), ...over }) as PortfolioHolding;

const CARDS: Record<PortfolioActionKind, PortfolioActionsInput> = {
  exit_invalidated: { holdings: [mk({ riskState: 'invalidated', unrealisedPnlPercent: -4 })] },
  cut_loss: { holdings: [mk({ unrealisedPnlPercent: -10 })] },
  reduce_risk: { holdings: [mk({ riskState: 'elevated_risk' })] },
  take_profit: { holdings: [mk({ riskState: 'overextended', unrealisedPnlPercent: 50 })] },
  trim_concentration: { holdings: [mk({ portfolioWeight: 45 })] },
  add_opportunity: { holdings: [mk({ riskState: 'opportunity' })] },
  deploy_cash: { holdings: [], cashAvailable: 5000, equity: 10000 },
  goal_behind: { holdings: [], goalBehind: true },
  all_clear: { holdings: [mk({})] },
};

/** Words that tell the reader to do something. */
const INSTRUCTION = /\b(exit|trim|trimming|tighten|bank|decide|consider|review|reduce|cut|sell|buy|add|size|put|hold your|take|taking|increasing|your call|act)\b/i;

const card = (kind: PortfolioActionKind, direct?: boolean) => {
  const found = computePortfolioActions({ ...CARDS[kind], direct }).find((action) => action.kind === kind);
  if (!found) throw new Error(`no ${kind} card`);
  return found;
};

describe.each(Object.keys(CARDS) as PortfolioActionKind[])('%s', (kind) => {
  it('states facts by default', () => {
    const { title, detail } = card(kind);
    const text = `${title}. ${detail}`;
    expect(text).not.toMatch(INSTRUCTION);
    expect(text).not.toMatch(/risk-free|—/);
    expect([...adviceFindings(text), ...predictionFindings(text)]).toEqual([]);
  });

  it('has its own direct form, same card, never "risk-free"', () => {
    const fact = card(kind);
    const call = card(kind, true);
    expect(`${call.title} ${call.detail}`).not.toBe(`${fact.title} ${fact.detail}`);
    expect(`${call.title} ${call.detail}`).not.toMatch(/risk-free/i);
    expect([call.id, call.urgency, call.priority]).toEqual([fact.id, fact.urgency, fact.priority]);
  });
});

describe('the facts', () => {
  it('names whose line was crossed', () => {
    const at = (over: Partial<PortfolioActionsInput>) => computePortfolioActions({ holdings: [mk({ portfolioWeight: 45 })], ...over })[0].detail;
    expect(at({ maxPositionPct: 30 })).toContain('the 30% single-position cap you set');
    expect(at({})).toContain("Lyra's default 20% single-position mark");
  });

  it('gives no score for a name Lyra does not score', () => {
    const [only] = computePortfolioActions({ holdings: [mk({ scanned: false, unrealisedPnlPercent: 30 })] });
    expect(only.detail).toContain('Lyra does not score TST.');
    expect(only.detail).not.toMatch(/Score \d/);
  });

  it('labels every risk state as a reading', () => {
    for (const label of Object.values(RISK_READ)) expect(label).not.toMatch(INSTRUCTION);
  });

  it('keeps instructions off the second card list', () => {
    const cards = computeNextBestActions({
      signals: [],
      portfolio: [{ symbol: 'TST', marketValue: 800, unrealisedPnl: -200 }],
      watchlist: [{ symbol: 'WCH', triggerState: 'triggered' }],
      profile: {},
    } as never);
    const text = cards
      .filter((item) => item.symbol)
      .map((item) => `${item.title}. ${item.detail}`)
      .join(' ');
    expect(text).toContain('TST is down 20%');
    expect(text).not.toMatch(/trim|review|risk-free/i);
  });
});

describe('who may get the direct form', () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is the founder's own signed-in account only", () => {
    vi.stubEnv('FOUNDER_EMAILS', 'owner@example.test');
    expect(directCallsAllowed({ email: 'owner@example.test', solo: false })).toBe(true);
    expect(directCallsAllowed({ email: 'reader@example.test', solo: false })).toBe(false);
    expect(directCallsAllowed({ email: null, solo: false })).toBe(false);
  });

  it('is nobody when no founder is named', () => {
    vi.stubEnv('FOUNDER_EMAILS', '');
    expect(directCallsAllowed({ email: 'owner@example.test', solo: false })).toBe(false);
  });

  it('is never Solo, even for the founder', () => {
    vi.stubEnv('FOUNDER_EMAILS', 'owner@example.test');
    expect(directCallsAllowed({ email: 'owner@example.test', solo: true })).toBe(false);
  });
});

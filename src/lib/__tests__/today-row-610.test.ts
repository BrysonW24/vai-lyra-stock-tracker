import { describe, expect, it } from 'vitest';
import { buildTodayLines, reportNextActions, reportPortfolioActions } from '@/lib/today';
import { computeNextBestActions } from '@/lib/next-best-actions';
import type { SignalRow } from '@/types/scanner';

const avgo = { symbol: 'AVGO', companyName: 'Broadcom', close: 320, status: 'strong_setup', score: 80, scoreDelta: 3, rsi: 42, lastUpdated: '2026-12-10T05:00:00Z' } as unknown as SignalRow;

describe('/today with an empty book (row 610)', () => {
  it('says there are no holdings once: the book line, and no second or third card repeating it', () => {
    const next = reportNextActions(computeNextBestActions({ signals: [], portfolio: [], watchlist: [], profile: { portfolioCount: 0 } }));
    expect(next.some((a) => a.kind === 'add_portfolio')).toBe(false);
    const cockpit = reportPortfolioActions([{ id: 'x', kind: 'all_clear', tone: 'info', priority: 1, title: 't', detail: 'd' } as never], [], null, null);
    expect(cockpit).toEqual([]);
    const lines = buildTodayLines({ mode: 'solo', holdings: [], watchlist: [], watchedSymbols: [], signals: [], events: [], calendarSource: 'sample', now: new Date('2026-12-11T06:00:00Z') } as never);
    const said = lines.filter((l) => /no holdings|no open positions/i.test(l.text)).length;
    expect(said).toBeLessThanOrEqual(1);
  });
});

describe('a strong setup is named as the ticker page names it (row 610)', () => {
  it('says oversold-recovery and the same score, not "momentum"', () => {
    const [action] = computeNextBestActions({ signals: [avgo], portfolio: [], watchlist: [] });
    expect(action.title).toBe('AVGO scores 80 - a strong oversold-recovery setup');
    expect(action.title.toLowerCase()).not.toContain('momentum');
    const [reported] = reportNextActions([action]);
    expect(reported.title).toContain('oversold-recovery');
  });
});

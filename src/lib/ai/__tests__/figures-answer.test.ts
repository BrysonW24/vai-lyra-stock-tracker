/**
 * The figures-only answer: what chat says when no model can answer. Pins that it is built from
 * scanner rows alone, names the tickers the question asked about (else the reader's own book, else
 * the day's brief, else a count of setups), never prints a sample row or sample backdrop as
 * today's, never answers a different question from the one asked, and never hands out a shortlist.
 */
import { describe, expect, it } from 'vitest';
import type { DashboardData, SignalRow } from '@/types/scanner';
import type { DailyBrief } from '@/lib/daily-brief';
import { FIGURES_ONLY_CLOSE, FIGURES_ONLY_LEADS, figuresOnlyAnswer } from '../figures-answer';

const signal = (symbol: string, score: number, extra: Partial<SignalRow> = {}): SignalRow =>
  ({ symbol, score, scoreDelta: 6, status: 'strong_setup', priceChange1d: -4.4, rsi: 41.2, volumeRatio: 1.34, scoredDay: '2026-12-10', priceDay: '2026-12-11', ...extra }) as SignalRow;

const DATA = {
  signals: [signal('NVDA', 82), signal('AMD', 48, { status: 'weakening', scoreDelta: -37, priceChange1d: -17.3 }), signal('CRWD', 91, { status: 'strong_setup' }), signal('MSFT', 60, { status: 'watchlist_setup' })],
  portfolio: [],
  watchlist: [],
} as unknown as DashboardData;

const BRIEF: DailyBrief = {
  headline: 'Risk-off: 60 of 61 names fell.',
  regimeLabel: 'Risk-off',
  regimeTone: 'neg',
  lines: [
    { label: 'Breadth', text: '1 up, 60 down', tone: 'neg' },
    { label: 'Setups', text: '0 strong, 7 on watch', tone: 'warn' },
  ],
};

describe('figuresOnlyAnswer', () => {
  it('prints the engine figures for the tickers the question named', () => {
    const answer = figuresOnlyAnswer('How are NVDA and AMD looking after that fall?', DATA, BRIEF);
    expect(answer.split('\n')).toEqual([
      FIGURES_ONLY_LEADS.used_up,
      '- NVDA: score 82 (+6), strong setup, -4.4% on Fri 11 Dec, RSI 41, volume 1.34x, scored at the Thu 10 Dec close',
      '- AMD: score 48 (-37), weakening, -17.3% on Fri 11 Dec, RSI 41, volume 1.34x, scored at the Thu 10 Dec close',
      FIGURES_ONLY_CLOSE,
    ]);
  });

  it("says a day's move was not read, never +0.0%", () => {
    const unread = { ...DATA, signals: DATA.signals.map((signal) => (signal.symbol === 'NVDA' ? { ...signal, priceChange1d: Number.NaN } : signal)) };
    expect(figuresOnlyAnswer('How is NVDA looking?', unread, BRIEF)).toContain("- NVDA: score 82 (+6), strong setup, day's move not read, RSI 41, volume 1.34x, scored at the Thu 10 Dec close");
  });

  it('gives the price and the score a day each, and says so when one is not known', () => {
    const undated = { ...DATA, signals: [signal('NVDA', 82, { scoredDay: null, priceDay: null })] } as DashboardData;
    expect(figuresOnlyAnswer('How is NVDA looking?', undated, BRIEF)).toContain('-4.4% on a day not known, RSI 41, volume 1.34x, the day of the score not known');
    const unscored = { ...DATA, signals: [signal('NVDA', Number.NaN)] } as DashboardData;
    expect(figuresOnlyAnswer('How is NVDA looking?', unscored, BRIEF)).toMatch(/- NVDA: no score yet.*, volume 1\.34x\n/);
  });

  it('says why there is no written answer: used up is not the same as unavailable', () => {
    expect(figuresOnlyAnswer('NVDA?', DATA, BRIEF, [], 'used_up').split('\n')[0]).toContain('used up');
    const unavailable = figuresOnlyAnswer('NVDA?', DATA, BRIEF, [], 'unavailable').split('\n')[0];
    expect(unavailable).toContain('could not answer just now');
    expect(unavailable).not.toContain('used up');
  });

  it("falls back to the reader's own book when the question names no ticker", () => {
    const answer = figuresOnlyAnswer('how is my book doing?', DATA, BRIEF, ['crwd', 'QQQ', 'MSFT']);
    expect(answer).toContain('- CRWD: score 91');
    expect(answer).toContain('- MSFT: score 60 (+6), watchlist setup');
    expect(answer).not.toContain('QQQ'); // held, but not on the scan: nothing is invented for it
    expect(answer).not.toContain('NVDA');
  });

  it("uses the day's brief when there is no ticker and no book", () => {
    const lines = figuresOnlyAnswer('what happened today?', DATA, BRIEF).split('\n');
    expect(lines.slice(1, 4)).toEqual(['Risk-off: 60 of 61 names fell.', '- Breadth: 1 up, 60 down', '- Setups: 0 strong, 7 on watch']);
  });

  it('counts the setups instead of naming a shortlist when the brief is not live', () => {
    const answer = figuresOnlyAnswer('what happened today?', DATA, null);
    expect(answer.split('\n')[1]).toBe('- On the scan now: 4 names - 2 strong setups, 1 watchlist setup, 1 weakening.');
    // No ticker is offered that the reader did not ask about: a top-three list reads like picks.
    for (const symbol of ['NVDA', 'AMD', 'CRWD', 'MSFT']) expect(answer).not.toContain(symbol);
    expect(answer).not.toContain('Risk-off');
    expect(figuresOnlyAnswer('anything?', { ...DATA, signals: [] } as DashboardData, null)).toContain('No live figures are available right now.');
  });

  it('says so when the scan has nothing live for the ticker asked about - and answers nothing else in its place', () => {
    const answer = figuresOnlyAnswer('What about PLTR?', DATA, BRIEF, ['NVDA']);
    expect(answer.split('\n')).toEqual([
      FIGURES_ONLY_LEADS.used_up,
      '- PLTR: no live figures on the scan right now, so there is nothing to show for it.',
      FIGURES_ONLY_CLOSE,
    ]);
    const mixed = figuresOnlyAnswer('Compare NVDA and PLTR', DATA, BRIEF);
    expect(mixed).toContain('- NVDA: score 82');
    expect(mixed).toContain('- PLTR: no live figures');
  });

  it('never prints a sample row the no-account screen kept when a live recompute failed', () => {
    const data = { ...DATA, signals: [signal('NVDA', 82, { sample: true }), signal('AMD', 48, { status: 'weakening' })] } as DashboardData;
    const asked = figuresOnlyAnswer('How is NVDA?', data, null);
    expect(asked).not.toContain('score 82');
    expect(asked).toContain('- NVDA: no live figures on the scan right now');
    // Nor is it counted, or offered as the reader's own holding.
    expect(figuresOnlyAnswer('what happened?', data, null)).toContain('- On the scan now: 1 name - 1 weakening.');
    expect(figuresOnlyAnswer('my book?', data, null, ['NVDA'])).not.toContain('score 82');
  });

  it('ends with when written answers come back only when the day is known to be spent', () => {
    const last = (...rest: [('used_up' | 'unavailable' | 'not_configured')?, (string | null)?]) => figuresOnlyAnswer('How is NVDA?', DATA, null, [], ...rest).split('\n').at(-1);
    expect(last('used_up', '11am Sydney time')).toBe('Written answers come back at 11am Sydney time.');
    expect(last('used_up')).toBe(FIGURES_ONLY_CLOSE);
    expect(last('unavailable')).toBe(FIGURES_ONLY_CLOSE);
  });

  it('caps how many names it prints', () => {
    const many = { ...DATA, signals: ['NVDA', 'AMD', 'CRWD', 'MSFT', 'ORCL', 'ADBE'].map((symbol, index) => signal(symbol, 90 - index)) } as DashboardData;
    const answer = figuresOnlyAnswer('NVDA AMD CRWD MSFT ORCL ADBE', many, null);
    expect(answer.split('\n').filter((line) => line.startsWith('- ')).length).toBe(4);
  });

  it('says a made-up ticker has no figures, and never shows the reader their own book instead', () => {
    for (const question of ['How is ZZQX doing?', 'what about $ZZQX']) {
      expect(figuresOnlyAnswer(question, DATA, BRIEF, ['NVDA']).split('\n')).toEqual([
        FIGURES_ONLY_LEADS.used_up,
        '- ZZQX: no live figures on the scan right now, so there is nothing to show for it.',
        FIGURES_ONLY_CLOSE,
      ]);
    }
  });

  it('knows any name the scan has, by its company or its short ticker, and says it once', () => {
    const data = { ...DATA, signals: [signal('NWRX', 71, { companyName: 'Northwander' }), signal('QBHZ.AX', 64, { companyName: 'Quillbank' })] } as DashboardData;
    expect(figuresOnlyAnswer('how is Northwander looking?', data, BRIEF, ['QBHZ.AX'])).toContain('- NWRX: score 71');
    for (const question of ['How is QBHZ looking?', 'How is QBHZ.AX looking?']) {
      const lines = figuresOnlyAnswer(question, data, BRIEF).split('\n').filter((line) => line.startsWith('- '));
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain('- QBHZ.AX: score 64');
    }
  });

  it('does not take a short form, or a line typed all in capitals, for a ticker', () => {
    for (const question of ['What does RSI mean for my book?', 'HOW IS MY BOOK DOING', 'Should I SELL my book?', 'How was my book at 4 PM?']) {
      const answer = figuresOnlyAnswer(question, DATA, BRIEF, ['CRWD']);
      expect(answer).toContain('- CRWD: score 91');
      expect(answer).not.toContain('no live figures');
    }
  });
});

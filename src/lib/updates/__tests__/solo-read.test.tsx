// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoloMarketReadView } from '@/components/updates/SoloMarketRead';
import { resetCacheForTests } from '@/lib/cache';
import * as facts from '@/lib/updates/facts';
import { composeSoloRead, loadSoloRead, soloCloseSetups, type SoloRead } from '@/lib/updates/solo-read';

const row = (symbol: string, close: number, prior: number, status: string, priorStatus: string): facts.SessionRow => ({
  symbol,
  category: 'test',
  stock_signals: [
    { candle_time: '2026-12-04T21:00:00Z', signal_score: 70, signal_status: status, volume_ratio: 1 },
    { candle_time: '2026-12-03T21:00:00Z', signal_score: 60, signal_status: priorStatus, volume_ratio: 1 },
  ],
  stock_candles: [
    { candle_time: '2026-12-04T21:00:00Z', close },
    { candle_time: '2026-12-03T21:00:00Z', close: prior },
  ],
});
const session: facts.SessionFacts = {
  session: '2026-12-04',
  listed: 4,
  hash: 'h',
  computedAt: '2026-12-05T02:30:00Z',
  rows: [row('AAA', 110, 100, 'strong_setup', 'watchlist_setup'), row('BBB', 95, 100, 'no_signal', 'strong_setup'), row('CCC', 101, 100, 'watchlist_setup', 'no_signal')],
};

beforeEach(() => resetCacheForTests());
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.restoreAllMocks();
});

describe('Solo market read', () => {
  it('puts the session into figures, with no model prose', () => {
    const read = composeSoloRead(session);
    const lines = read.figures.flatMap((block) => block.lines);
    expect(lines).toContain('3 of 4 listed names read.');
    expect(lines).toContain('2 closed higher, 1 lower, 0 flat.');
    expect(lines).toContain('Middle move +1.0%.');
    expect(lines).toContain('New this session: 1 (AAA).');
    expect(lines).toContain('No longer strong: 1 (BBB).');
    expect(lines).toContain('BBB -5.0%');
    expect(read.prose).toBeNull();
    expect(lines.join(' ')).not.toMatch(/\b(buy|sell)\b/i);
  });

  it('counts a move inside the flat band as flat, the way the written read does (finding F7)', () => {
    // The real rows of 9 December 2026: PTC closed 196.85 against 196.90 (-0.03%, inside the band)
    // and Entegris 147.39 against 147.31 (+0.054%, just outside it).
    const read = composeSoloRead({
      ...session,
      listed: 4,
      rows: [
        row('ENTG', 147.39, 147.31, 'no_signal', 'no_signal'),
        row('PTC', 196.85, 196.9, 'no_signal', 'no_signal'),
        row('BBB', 95, 100, 'no_signal', 'no_signal'),
        row('SAME', 50, 50, 'no_signal', 'no_signal'),
      ],
    });
    const lines = read.figures.flatMap((block) => block.lines);
    expect(lines).toContain('1 closed higher, 1 lower, 2 flat.');
    expect(lines).toContain('ENTG +0.1%');
    expect(lines).toContain('BBB -5.0%');
    // A flat name is in neither list, and nothing prints with a signed zero.
    expect(lines.join(' ')).not.toContain('PTC');
    expect(lines.join(' ')).not.toMatch(/[+-]0\.0%/);
    expect(lines.join(' ')).not.toContain('unchanged');
  });

  it('prints a middle move that rounds to zero with no sign', () => {
    const read = composeSoloRead({
      ...session,
      rows: [row('AAA', 110, 100, 'no_signal', 'no_signal'), row('PTC', 196.85, 196.9, 'no_signal', 'no_signal'), row('BBB', 95, 100, 'no_signal', 'no_signal')],
    });
    expect(read.figures.flatMap((block) => block.lines)).toContain('Middle move 0.0%.');
  });

  it('works a session out once, however many readers ask', async () => {
    vi.spyOn(facts, 'currentSession').mockResolvedValue('2026-12-04');
    const compute = vi.spyOn(facts, 'computeSessionFacts').mockResolvedValue({ ok: true, facts: session });
    const [a, b] = await Promise.all([loadSoloRead(), loadSoloRead()]);
    const c = await loadSoloRead();
    expect([a?.session, b?.session, c?.session]).toEqual(['2026-12-04', '2026-12-04', '2026-12-04']);
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('does not keep a read of an older session for days when the newest session is a later one (row 492)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T11:44:00Z'));
    vi.spyOn(facts, 'currentSession').mockResolvedValue('2026-12-09');
    const compute = vi
      .spyOn(facts, 'computeSessionFacts')
      .mockResolvedValueOnce({ ok: true, facts: session }) // prices came back six days behind: the 4th
      .mockResolvedValue({ ok: true, facts: { ...session, session: '2026-12-09', hash: 'new' } });
    expect((await loadSoloRead())?.session).toBe('2026-12-04');
    // Within the retry window it is not asked again...
    expect((await loadSoloRead())?.session).toBe('2026-12-04');
    expect(compute).toHaveBeenCalledTimes(1);
    // ...and a few minutes later it is, and the right session replaces it.
    vi.setSystemTime(new Date('2026-12-10T11:51:00Z'));
    expect((await loadSoloRead())?.session).toBe('2026-12-09');
    expect(compute).toHaveBeenCalledTimes(2);
    // The right one is then kept.
    expect((await loadSoloRead())?.session).toBe('2026-12-09');
    expect(compute).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('works out again a kept read whose session is not the one it is kept under', async () => {
    const { cacheSet } = await import('@/lib/cache');
    await cacheSet('solo-read:v3:2026-12-09', { ...composeSoloRead(session) }, 4 * 86_400);
    vi.spyOn(facts, 'currentSession').mockResolvedValue('2026-12-09');
    const compute = vi.spyOn(facts, 'computeSessionFacts').mockResolvedValue({ ok: true, facts: { ...session, session: '2026-12-09', hash: 'n' } });
    expect((await loadSoloRead())?.session).toBe('2026-12-09');
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('says data unavailable rather than showing part of a market', async () => {
    vi.spyOn(facts, 'currentSession').mockResolvedValue('2026-12-03');
    const compute = vi.spyOn(facts, 'computeSessionFacts').mockResolvedValue({ ok: false, reason: 'thin', covered: 1, listed: 4 });
    expect(await loadSoloRead()).toBeNull();
    expect(await loadSoloRead()).toBeNull();
    expect(compute).toHaveBeenCalledTimes(1);
    render(<SoloMarketReadView read={null} />);
    expect(screen.getByText(/data unavailable/)).toBeTruthy();
  });

  it('names its source and promises no writer', () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Australia/Sydney' } as Intl.ResolvedDateTimeFormatOptions);
    render(<SoloMarketReadView read={composeSoloRead(session)} />);
    expect(document.body.textContent).toMatch(/Prices worked out 5 Dec.*1:30 pm Sydney time/);
    expect(document.body.textContent).not.toMatch(/UTC/);
    expect(document.body.textContent).toContain('No model writes commentary here.');
    expect(document.body.textContent).not.toContain('published');
  });
});

describe('the close setups Ask Lyra answers from (row 560)', () => {
  it('carries every strong setup at the close with its score, and every name the read covered', () => {
    expect(composeSoloRead(session).closeSetups).toEqual({ session: '2026-12-04', strong: [{ symbol: 'AAA', score: 70 }], covered: ['AAA', 'BBB', 'CCC'] });
  });

  it('works out again a read kept by the build before, which has no close setups', async () => {
    const { cacheSet } = await import('@/lib/cache');
    const { closeSetups: _dropped, ...older } = composeSoloRead({ ...session, session: '2026-12-09' });
    await cacheSet('solo-read:v2:2026-12-09', older, 4 * 86_400);
    vi.spyOn(facts, 'currentSession').mockResolvedValue('2026-12-09');
    const compute = vi.spyOn(facts, 'computeSessionFacts').mockResolvedValue({ ok: true, facts: { ...session, session: '2026-12-09', hash: 'n' } });
    expect((await loadSoloRead())?.closeSetups?.strong).toEqual([{ symbol: 'AAA', score: 70 }]);
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('gives the chat the close setups when the read is ready, and nothing when it is late, failing or older', async () => {
    const read: SoloRead = composeSoloRead(session);
    // The read's figures ride along, so a market question is answered from the read Updates shows.
    expect(await soloCloseSetups(50, async () => read)).toEqual({ ...read.closeSetups, figures: read.figures });
    expect(await soloCloseSetups(10, () => new Promise<SoloRead | null>(() => {}))).toBeNull();
    expect(await soloCloseSetups(50, async () => { throw new Error('yahoo down'); })).toBeNull();
    const { closeSetups: _none, ...older } = read;
    expect(await soloCloseSetups(50, async () => older)).toBeNull();
    expect(await soloCloseSetups(50, async () => null)).toBeNull();
  });
});


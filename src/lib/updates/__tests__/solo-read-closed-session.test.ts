/**
 * A closed session's figures never change, and a new session is not pinned short (18 Dec). Solo's Updates read Wed 16 Dec as 62 names and 4 strong setups at
 * 03:08 Sydney, then as 51 names and 3 strong setups at 09:28, SWKS gone. Thursday's closes were landing name by name,
 * and a name already on Thursday dropped out of Wednesday's count. Updates, Home and Ask all read loadSoloRead.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cacheSet, resetCacheForTests } from '@/lib/cache';
import * as facts from '@/lib/updates/facts';
import type { LiveSession } from '@/lib/live-signals';
import { composeSoloRead, loadSoloRead, soloCloseSetups } from '@/lib/updates/solo-read';

const at = (day: string) => `${day}T21:00:00Z`;
const row = (symbol: string, day: string, before: string, close: number, status: string): facts.SessionRow => ({
  symbol,
  category: 'test',
  stock_signals: [
    { candle_time: at(day), signal_score: status === 'strong_setup' ? 80 : 50, signal_status: status, volume_ratio: 1 },
    { candle_time: at(before), signal_score: 50, signal_status: 'no_signal', volume_ratio: 1 },
  ],
  stock_candles: [
    { candle_time: at(day), close },
    { candle_time: at(before), close: 100 },
  ],
});
const wednesday = (symbols: string[]): facts.SessionFacts => ({
  session: '2026-12-16',
  listed: 4,
  hash: symbols.join(''),
  computedAt: '2026-12-17T16:08:00Z',
  rows: symbols.map((symbol) => row(symbol, '2026-12-16', '2026-12-15', 105, symbol === 'SWKS' || symbol === 'TSM' ? 'strong_setup' : 'watchlist_setup')),
});
const thursday: facts.SessionFacts = {
  session: '2026-12-17',
  listed: 4,
  hash: 'thu',
  computedAt: '2026-12-17T22:37:00Z',
  rows: ['AMD', 'NVDA', 'SWKS', 'TSM'].map((symbol) => row(symbol, '2026-12-17', '2026-12-16', 103, 'watchlist_setup')),
};
const FULL = ['AMD', 'NVDA', 'SWKS', 'TSM'];
// SWKS already has Thursday's close, so a Wednesday worked out again has three names, not four.
const SHRUNK = ['AMD', 'NVDA', 'TSM'];

beforeEach(() => resetCacheForTests());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a closed session's read does not shrink", () => {
  it('keeps showing the read published for the session while the next one is still coming in, then shows the next', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 03:08 Sydney: Wednesday is the newest session, every name is on it, and its read is kept.
    vi.setSystemTime(new Date('2026-12-17T16:08:00Z'));
    vi.spyOn(facts, 'currentSession').mockResolvedValue('2026-12-16');
    const compute = vi.spyOn(facts, 'computeSessionFacts').mockResolvedValue({ ok: true, facts: wednesday(FULL) });
    const published = await loadSoloRead();
    expect(published?.closeSetups?.covered).toEqual(FULL);

    // 09:28 Sydney: Thursday has closed, but most names still read Wednesday and SWKS has left it.
    vi.setSystemTime(new Date('2026-12-17T22:28:00Z'));
    vi.spyOn(facts, 'currentSession').mockResolvedValue('2026-12-17');
    compute.mockResolvedValue({ ok: true, facts: wednesday(SHRUNK) });
    const later = await loadSoloRead();
    expect(later?.session).toBe('2026-12-16');
    expect(later?.closeSetups?.covered).toEqual(FULL);
    expect(later?.closeSetups?.strong.map((setup) => setup.symbol)).toEqual(['SWKS', 'TSM']);
    expect(later?.figures).toEqual(published?.figures);
    // Ask answers from the same figures as Updates.
    expect((await soloCloseSetups())?.covered).toEqual(FULL);

    // 09:37 Sydney: the names are on Thursday, and its read replaces Wednesday's.
    vi.setSystemTime(new Date('2026-12-17T22:37:00Z'));
    compute.mockResolvedValue({ ok: true, facts: thursday });
    expect((await loadSoloRead())?.session).toBe('2026-12-17');
  });

  it('still shows a read of the session before when none was kept for it, and asks again in minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-17T22:28:00Z'));
    vi.spyOn(facts, 'currentSession').mockResolvedValue('2026-12-17');
    const compute = vi.spyOn(facts, 'computeSessionFacts').mockResolvedValue({ ok: true, facts: wednesday(SHRUNK) });
    expect((await loadSoloRead())?.closeSetups?.covered).toEqual(SHRUNK);
    vi.setSystemTime(new Date('2026-12-17T22:37:00Z'));
    compute.mockResolvedValue({ ok: true, facts: thursday });
    expect((await loadSoloRead())?.session).toBe('2026-12-17');
  });

  it('never takes a kept read of another session, or a failed one, as the published read', async () => {
    await cacheSet('solo-read:v3:2026-12-16', { ...composeSoloRead(thursday) }, 4 * 86_400);
    vi.spyOn(facts, 'currentSession').mockResolvedValue('2026-12-17');
    vi.spyOn(facts, 'computeSessionFacts').mockResolvedValue({ ok: true, facts: wednesday(SHRUNK) });
    const read = await loadSoloRead();
    expect(read?.session).toBe('2026-12-16');
    expect(read?.closeSetups?.covered).toEqual(SHRUNK);
  });
});

describe('a new session is pinned only once its closes have stopped arriving', () => {
  const thursdayOf = (symbols: string[]): facts.SessionFacts => ({
    ...thursday,
    hash: symbols.join(''),
    rows: thursday.rows.filter((row) => symbols.includes(row.symbol)),
  });

  it('keeps a read on the short retry while a name is still on the session before, so its count grows and is then pinned', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Thursday closed at 21:00 UTC; at 22:28 three names have its close and NVDA is still on Wednesday.
    vi.setSystemTime(new Date('2026-12-17T22:28:00Z'));
    vi.spyOn(facts, 'currentSession').mockResolvedValue('2026-12-17');
    const compute = vi.spyOn(facts, 'computeSessionFacts').mockResolvedValue({ ok: true, facts: thursdayOf(['AMD', 'SWKS', 'TSM']), waiting: ['NVDA'] });
    expect((await loadSoloRead())?.closeSetups?.covered).toEqual(['AMD', 'SWKS', 'TSM']);
    // Within the retry window it is not asked again; after it, the last name has arrived.
    expect((await loadSoloRead())?.closeSetups?.covered).toEqual(['AMD', 'SWKS', 'TSM']);
    expect(compute).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date('2026-12-17T22:37:00Z'));
    compute.mockResolvedValue({ ok: true, facts: thursdayOf(FULL) });
    expect((await loadSoloRead())?.closeSetups?.covered).toEqual(FULL);
    // Every name is in: it is pinned, and not worked out again.
    vi.setSystemTime(new Date('2026-12-18T05:00:00Z'));
    expect((await loadSoloRead())?.closeSetups?.covered).toEqual(FULL);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('pins it anyway a few hours after the close, so a name that never arrives does not keep it retrying', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 02:00 UTC is five hours after Thursday's close, and NVDA (halted) still has no Thursday close.
    vi.setSystemTime(new Date('2026-12-18T02:00:00Z'));
    vi.spyOn(facts, 'currentSession').mockResolvedValue('2026-12-17');
    const compute = vi.spyOn(facts, 'computeSessionFacts').mockResolvedValue({ ok: true, facts: thursdayOf(['AMD', 'SWKS', 'TSM']), waiting: ['NVDA'] });
    await loadSoloRead();
    vi.setSystemTime(new Date('2026-12-18T07:00:00Z'));
    expect((await loadSoloRead())?.closeSetups?.covered).toEqual(['AMD', 'SWKS', 'TSM']);
    expect(compute).toHaveBeenCalledTimes(1);
    // 12h after the close the volume has settled: worked out once more (solo-read-final-volume.test.ts), and no more.
    vi.setSystemTime(new Date('2026-12-18T09:00:00Z'));
    await loadSoloRead();
    expect((await loadSoloRead())?.closeSetups?.covered).toEqual(['AMD', 'SWKS', 'TSM']);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('names the names still on the session before, and never the ones already past it', () => {
    const live = (symbol: string, day: string): LiveSession => ({
      symbol,
      session: { time: at(day), close: 101, score: 50, status: 'no_signal', volumeRatio: 1 },
      prior: { time: at('2026-12-15'), close: 100, score: 50, status: 'no_signal', volumeRatio: 1 },
    });
    const name = (symbol: string) => ({ symbol, category: 'test' });
    const result = facts.assembleFacts(
      [
        { name: name('AMD'), live: live('AMD', '2026-12-17') },
        { name: name('TSM'), live: live('TSM', '2026-12-17') },
        { name: name('SWKS'), live: live('SWKS', '2026-12-17') },
        { name: name('NVDA'), live: live('NVDA', '2026-12-16') },
        { name: name('ZZZ'), live: null },
      ],
      '2026-12-17T22:28:00Z',
    );
    expect(result.ok && result.facts.session).toBe('2026-12-17');
    expect(result.ok && result.waiting).toEqual(['NVDA']);
    // The facts the writer reads are unchanged: no new field in them.
    expect(result.ok && Object.keys(result.facts).sort()).toEqual(['computedAt', 'hash', 'listed', 'rows', 'session']);
  });
});

describe('between two sessions, when neither has enough names yet', () => {
  it('shows the read published last, dated, instead of nothing, and asks again in minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-17T16:08:00Z'));
    vi.spyOn(facts, 'currentSession').mockResolvedValue('2026-12-16');
    const compute = vi.spyOn(facts, 'computeSessionFacts').mockResolvedValue({ ok: true, facts: wednesday(FULL) });
    await loadSoloRead();

    // Half the names have Thursday's close, half still Wednesday's: neither reaches the coverage a read needs.
    vi.setSystemTime(new Date('2026-12-17T22:15:00Z'));
    vi.spyOn(facts, 'currentSession').mockResolvedValue('2026-12-17');
    compute.mockResolvedValue({ ok: false, reason: 'thin', covered: 2, listed: 4 });
    const between = await loadSoloRead();
    expect(between?.session).toBe('2026-12-16');
    expect(between?.closeSetups?.covered).toEqual(FULL);
    expect((await soloCloseSetups())?.covered).toEqual(FULL);

    vi.setSystemTime(new Date('2026-12-17T22:37:00Z'));
    compute.mockResolvedValue({ ok: true, facts: thursday });
    expect((await loadSoloRead())?.session).toBe('2026-12-17');
  });
});

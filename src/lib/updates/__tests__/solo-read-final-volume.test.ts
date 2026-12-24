/**
 * Solo's read of a session is worked out once more after the volume has settled, so it cannot keep a score
 * the pages no longer show (the published read has the same rule: refresh.ts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCacheForTests } from '@/lib/cache';
import * as facts from '@/lib/updates/facts';
import { loadSoloRead, soloCloseSetups } from '@/lib/updates/solo-read';

const SESSION = '2026-12-18';
const at = (day: string) => `${day}T14:30:00Z`;
const worked = (score: number, computedAt: string): facts.SessionFacts => ({
  session: SESSION,
  listed: 1,
  hash: String(score),
  computedAt,
  rows: [
    {
      symbol: 'GTLB',
      category: 'test',
      stock_signals: [
        { candle_time: at(SESSION), signal_score: score, signal_status: score >= 80 ? 'strong_setup' : 'watchlist_setup', volume_ratio: 1 },
        { candle_time: at('2026-12-17'), signal_score: 50, signal_status: 'no_signal', volume_ratio: 1 },
      ],
      stock_candles: [
        { candle_time: at(SESSION), close: 105 },
        { candle_time: at('2026-12-17'), close: 100 },
      ],
    },
  ],
});
const strong = async () => (await loadSoloRead())?.closeSetups?.strong.map((setup) => setup.score);

beforeEach(() => {
  resetCacheForTests();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.spyOn(facts, 'currentSession').mockResolvedValue(SESSION);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function pinnedSoonAfterTheClose() {
  vi.setSystemTime(new Date('2026-12-18T22:37:00Z'));
  const compute = vi.spyOn(facts, 'computeSessionFacts').mockResolvedValue({ ok: true, facts: worked(75, '2026-12-18T22:37:00Z') });
  expect(await strong()).toEqual([]);
  return compute;
}

describe("Solo's read after the volume has settled", () => {
  it('is worked out once more, says so when a score moved, and not a third time', async () => {
    const compute = await pinnedSoonAfterTheClose();
    vi.setSystemTime(new Date('2026-12-19T09:00:00Z'));
    compute.mockResolvedValue({ ok: true, facts: worked(80, '2026-12-19T09:00:00Z') });
    expect(await strong()).toEqual([80]);
    const again = await loadSoloRead();
    expect(again?.updatedAt).toBe('2026-12-19T09:00:00Z');
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('says nothing changed when nothing did', async () => {
    const compute = await pinnedSoonAfterTheClose();
    vi.setSystemTime(new Date('2026-12-19T09:00:00Z'));
    compute.mockResolvedValue({ ok: true, facts: worked(75, '2026-12-19T09:00:00Z') });
    expect((await loadSoloRead())?.updatedAt).toBeUndefined();
    await loadSoloRead();
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('keeps the read and waits a few minutes when the prices cannot be read', async () => {
    const compute = await pinnedSoonAfterTheClose();
    vi.setSystemTime(new Date('2026-12-19T09:00:00Z'));
    compute.mockRejectedValue(new Error('down'));
    expect(await strong()).toEqual([]);
    expect(await strong()).toEqual([]);
    expect(compute).toHaveBeenCalledTimes(2);
    vi.setSystemTime(new Date('2026-12-19T09:06:00Z'));
    compute.mockResolvedValue({ ok: true, facts: worked(80, '2026-12-19T09:06:00Z') });
    expect(await strong()).toEqual([80]);
  });

  it('answers from the kept read while a slow rework runs, and takes the new one when it lands', async () => {
    const compute = await pinnedSoonAfterTheClose();
    vi.setSystemTime(new Date('2026-12-19T09:00:00Z'));
    let land!: (result: facts.SessionFactsResult) => void;
    compute.mockReturnValue(new Promise((resolve) => (land = resolve)));
    expect((await soloCloseSetups())?.covered).toEqual(['GTLB']);
    expect(await strong()).toEqual([]);
    expect(compute).toHaveBeenCalledTimes(2);
    land({ ok: true, facts: worked(80, '2026-12-19T09:00:00Z') });
    await vi.waitFor(async () => expect(await strong()).toEqual([80]));
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('works a first read made after the settle time out once more when its prices were read before it', async () => {
    // Nobody opened Solo until the morning, and the price source still held a copy read soon after the close.
    vi.setSystemTime(new Date('2026-12-19T09:00:00Z'));
    const compute = vi.spyOn(facts, 'computeSessionFacts').mockResolvedValue({ ok: true, facts: worked(75, '2026-12-19T09:00:00Z'), early: ['GTLB'] });
    expect(await strong()).toEqual([]);
    vi.setSystemTime(new Date('2026-12-19T09:06:00Z'));
    compute.mockResolvedValue({ ok: true, facts: worked(80, '2026-12-19T09:06:00Z') });
    expect(await strong()).toEqual([80]);
    // Settled now: not worked out a third time.
    await loadSoloRead();
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('keeps the read when a name still has prices from before the volume settled', async () => {
    const compute = await pinnedSoonAfterTheClose();
    vi.setSystemTime(new Date('2026-12-19T09:00:00Z'));
    compute.mockResolvedValue({ ok: true, facts: worked(75, '2026-12-19T09:00:00Z'), early: ['GTLB'] });
    expect(await strong()).toEqual([]);
    vi.setSystemTime(new Date('2026-12-19T09:06:00Z'));
    compute.mockResolvedValue({ ok: true, facts: worked(80, '2026-12-19T09:06:00Z') });
    expect(await strong()).toEqual([80]);
  });
});

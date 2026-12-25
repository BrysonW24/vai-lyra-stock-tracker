/** The risk line on Home's goal card: from the closes the name was scored on, and never "all clear" when they were not read. */
import { afterEach, describe, expect, it, vi } from 'vitest';

const closes = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@/lib/live-signals', () => ({ recentCloses: closes.read }));
import { readFallRisk } from '@/lib/trading/fall-risk';

afterEach(() => { vi.useRealTimers(); closes.read.mockReset(); });

describe("the goal card's risk line", () => {
  it('is the biggest fall in the year, in the share’s own currency, past a day with no close', async () => {
    closes.read.mockResolvedValue([{ day: '2025-12-29', close: 80 }, { day: '2026-07-14', close: 100 }, { day: '2026-08-03', close: null }, { day: '2026-10-09', close: 75 }, { day: '2026-12-24', close: 90 }]);
    expect(await readFallRisk('BHP.AX', '2026-12-26')).toEqual({ fact: 'Its biggest fall in the past year was 25%, July to October.', from: 'A$100.00 on 14 July to A$75.00 on 9 Oct (Yahoo).' });
    expect(closes.read).toHaveBeenCalledWith('BHP.AX', 365);
  });

  it('says it could not check when the closes were not read, failed, or took too long', async () => {
    const unread = 'Lyra could not check what could go wrong.';
    closes.read.mockResolvedValue(null);
    expect((await readFallRisk('NVDA', '2026-12-26')).fact).toBe(unread);
    closes.read.mockRejectedValue(new Error('down'));
    expect((await readFallRisk('NVDA', '2026-12-26')).fact).toBe(unread);
    vi.useFakeTimers();
    closes.read.mockReturnValue(new Promise(() => {}));
    const slow = readFallRisk('NVDA', '2026-12-26');
    await vi.advanceTimersByTimeAsync(1_500);
    expect((await slow).fact).toBe(unread);
  });
});

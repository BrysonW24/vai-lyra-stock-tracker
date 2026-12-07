// @vitest-environment jsdom
/** The age label already ends in "ago", so the line around it must not add the word again. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SignalEventsPanel } from '@/components/SignalEventsPanel';
import { EVENT_META, buildEventStories, type SignalEventStory } from '@/lib/signal-events';

vi.mock('@/lib/signal-events', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/signal-events')>()),
  buildEventStories: vi.fn(),
}));

afterEach(cleanup);

function story(ageHours: number): SignalEventStory {
  return {
    id: 'TEST:macd_bull_cross:2026-12-07',
    symbol: 'TEST',
    companyName: 'Test Co',
    type: 'macd_bull_cross',
    detectedAt: '2026-12-07T00:00:00Z',
    pinnedUntil: '2026-12-08T00:00:00Z',
    closeAtDetection: 10,
    scoreAtDetection: 50,
    rsiAtDetection: 45,
    histAtDetection: 0.1,
    meta: EVENT_META.macd_bull_cross,
    ageHours,
    hoursRemaining: 20,
    priceMovePct: 1,
    scoreMove: 2,
    confirming: true,
  };
}

describe('SignalEventsPanel age line', () => {
  it.each([
    [1 / 60, '1m ago'],
    [3.5, '3h ago'],
  ])('says "ago" once at %s hours old', (hours, label) => {
    vi.mocked(buildEventStories).mockReturnValue([story(hours)]);
    render(<SignalEventsPanel signals={[]} />);
    const line = screen.getByText(/Since the event/).textContent;
    expect(line).toContain(`${label} · 20h left`);
    expect(line?.match(/\bago\b/g)).toHaveLength(1);
  });
});

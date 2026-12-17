// @vitest-environment jsdom
/**
 * Lyra-walk, 17 Dec: Updates said "Today's read is unavailable right now. The figures below are from
 * Tue 15 Dec" in red while Home spoke of Wednesday. The notice names the session whose read is missing
 * and the one shown, and it is amber: nothing broke.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MarketReadView } from '@/components/updates/MarketReadView';

afterEach(cleanup);

const read = { kind: 'market_read', session: '2026-12-15', factsHash: 'h', publishedAt: '2026-12-15T21:40:00Z', figures: [], prose: null, proseNote: null, writer: null } as never;

describe('Updates when the newest read is not out', () => {
  it('names the missing session and the one shown, in an amber notice', () => {
    // Thu 17 Dec 4pm Sydney: Wed 16 Dec has closed in New York, the newest read is Tue 15 Dec.
    render(<MarketReadView read={read} available now={new Date('2026-12-17T05:00:00Z')} />);
    const notice = screen.getByRole('status');
    // Sentences keeps the last words of a line together with no-break spaces.
    const words = notice.textContent?.replace(/\u00a0/g, ' ');
    expect(words).toContain('No checked read for Wed 16 Dec yet.');
    expect(words).toContain('The figures below are from Tue 15 Dec.');
    expect(notice.className).toContain('bg-accent-tint');
    expect(notice.className).not.toContain('bg-negative-tint');
    expect(screen.queryByText(/Today's read is unavailable/)).toBeNull();
  });
});

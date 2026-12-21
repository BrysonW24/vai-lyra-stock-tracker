// @vitest-environment jsdom
/** Show all is kept in the address, so Back from a name's own page returns to the whole list, not to its first six. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

import { EmergingWinnerView } from '@/components/emerging-winner/EmergingWinnerView';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

const passed = DEMO_QUEUE.queue.find((r) => r.surfaced)!;
const run = { ...DEMO_QUEUE, demo: false, queue: Array.from({ length: 9 }, (_, i) => ({ ...passed, symbol: `NAME${i}` })) };
const rows = () => within(screen.getByRole('list', { name: 'Ranked names' })).getAllByRole('link');

describe('Show all on Rising names', () => {
  it('stays open when the reader comes back to the list', () => {
    window.history.replaceState(null, '', '/emerging-winners');
    render(<EmergingWinnerView queue={run} />);
    expect(rows()).toHaveLength(6);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 9' }));
    expect(rows()).toHaveLength(9);
    // Off to a name's page, then Back: the list is drawn again from its address.
    cleanup();
    render(<EmergingWinnerView queue={run} />);
    expect(rows()).toHaveLength(9);
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
  });
});

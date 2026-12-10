// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CheckInCard } from '@/components/preferences/CheckInCard';

vi.mock('@/lib/usage-store', () => ({ getUsage: () => ({ firstSeen: '2026-01-01T00:00:00Z', sessions: 9 }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const account = (body: unknown, ok = true) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: ok ? 200 : 401 })));

describe('the check-in card on a second device', () => {
  it('stays away when the account already answered', async () => {
    account({ ok: true, stored: true, profile: { checkIn: { at: '2026-12-01T00:00:00Z', ticks: ['look'] } } });
    render(<CheckInCard />);
    await waitFor(() => expect(screen.queryByLabelText('Check-in')).toBeNull());
  });

  it('asks a reader who has not answered, and one who is signed out', async () => {
    account({ ok: true, stored: false, profile: { checkIn: null } });
    render(<CheckInCard />);
    expect(await screen.findByLabelText('Check-in')).toBeTruthy();
    cleanup();
    account({ ok: false }, false);
    render(<CheckInCard />);
    expect(await screen.findByLabelText('Check-in')).toBeTruthy();
  });
});

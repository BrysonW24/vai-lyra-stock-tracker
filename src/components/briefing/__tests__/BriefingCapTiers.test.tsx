// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import { briefingFromRow } from '@/lib/briefing';
import { BriefingView, useBriefingCapTiers } from '../BriefingView';

vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock('@/lib/updates/use-company-sizes', () => ({ useCompanySizes: () => (symbol: string) => symbol === 'AMD' ? 'small' : 'mega' }));

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', { value: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  }, configurable: true });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const savedProfile = (capTiers: string[]) => vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, stored: true, profile: { capTiers } }) });

function briefing() {
  return briefingFromRow({ payload: { date: '2026-12-11', items: [{
    headline: 'AMD chip order', theme: 'semiconductors', desk: 'news', listed: true,
    what_happened: 'A customer ordered chips.', why_it_matters: 'Capacity.', risks: 'Timing.',
    lyra_symbols: ['AMD'], sources: [{ label: 'Source', url: 'https://example.com/amd' }],
  }] } })!;
}

describe('Briefing cap-tier source (row 330)', () => {
  it('uses the saved account choice on a fresh device and orders the visible briefing', async () => {
    const fetcher = savedProfile(['small']);
    vi.stubGlobal('fetch', fetcher);
    render(<BriefingView briefings={[briefing()]} source="live" book={{ mode: 'account', symbols: [] }} />);
    await waitFor(() => expect(screen.getByText(/1 item about the company sizes you chose/)).toBeTruthy());
    expect(fetcher).toHaveBeenCalledWith('/api/preferences', { cache: 'no-store' });
  });

  it('does not let another device choice override the signed-in account', async () => {
    window.localStorage.setItem('lyra.preferences.v1', JSON.stringify({ capTiers: ['mega'] }));
    vi.stubGlobal('fetch', savedProfile(['small']));
    const { result } = renderHook(() => useBriefingCapTiers('account'));
    await waitFor(() => expect(result.current).toEqual(['small']));
  });

  it('keeps Solo device choices local and fails open for an unreadable account', async () => {
    window.localStorage.setItem('lyra.preferences.v1', JSON.stringify({ capTiers: ['mega'] }));
    const fetcher = vi.fn().mockRejectedValue(new Error('offline'));
    vi.stubGlobal('fetch', fetcher);
    const device = renderHook(() => useBriefingCapTiers('device'));
    expect(device.result.current).toEqual(['mega']);
    expect(fetcher).not.toHaveBeenCalled();
    device.unmount();
    const account = renderHook(() => useBriefingCapTiers('account'));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    expect(account.result.current).toEqual([]);
  });
});

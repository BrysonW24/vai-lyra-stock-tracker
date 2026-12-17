// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PushNotificationSetup } from '@/components/notifications/PushNotificationSetup';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('saving settings during a timed snooze', () => {
  it('sends no mute, so the snooze keeps its end time', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    const patches: Array<Record<string, unknown>> = [];
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') patches.push(JSON.parse(init.body as string).preferences);
      // A snoozed account reads as muted until the snooze ends.
      return new Response(JSON.stringify({ ok: true, preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, muteAll: true }, channels: [] }));
    });
    render(<PushNotificationSetup />);
    const [save] = await screen.findAllByRole('button', { name: /save preferences/i });
    await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(false));
    const holdings = await screen.findByRole('switch', { name: 'My holdings' });
    await waitFor(() => expect(holdings.getAttribute('aria-checked')).toBe('true'));
    fireEvent.click(holdings);
    fireEvent.click(save);
    await waitFor(() => expect(patches.length).toBe(1));
    expect(patches[0]).toEqual({ portfolioMovementAlerts: false });
    expect(patches[0]).not.toHaveProperty('muteAll');
    expect(patches[0]).not.toHaveProperty('mutedUntil');
  });
});

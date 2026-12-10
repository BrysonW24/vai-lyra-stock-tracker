// @vitest-environment jsdom
/** Setup and opening events: sent with an account; without one no request is made. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InteractionEvent } from '@/lib/twin/capture';

const hoisted = vi.hoisted(() => ({ account: false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => hoisted.account,
  createSupabaseBrowserClient: () => ({ auth: { updateUser: async () => ({ error: null }) } }),
}));

import OnboardingPage from '@/app/onboarding/page';
import { captureInteraction } from '@/lib/twin/capture';

let sent: string[] = [];

beforeEach(() => {
  sent = [];
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
  });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('fetch', async (url: string) => {
    sent.push(url);
    return new Response(JSON.stringify({ ok: true }));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// Each case has its own id: an event is only captured once per page load.
const events: InteractionEvent[] = [
  { eventType: 'session_open' },
  { eventType: 'ticker_open', entityType: 'ticker', entityId: 'AMD' },
  { eventType: 'theme_open', entityType: 'theme', entityId: 'chips' },
  { eventType: 'drawer_open', entityType: 'candidate', entityId: 'ABC' },
  { eventType: 'convergence_expand', entityType: 'convergence', entityId: 'XYZ' },
];

describe.each(events)('$eventType', (event) => {
  it('is not sent without an account, and is with one', () => {
    hoisted.account = false;
    captureInteraction({ ...event, entityId: `${event.entityId}-solo` });
    expect(sent).toEqual([]);

    hoisted.account = true;
    captureInteraction({ ...event, entityId: `${event.entityId}-account` });
    expect(sent).toEqual(['/api/interaction']);
  });
});

describe('the setup step event', () => {
  const answerOne = async () => {
    window.history.replaceState(null, '', '/onboarding?beat=watchlist');
    render(<OnboardingPage />);
    fireEvent.click(await screen.findByText(/^continue$/i));
    await waitFor(() => expect(window.location.search).toBe('?beat=profile'));
  };

  it('is not sent without an account', async () => {
    hoisted.account = false;
    await answerOne();
    expect(sent).not.toContain('/api/activation');
  });

  it('is sent with one', async () => {
    hoisted.account = true;
    await answerOne();
    expect(sent).toContain('/api/activation');
  });
});

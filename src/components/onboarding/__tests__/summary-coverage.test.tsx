// @vitest-environment jsdom
/** The setup summary states only what the mode it is shown in really does. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SetupSummaryCard } from '@/components/onboarding/SetupSummaryCard';

const account = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => account.on }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const state = { watchlist: [], portfolio: [] } as never;
const show = () => render(<SetupSummaryCard state={state} onFinish={() => {}} />);

describe('setup summary coverage', () => {
  it('promises no schedule on Solo and reads no count', () => {
    account.on = false;
    const read = vi.fn();
    vi.stubGlobal('fetch', read);
    const { container } = show();
    expect(container.textContent).toContain('a few US tech names from daily prices');
    expect(container.textContent).toContain('Solo does not send alerts. Open Lyra to see changes.');
    expect(container.textContent).not.toMatch(/hourly/i);
    expect(read).not.toHaveBeenCalled();
  });

  it('states the scored count on an account, without calling every name tech', async () => {
    account.on = true;
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, count: 99 })));
    const { container } = show();
    expect(await screen.findByText(/99 US names, about twice an hour,/)).toBeTruthy();
    expect(container.textContent).not.toMatch(/US tech/);
  });

  it('says the count is unavailable when it cannot be read', async () => {
    account.on = true;
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('offline')));
    show();
    expect(await screen.findByText(/count: data unavailable/)).toBeTruthy();
  });
});

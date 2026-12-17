// @vitest-environment jsdom
/** Only the owner sees the numbers, and nothing is read for anyone else. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({
  user: null as { email: string } | null,
  load: vi.fn(async () => [{ gate: 1, title: 'What is in flight has landed', lines: [{ label: 'Sends counted', value: null }] }]),
}));
vi.mock('@/lib/supabase/server', () => ({ getSessionUser: async () => hoisted.user }));
vi.mock('@/lib/pilot-gates/report', () => ({ loadPilotGates: hoisted.load }));

import PilotGatesPage from '@/app/ai-ops/pilot-gates/page';

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  hoisted.load.mockClear();
});

describe('the pilot gates page', () => {
  it.each([[null], [{ email: 'friend@example.com' }]])('reads nothing for %o', async (user) => {
    vi.stubEnv('FOUNDER_EMAILS', 'owner@example.com');
    hoisted.user = user;
    render(await PilotGatesPage());
    expect(hoisted.load).not.toHaveBeenCalled();
    expect(screen.queryByText('Sends counted')).toBeNull();
  });

  it('shows the owner each line, with not enough data where there is no number', async () => {
    vi.stubEnv('FOUNDER_EMAILS', 'owner@example.com');
    hoisted.user = { email: 'owner@example.com' };
    render(await PilotGatesPage());
    expect(screen.getByText('Sends counted')).toBeTruthy();
    expect(screen.getByText('not enough data yet')).toBeTruthy();
  });
});

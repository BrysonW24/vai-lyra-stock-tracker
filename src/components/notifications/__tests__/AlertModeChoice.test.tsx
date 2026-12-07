// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { saveAlertPrefs } from '@/lib/alert-prefs';
import { AlertModeChoice } from '../AlertModeChoice';

const hoisted = vi.hoisted(() => ({ account: true }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => hoisted.account,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const pressed = () => screen.getAllByRole('button').map((button) => button.getAttribute('aria-pressed'));

describe('choosing an alert mode', () => {
  it('says single-stock alerts are off and marks nothing when no mode was chosen', () => {
    const onChoose = vi.fn();
    // `mode` is the default the app loads; it is not a choice.
    render(<AlertModeChoice mode="live" chosen={false} muted={false} busy={false} onChoose={onChoose} />);
    expect(screen.getByText(/off unless you choose an alert mode/)).toBeTruthy();
    expect(pressed()).toEqual(['false', 'false', 'false']);
    fireEvent.click(screen.getByRole('button', { name: /^Quiet/ }));
    expect(onChoose).toHaveBeenCalledWith('quiet');
  });

  it('marks the chosen mode, and says when alerts are muted', () => {
    render(<AlertModeChoice mode="custom" chosen muted={false} busy={false} onChoose={() => {}} />);
    expect(pressed()).toEqual(['false', 'false', 'true']);
    cleanup();
    render(<AlertModeChoice mode="muted" chosen={false} muted busy={false} onChoose={() => {}} />);
    expect(screen.getByText(/Your alerts are muted/)).toBeTruthy();
  });

  it('does not send a mode when a snooze is saved, and does when one is picked', () => {
    const bodies: Array<{ preferences: Record<string, unknown> }> = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(init.body as string));
      return new Response('{"ok":true}');
    });
    saveAlertPrefs({ mutedUntil: Date.parse('2026-12-08T00:00:00Z') });
    saveAlertPrefs({ mode: 'live' });
    expect(bodies[0].preferences).not.toHaveProperty('alertMode');
    expect(bodies[1].preferences).toMatchObject({ alertMode: 'live' });
  });
});

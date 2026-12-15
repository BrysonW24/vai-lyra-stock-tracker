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

// The three choices; the switch is a switch, not a button.
const pressed = () => screen.getAllByRole('button').map((button) => button.getAttribute('aria-pressed'));
const important = () => screen.getByRole('switch', { name: 'Only the important ones' });

describe('the Alerts control on the Notifications page', () => {
  it('says single-stock alerts are off and marks nothing when nothing was chosen', () => {
    const onChoose = vi.fn();
    render(<AlertModeChoice choice={null} important={false} busy={false} onChoose={onChoose} onImportant={() => {}} />);
    expect(screen.getByText(/off until you choose On or Quiet hours/)).toBeTruthy();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['On', 'Quiet hours', 'Muted']);
    expect(pressed()).toEqual(['false', 'false', 'false']);
    fireEvent.click(screen.getByRole('button', { name: 'Quiet hours' }));
    expect(onChoose).toHaveBeenCalledWith('quiet-hours');
  });

  it('marks the choice, and says when alerts are muted', () => {
    render(<AlertModeChoice choice="quiet-hours" important={false} busy={false} onChoose={() => {}} onImportant={() => {}} />);
    expect(pressed()).toEqual(['false', 'true', 'false']);
    expect(screen.queryByText(/Your alerts are muted/)).toBeNull();
    cleanup();
    render(<AlertModeChoice choice="muted" important={false} busy={false} onChoose={() => {}} onImportant={() => {}} />);
    expect(pressed()).toEqual(['false', 'false', 'true']);
    expect(screen.getByText('Your alerts are muted.')).toBeTruthy();
  });

  it('shows the only-the-important-ones switch, which waits while alerts are muted', () => {
    const onImportant = vi.fn();
    render(<AlertModeChoice choice="on" important busy={false} onChoose={() => {}} onImportant={onImportant} />);
    expect(important().getAttribute('aria-checked')).toBe('true');
    fireEvent.click(important());
    expect(onImportant).toHaveBeenCalledWith(false);
    cleanup();
    render(<AlertModeChoice choice="muted" important={false} busy={false} onChoose={() => {}} onImportant={onImportant} />);
    expect(important().hasAttribute('disabled')).toBe(true);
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

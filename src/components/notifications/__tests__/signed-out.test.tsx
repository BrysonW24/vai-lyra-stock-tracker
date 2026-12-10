// @vitest-environment jsdom
/**
 * V4-071: signed out, the notifications screen showed live-looking switches and a "Send test"
 * button, with "Sign in to set up notifications." as the last line. The notice now comes first and
 * the controls are switched off.
 */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PushNotificationSetup } from '@/components/notifications/PushNotificationSetup';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const controlsIn = (box: HTMLElement) => [...box.querySelectorAll('button, input, select, textarea')] as HTMLElement[];

describe('notification settings, signed out', () => {
  it('says to sign in before anything else, once, with a way to do it', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: false, error: 'Sign in to set up notifications.' }), { status: 401 }));
    render(<PushNotificationSetup />);

    const notice = await screen.findByRole('status');
    expect(notice.textContent).toContain('Sign in to set up notifications.');
    expect(within(notice).getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
    const settings = screen.getByRole('group', { name: 'Notification settings' });
    // The notice sits before the settings in the page, not after them.
    expect(notice.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(/Sign in to set up notifications/).length).toBe(1);
  });

  it('switches every control off, so nothing looks like it will be saved', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: false, error: 'Sign in to set up notifications.' }), { status: 401 }));
    render(<PushNotificationSetup />);
    await screen.findByRole('status');

    const settings = screen.getByRole('group', { name: 'Notification settings' }) as HTMLFieldSetElement;
    const controls = controlsIn(settings);
    expect(controls.length).toBeGreaterThan(10);
    expect(controls.filter((control) => !control.matches(':disabled')).map((control) => control.textContent || control.getAttribute('aria-label'))).toEqual([]);
  });
});

describe('notification settings, signed in', () => {
  it('shows no sign-in notice and leaves the controls on', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, preferences: DEFAULT_NOTIFICATION_PREFERENCES, channels: [] })));
    render(<PushNotificationSetup />);
    const [save] = await screen.findAllByRole('button', { name: /save preferences/i });
    await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByRole('status')).toBeNull();
    expect((screen.getByRole('group', { name: 'Notification settings' }) as HTMLFieldSetElement).disabled).toBe(false);
  });
});

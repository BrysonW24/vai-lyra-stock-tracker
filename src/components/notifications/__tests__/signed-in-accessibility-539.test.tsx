// @vitest-environment jsdom
/** V6-017: signed-in notification settings must be readable and usable by touch and keyboard. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

const account = () => new Response(JSON.stringify({ ok: true, preferences: DEFAULT_NOTIFICATION_PREFERENCES, channels: [] }));

describe('signed-in notification controls', () => {
  it('keeps every preference switch and compact action at least 44px with visible keyboard focus', async () => {
    vi.stubGlobal('fetch', async () => account());
    const { container } = render(<PushNotificationSetup />);
    const settings = (await screen.findByRole('group', { name: 'Notification settings' })) as HTMLFieldSetElement;
    await waitFor(() => expect(settings.disabled).toBe(false));

    fireEvent.click(screen.getByRole('button', { name: 'How alerts work' }));
    fireEvent.click(screen.getByRole('button', { name: 'More alerts' }));
    const more = screen.getByRole('dialog', { name: 'More alerts' });
    const controls = [...settings.querySelectorAll('button, input'), ...more.querySelectorAll('button[role=switch]'), ...screen.getByRole('group', { name: 'Alerts' }).querySelectorAll('button')];
    expect(controls.length).toBeGreaterThan(20);
    for (const control of controls) {
      expect(control.className, control.getAttribute('aria-label') || control.textContent || control.tagName).toMatch(/(?:^| )(?:min-h-11|h-11)(?: |$)/);
    }
    for (const button of controls) {
      // The kit text actions use the global :focus-visible rule. All controls must receive keyboard focus.
      (button as HTMLElement).focus();
      expect(document.activeElement).toBe(button);
    }
    expect(within(settings).getAllByRole('switch')).toHaveLength(4);
    expect(within(more).getAllByRole('switch')).toHaveLength(7);
    expect(within(more).getByRole('switch', { name: 'Instant alerts' }).getAttribute('aria-checked')).toBe('true');
    expect(container.querySelectorAll('[class*="text-[9px]"], [class*="text-[10px]"], [class*="text-[11px]"]')).toHaveLength(0);
  });

  it('keeps an account toggle and its save payload working', async () => {
    const requests: Array<{ url: string; method: string; body?: string }> = [];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(input), method: init?.method || 'GET', body: init?.body?.toString() });
      return init?.method === 'PATCH' ? new Response(JSON.stringify({ ok: true })) : account();
    });
    render(<PushNotificationSetup />);
    const settings = (await screen.findByRole('group', { name: 'Notification settings' })) as HTMLFieldSetElement;
    await waitFor(() => expect(settings.disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'How alerts work' }));
    fireEvent.click(screen.getByRole('button', { name: 'More alerts' }));
    const instant = screen.getByRole('switch', { name: 'Instant alerts' });
    fireEvent.click(instant);
    expect(instant.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(within(settings).getByRole('button', { name: /save preferences/i }));
    await waitFor(() => expect(requests.some(({ method }) => method === 'PATCH')).toBe(true));
    const sent = JSON.parse(requests.find(({ method }) => method === 'PATCH')!.body!);
    expect(sent.preferences.instantAlerts).toBe(false);
    expect(sent.preferences).toEqual({ instantAlerts: false });
    expect(sent.preferences.alertMode).toBeUndefined();
  });
});

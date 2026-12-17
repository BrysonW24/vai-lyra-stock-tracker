// @vitest-environment jsdom
/**
 * Row 583, the rest (these files were in other lanes' pull requests when #512 went up). A button
 * that waits on something says what in words tied to it, stays in the tab order (aria-disabled,
 * not disabled) and refuses the click until the thing is done:
 * - notifications: Enable push (browser cannot, or the server has no push set up), Send test
 *   (push is not on for this device), Connect Telegram (connecting is off here);
 * - subscribe: the send button when subscriptions are off in this environment.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PushNotificationSetup } from '@/components/notifications/PushNotificationSetup';
import { SubscribeForm } from '@/components/subscribe/SubscribeForm';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

let calls: Array<{ url: string; method: string }>;
beforeEach(() => {
  calls = [];
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function account(extra: Record<string, unknown>) {
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method ?? 'GET' });
    return new Response(JSON.stringify({ ok: true, preferences: DEFAULT_NOTIFICATION_PREFERENCES, snoozedUntil: null, push: { activeSubscriptions: 0, vapidPublicKey: '', configured: false }, ...extra }));
  });
}

function expectWaiting(button: HTMLElement, reason: string | RegExp) {
  expect((button as HTMLButtonElement).disabled).toBe(false);
  expect(button.matches(':disabled')).toBe(false);
  expect(button.getAttribute('aria-disabled')).toBe('true');
  const why = screen.getByText(reason);
  expect(why.id).toBeTruthy();
  expect(button.getAttribute('aria-describedby')).toBe(why.id);
  button.focus();
  expect(document.activeElement).toBe(button);
}

describe('notification buttons that wait say why (row 583)', () => {
  it('Enable push and Send test say what they wait for, and a click sends nothing', async () => {
    account({});
    render(<PushNotificationSetup />);
    const enable = await screen.findByRole('button', { name: /Enable push/ });
    await waitFor(() => expect(enable.matches(':disabled')).toBe(false));
    expectWaiting(enable, /cannot receive push notifications|not set up on this server/);
    const test = screen.getByRole('button', { name: 'Send a test' });
    expectWaiting(test, 'Turn on push on this device first, then send a test.');
    const before = calls.length;
    fireEvent.click(enable);
    fireEvent.click(test);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls.slice(before).filter((c) => c.method !== 'GET')).toEqual([]);
  });

  it('Connect Telegram says why when connecting is off here', async () => {
    account({ telegramConnect: false });
    render(<PushNotificationSetup />);
    const connect = await screen.findByRole('button', { name: /Connect Telegram/ });
    await waitFor(() => expect(connect.getAttribute('aria-disabled')).toBe('true'));
    const why = document.getElementById(connect.getAttribute('aria-describedby') ?? '');
    expect(why?.textContent?.length).toBeGreaterThan(10);
    expect(connect.matches(':disabled')).toBe(false);
    const before = calls.length;
    fireEvent.click(connect);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls.length).toBe(before);
  });
});

describe('subscribe button when subscriptions are off (row 583)', () => {
  it('says so, tied to the button, and sends nothing', () => {
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push({ url: String(url), method: 'POST' });
      return new Response('{}');
    });
    render(<SubscribeForm telegram={false} email={false} />);
    // The sign-up opens on its first screen, so the button that waits is the one that starts it.
    const send = screen.getByRole('button', { name: /Get the briefing|Send me the briefing|Continue to Telegram/ });
    expectWaiting(send, 'Subscriptions are not switched on in this environment yet.');
    fireEvent.click(send);
    expect(calls).toEqual([]);
  });
});

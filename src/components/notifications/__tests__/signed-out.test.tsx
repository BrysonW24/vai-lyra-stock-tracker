// @vitest-environment jsdom
/**
 * V4-071: signed out, the notifications screen showed live-looking switches and a "Send test"
 * button, with "Sign in to set up notifications." as the last line. The notice now comes first and
 * the controls are switched off.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT_GETS_YOU, PushNotificationSetup } from '@/components/notifications/PushNotificationSetup';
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
  it('draws the page as its render does, and says to sign in one tap deeper, in How alerts work', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: false, error: 'Sign in to set up notifications.' }), { status: 401 }));
    render(<PushNotificationSetup />);

    // The page itself opens with the Telegram card, as drawn: no sign-in card above it.
    await screen.findByRole('region', { name: 'Get Lyra on Telegram' });
    expect(screen.queryByText(/Sign in to set up notifications/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();

    // How alerts work is the one control a signed-out reader can use, and it says to sign in first.
    fireEvent.click(screen.getByRole('button', { name: 'How alerts work' }));
    const sheet = screen.getByRole('dialog', { name: 'How alerts work' });
    const notice = within(sheet).getByRole('status');
    expect(notice.textContent).toContain('Sign in to set up notifications.');
    expect(within(notice).getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
    expect(notice.compareDocumentPosition(within(sheet).getByText(/and above is a strong one/)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(/Sign in to set up notifications/).length).toBe(1);
    // Signed out there are no more alerts to choose, so the sheet offers the sample and no switch.
    expect(within(sheet).queryByRole('button', { name: 'More alerts' })).toBeNull();
    expect(within(sheet).queryByRole('switch')).toBeNull();
  });

  it('offers Telegram as a card with the one Connect button, and sign in is the quiet one', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: false, error: 'Sign in to set up notifications.' }), { status: 401 }));
    render(<PushNotificationSetup />);
    const card = await screen.findByRole('region', { name: 'Get Lyra on Telegram' });
    expect(within(card).getByRole('link', { name: 'Connect Telegram' }).getAttribute('href')).toBe('/telegram#alerts');
    expect(screen.queryByText('Set up Lyra on Telegram')).toBeNull();
    // One gradient on the page, and it is Connect Telegram: Sign in, in the sheet, is a quiet button.
    const gradient = (el: Element) => el.className.includes('lyra-brand-gradient');
    expect(gradient(within(card).getByRole('link', { name: 'Connect Telegram' }))).toBe(true);
    expect([...screen.getAllByRole('link'), ...screen.getAllByRole('button')].filter(gradient)).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'How alerts work' }));
    expect(gradient(screen.getByRole('link', { name: 'Sign in' }))).toBe(false);
  });

  it('switches every control off, so nothing looks like it will be saved', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: false, error: 'Sign in to set up notifications.' }), { status: 401 }));
    render(<PushNotificationSetup />);

    const settings = (await screen.findByRole('group', { name: 'Notification settings' })) as HTMLFieldSetElement;
    const controls = controlsIn(settings);
    expect(controls.length).toBeGreaterThan(10);
    expect(controls.filter((control) => !control.matches(':disabled')).map((control) => control.textContent || control.getAttribute('aria-label'))).toEqual([]);
    const switches = within(settings).getAllByRole('switch');
    // This phone and the four categories are in view, as drawn. The other switches are in the signed-in More alerts sheet.
    expect(switches.map((toggle) => toggle.getAttribute('aria-label'))).toEqual(['This phone', 'My holdings', 'My watchlist', 'Price levels I set', 'Paper bot']);
    expect(screen.queryByRole('button', { name: 'More alerts' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Voice' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(switches.every((control) => control.getAttribute('aria-checked') === 'false')).toBe(true);
    expect(switches.every((control) => !control.className.includes('bg-positive'))).toBe(true);
  });
});

describe('notification settings, signed out, what the notice says', () => {
  it('says in one true sentence what an account is for, naming the four channels and that each starts off', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: false, error: 'Sign in to set up notifications.' }), { status: 401 }));
    render(<PushNotificationSetup />);
    fireEvent.click(await screen.findByRole('button', { name: 'How alerts work' }));
    const notice = screen.getByRole('status');
    expect(ACCOUNT_GETS_YOU).toBe('With an account you can turn on alerts by push, Telegram, WhatsApp or Slack; each one stays off until you do.');
    expect(notice.textContent).toContain(ACCOUNT_GETS_YOU);
    // Every channel it names is off by default, so the sentence promises nothing that is already on.
    expect([DEFAULT_NOTIFICATION_PREFERENCES.pushEnabled, DEFAULT_NOTIFICATION_PREFERENCES.telegramEnabled, DEFAULT_NOTIFICATION_PREFERENCES.whatsappEnabled, DEFAULT_NOTIFICATION_PREFERENCES.slackEnabled]).toEqual([false, false, false, false]);
  });

  it('shows no "Telegram off" or "WhatsApp off" pills, which read as the reader\'s own state', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: false, error: 'Sign in to set up notifications.' }), { status: 401 }));
    const { container } = render(<PushNotificationSetup />);
    await screen.findByRole('group', { name: 'Notification settings' });
    expect(container.querySelector('[data-pills]')).toBeNull();
    expect(screen.getAllByRole('switch').every((control) => control.getAttribute('aria-checked') === 'false')).toBe(true);
    for (const pill of ['Push off', 'Telegram off', 'WhatsApp off', 'Slack off']) expect(screen.queryByText(pill), pill).toBeNull();
  });
});

describe('notification settings, before the first load has answered', () => {
  it('shows loading rows and no guessed controls, then the settings when they arrive', async () => {
    let answer: (response: Response) => void = () => {};
    vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => (answer = resolve)));
    const { container } = render(<PushNotificationSetup />);

    // Walk 0.446.0: a switch drawn off, or Telegram drawn as Connect, before the account answers is a guess.
    expect(container.querySelector('[aria-busy="true"][aria-label="Loading your notification settings"]')).not.toBeNull();
    expect(screen.queryByRole('group', { name: 'Notification settings' })).toBeNull();
    expect(screen.queryAllByRole('switch')).toEqual([]);
    expect(container.querySelector('[data-pills]')).toBeNull();

    answer(new Response(JSON.stringify({ ok: true, preferences: DEFAULT_NOTIFICATION_PREFERENCES, channels: [] })));
    const settings = (await screen.findByRole('group', { name: 'Notification settings' })) as HTMLFieldSetElement;
    await waitFor(() => expect(settings.disabled).toBe(false));
    expect(screen.getByRole('button', { name: 'Connect Telegram' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'How alerts work' }));
    fireEvent.click(screen.getByRole('button', { name: 'More alerts' }));
    expect(screen.getByRole('switch', { name: 'Instant alerts' }).getAttribute('aria-checked')).toBe('true');
  });

  it('keeps the controls off when the settings cannot be loaded, and says so at the top', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('offline');
    });
    render(<PushNotificationSetup />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent?.replaceAll('\u00a0', ' ')).toContain('could not be loaded');
    expect(alert.textContent?.replaceAll('\u00a0', ' ')).toContain('Reload the page to try again.');
    const settings = screen.getByRole('group', { name: 'Notification settings' }) as HTMLFieldSetElement;
    expect(settings.disabled).toBe(true);
    expect(alert.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
  });
});

describe('notification settings on Solo, where there are no accounts', () => {
  it('never shows "Sign in": the answer there is "demo", not "signed out", and no delivery controls appear', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: false, demo: true, error: 'Supabase not configured - running in demo mode.' }), { status: 200 }));
    render(<PushNotificationSetup />);
    expect(await screen.findByRole('heading', { name: 'Solo shows changes while Lyra is open.' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Notification settings' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
    expect(screen.queryByText(/Sign in to set up notifications/)).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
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
    fireEvent.click(screen.getByRole('button', { name: 'How alerts work' }));
    fireEvent.click(screen.getByRole('button', { name: 'More alerts' }));
    expect(screen.getByRole('switch', { name: 'Instant alerts' }).getAttribute('aria-checked')).toBe('true');
  });
});

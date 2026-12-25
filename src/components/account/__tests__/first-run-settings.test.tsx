// @vitest-environment jsdom
/**
 * V4-072, V4-073, V4-074 (board row 437): three settings screens a first-time user could not read.
 * The alert score had no explanation, the schedule did not say which time zone its times were in
 * beside the times, and the AI screen led with five vendors, a key box and a "coming soon" tick box.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountSettings } from '@/components/AccountSettings';
import { SchedulePicker } from '@/components/account/SchedulePicker';
import { PushNotificationSetup } from '@/components/notifications/PushNotificationSetup';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 200 }))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('V4-072: what the score levels mean', () => {
  // The slider is now a choice of More or Fewer (v3 review); the two score levels are still explained beside it.
  it('explains 60 and 75 beside the choice of how many alerts', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ ok: true, preferences: DEFAULT_NOTIFICATION_PREFERENCES }));
    render(<PushNotificationSetup />);
    await screen.findByRole('button', { name: 'On' });
    fireEvent.click(screen.getByRole('button', { name: /^How many/ }));
    const help = document.getElementById('score-floor-help');
    expect(help?.textContent).toMatch(/60 and above is a setup that is forming/);
    expect(help?.textContent).toMatch(/75 and above is a strong one/);
    expect(screen.getByRole('radio', { name: 'More' })).toBeTruthy();
  });
});

describe('V4-073: the schedule names its time zone beside the times', () => {
  it('says which zone the times are in right under the morning and evening note', async () => {
    render(<SchedulePicker />);
    const zone = await screen.findByTestId('schedule-zone');
    // account-schedule.html (17 Dec): the zone is the muted line under the times, as "Sydney time."
    expect(zone.textContent).toMatch(/^[A-Z][A-Za-z ]+ time\./);
    const heading = screen.getByRole('heading', { name: 'Evening' });
    expect(heading.compareDocumentPosition(zone) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByLabelText('Morning').compareDocumentPosition(zone) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('V4-074: the AI screen leads with one plain line', () => {
  it('keeps the vendor list and the key box inside an Advanced fold, with the practice account a row of its own', async () => {
    render(<AccountSettings section="ai" />);
    expect(await screen.findByText('Lyra explains in plain English.')).toBeTruthy();
    expect(screen.queryByLabelText('Model')).toBeNull();
    // The "coming soon" bot switch turned nothing on, so a row to the practice account replaced it (Lyra-comms, 17 Dec).
    expect(screen.queryByText('Trading bot (paper)')).toBeNull();
    expect(screen.getByRole('link', { name: /Practice account/ }).getAttribute('href')).toBe('/paper-bot');
    // The confirm-to-act switch is a real choice, so it stays on the page and out of the key sheet.
    expect(screen.getByText('Let Lyra suggest actions')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Choose a different AI/ }));
    const sheet = within(screen.getByRole('dialog', { name: 'Use your own key' }));
    expect(sheet.getByLabelText('Model')).toBeTruthy();
    expect(sheet.getByLabelText('API key')).toBeTruthy();
    expect(sheet.queryByText('Let Lyra suggest actions')).toBeNull();
  });
});

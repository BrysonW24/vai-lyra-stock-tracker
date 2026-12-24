// @vitest-environment jsdom
/** The Voice sheet as account-notifications.html draws it: four voices, what each sounds like, and that no number changes. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PushNotificationSetup } from '@/components/notifications/PushNotificationSetup';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal('fetch', async () => Response.json({
    ok: true, preferences: DEFAULT_NOTIFICATION_PREFERENCES, channels: [], telegramConnect: true,
    push: { configured: true, vapidPublicKey: 'fixture', activeSubscriptions: 0 },
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('names each voice in the drawn words, and keeps the WhatsApp exception one tap away', async () => {
  render(<PushNotificationSetup />);
  await screen.findByRole('button', { name: 'Connect Telegram' });
  fireEvent.click(screen.getByRole('button', { name: /^Voice/ }));
  const sheet = within(screen.getByRole('dialog', { name: 'Voice' }));
  for (const [name, sound] of [['Analyst', 'Precise and neutral'], ['Coach', 'Warm and direct'], ['Minimal', 'Just the numbers'], ['Narrator', 'Told as a story']]) {
    expect(sheet.getByText(name).closest('li, button, label')?.textContent).toContain(sound);
  }
  const more = sheet.getByText('More').closest('details') as HTMLDetailsElement;
  expect(sheet.getByText('The numbers never change, only the wording.')).toBeTruthy();
  expect(more.open).toBe(false);
  expect(more.textContent).toContain('WhatsApp uses fixed wording.');
});

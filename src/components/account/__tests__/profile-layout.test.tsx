// @vitest-environment jsdom
/**
 * Profile as account-profile.html draws it: the page title once, the form alone in one card with its
 * one line, the icon picker, every field and one Save that still saves.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

beforeEach(() => installMemoryStorage());
afterEach(() => cleanup());

describe('Profile layout', () => {
  it('names the screen once and keeps every field and Save in one card', async () => {
    const { AccountSettings } = await import('@/components/AccountSettings');
    render(<AccountSettings section="profile" />);
    expect(screen.getAllByRole('heading', { name: 'Profile' })).toHaveLength(1);
    const card = screen.getByRole('region', { name: 'Profile' });
    expect(within(card).getByText('Saved on this device.')).toBeTruthy();
    for (const label of ['Pick an emoji from your keyboard', 'Name', 'Email (optional)', 'Currency', 'Region']) {
      expect(within(card).getByLabelText(label)).toBeTruthy();
    }
    fireEvent.change(within(card).getByLabelText('Name'), { target: { value: 'Sam' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Save' }));
    expect(within(card).getByText('Saved')).toBeTruthy();
  });

  it('labels the icon picker with the words Change icon, so tapping them opens it', async () => {
    const { AccountSettings } = await import('@/components/AccountSettings');
    render(<AccountSettings section="profile" />);
    const words = screen.getByText('Change icon');
    expect(words.tagName).toBe('LABEL');
    expect((screen.getByLabelText('Change icon') as HTMLInputElement).id).toBe(words.getAttribute('for'));
    expect(words.className).toContain('min-h-11');
  });
});

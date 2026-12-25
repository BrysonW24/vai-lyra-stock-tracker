// @vitest-environment jsdom
/**
 * Profile as account-profile-v3.html draws it: the page title once, one card that opens on the reader as
 * Lyra shows them and follows the fields, then one Save that still saves and the line that says where, both
 * under the card; and a save that failed.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

beforeEach(() => installMemoryStorage());
afterEach(() => cleanup());

describe('Profile layout', () => {
  const under = (card: HTMLElement, element: HTMLElement) =>
    element.closest('section') === null && Boolean(card.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING);

  it('names the screen once, keeps every field in one card, and draws Save and its line under the card', async () => {
    const { AccountSettings } = await import('@/components/AccountSettings');
    render(<AccountSettings section="profile" />);
    expect(screen.getAllByRole('heading', { name: 'Profile' })).toHaveLength(1);
    const card = screen.getByRole('region', { name: 'Profile' });
    for (const label of ['Pick an emoji from your keyboard', 'Name', 'Email (optional)', 'Currency', 'Region']) {
      expect(within(card).getByLabelText(label)).toBeTruthy();
    }
    const save = screen.getByRole('button', { name: 'Save' });
    expect(under(card, save)).toBe(true);
    const line = screen.getByRole('link', { name: 'How it works' }).closest('p') as HTMLElement;
    expect(line.textContent).toBe('Saved on this device. How it works');
    expect(under(card, line)).toBe(true);
    expect(save.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.change(within(card).getByLabelText('Name'), { target: { value: 'Sam' } });
    fireEvent.click(save);
    expect(screen.getByText('Saved')).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem('lyra.account.profile') ?? '{}')).toMatchObject({ displayName: 'Sam' });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says Not saved, offers Try again and says nothing was changed when this device will not store it', async () => {
    const { AccountSettings } = await import('@/components/AccountSettings');
    render(<AccountSettings section="profile" />);
    const card = screen.getByRole('region', { name: 'Profile' });
    fireEvent.change(within(card).getByLabelText('Name'), { target: { value: 'Sam' } });
    const refuse = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('storage is full');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const notice = screen.getByRole('alert');
    expect(notice.textContent).toMatch(/^Not saved\s*Check browser storage permissions and try again\.$/);
    // The v3 drawing puts the notice over the card, where v2 had it under.
    expect(notice.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByText('Saved')).toBeNull();
    expect(screen.getByRole('link', { name: 'How it works' }).closest('p')?.textContent).toBe('Nothing was changed. How it works');
    expect(window.localStorage.getItem('lyra.account.profile')).toBeNull();
    // Trying again once the device stores it saves, and the screen goes back to Save.
    refuse.mockRestore();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem('lyra.account.profile') ?? '{}')).toMatchObject({ displayName: 'Sam' });
    expect(screen.getByRole('link', { name: 'How it works' }).closest('p')?.textContent).toBe('Saved on this device. How it works');
  });

  it('opens on the reader as Lyra shows them, and follows the fields as they change, before any save', async () => {
    const { AccountSettings } = await import('@/components/AccountSettings');
    render(<AccountSettings section="profile" />);
    const card = screen.getByRole('region', { name: 'Profile' });
    const lines = () => [...screen.getByTestId('profile-shown').querySelectorAll('p')].map((line) => line.textContent);
    // Nothing chosen: no currency is shown as if it were.
    expect(lines()).toEqual(['Your name', 'Australia']);
    fireEvent.change(within(card).getByLabelText('Name'), { target: { value: 'Sam' } });
    fireEvent.change(within(card).getByLabelText('Currency'), { target: { value: 'AUD' } });
    expect(lines()).toEqual(['Sam', 'A$ · Australia']);
    fireEvent.change(within(card).getByLabelText('Currency'), { target: { value: 'USD' } });
    fireEvent.change(within(card).getByLabelText('Region'), { target: { value: 'United Kingdom' } });
    expect(lines()).toEqual(['Sam', 'US$ · United Kingdom']);
    expect(window.localStorage.getItem('lyra.account.profile')).toBeNull();
  });

  it('draws outlines, and no name or currency, until this device\'s copy has been read', async () => {
    const { renderToString } = await import('react-dom/server');
    const { AccountSettings } = await import('@/components/AccountSettings');
    const first = document.createElement('div');
    first.innerHTML = renderToString(<AccountSettings section="profile" />);
    expect(first.querySelector('[role="status"]')?.textContent).toBe('Loading your profile');
    expect(first.querySelector('input, select')).toBeNull();
    expect(first.textContent).not.toMatch(/Your name|Australia/);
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

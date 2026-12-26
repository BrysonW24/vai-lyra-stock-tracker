// @vitest-environment jsdom
/**
 * Advanced as account-advanced-v3.html draws it: three settings as rows, Device lock opening a sheet with
 * the same PIN checks, then help as four tiles with the tour and the release notes.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { TOUR_REPLAY_KEY } from '@/components/ProductTour';
import { APP_VERSION } from '@/lib/version';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }), usePathname: () => '/account/advanced', useSearchParams: () => new URLSearchParams() }));

beforeEach(() => {
  installMemoryStorage();
});

afterEach(() => cleanup());

async function page() {
  const { AccountSettings } = await import('@/components/AccountSettings');
  render(<AccountSettings section="advanced" scanCount={62} />);
}

describe('Advanced layout', () => {
  it('says the scan list could not be read, and still opens it, when there is no count', async () => {
    const { AccountSettings } = await import('@/components/AccountSettings');
    render(<AccountSettings section="advanced" scanCount={null} />);
    const row = screen.getByRole('link', { name: /^Scan list/ });
    expect(row.textContent).toContain('Could not be read');
    expect(row.getAttribute('href')).toBe('/settings');
  });

  it('says neither On nor Off for Device lock before this device has been read', async () => {
    const { AccountSettings } = await import('@/components/AccountSettings');
    // The first paint comes from the server, which cannot know this device's lock.
    const first = renderToString(<AccountSettings section="advanced" scanCount={62} />);
    expect(first).toContain('Device lock');
    expect(first).not.toMatch(/>(On|Off)</);
    // Once read, the row says which.
    await page();
    const lock = screen.getByRole('button', { name: 'Device lock' });
    expect((lock.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent)).toEqual(['Off']);
  });

  it('lists Device lock with its state, the scan list, and the four Help tiles', async () => {
    await page();
    const lock = screen.getByRole('button', { name: 'Device lock' });
    const described = (lock.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent);
    // The row is its name and its state, as drawn: what the lock is sits in the sheet.
    expect(described).toEqual(['Off']);
    expect(screen.getByRole('link', { name: /^Scan list/ }).getAttribute('href')).toBe('/settings');
    expect(screen.getByRole('link', { name: /^Scan list/ }).textContent).toContain('62 names');
    // The foot line is words only, as drawn: How Lyra works is offered once, by its Help tile.
    expect(screen.getByText('Research only, not financial advice.').querySelector('a')).toBeNull();
    expect(screen.getAllByRole('link', { name: 'How Lyra works' }).map((link) => link.getAttribute('href'))).toEqual(['/account/how-it-works']);
    expect(screen.getByRole('link', { name: 'Strategy rules' }).getAttribute('href')).toBe('/settings/rules');
    const help = screen.getByRole('region', { name: 'Help' });
    expect(within(help).getByRole('link', { name: 'How Lyra works' }).getAttribute('href')).toBe('/account/how-it-works');
    expect(within(help).getByRole('link', { name: new RegExp(`^What's new\\s*${APP_VERSION.replace(/\./g, '\\.')}$`) }).getAttribute('href')).toBe('/whats-new');
    expect(within(help).getByRole('link', { name: 'Take the tour' }).getAttribute('href')).toBe('/');
    expect(within(help).getAllByRole('link')).toHaveLength(4);
  });

  it('keeps the PIN checks in the sheet, and turns the lock on', async () => {
    await page();
    fireEvent.click(screen.getByRole('button', { name: 'Device lock' }));
    const sheet = screen.getByRole('dialog', { name: 'Device lock' });
    // The drawing's one line, in sight under the button; what the panel said about sign-in is behind More.
    // One sentence to a line, each its own block, in sight and never behind More.
    const covers = within(sheet).getByText('Locks this browser only.');
    const forgotten = within(sheet).getByText('Forgotten PINs cannot be recovered.');
    expect(covers.closest('p')).toBe(forgotten.closest('p'));
    expect(covers).not.toBe(forgotten);
    expect(forgotten.closest('details')).toBeNull();
    expect(within(sheet).getByText('Not account-level security.').closest('details')).not.toBeNull();
    expect(within(sheet).getByText('The PIN is stored as a one-way hash in this browser only.').closest('details')).not.toBeNull();
    // What a reset clears is in sight above the button with nothing opened, never behind More.
    const warning = within(sheet).getByText('If you forget it, you can reset from the lock screen.');
    expect(warning.closest('details')).toBeNull();
    expect(within(sheet).getByText('That clears what this device keeps.').closest('details')).toBeNull();
    expect(warning.compareDocumentPosition(within(sheet).getByRole('button', { name: 'Turn on lock' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.change(within(sheet).getByLabelText('Set PIN'), { target: { value: '1234' } });
    fireEvent.change(within(sheet).getByLabelText('Confirm PIN'), { target: { value: '1235' } });
    await act(async () => fireEvent.click(within(sheet).getByRole('button', { name: 'Turn on lock' })));
    expect(within(sheet).getByRole('alert').textContent).toBe('PINs do not match.');
    fireEvent.change(within(sheet).getByLabelText('Confirm PIN'), { target: { value: '1234' } });
    await act(async () => fireEvent.click(within(sheet).getByRole('button', { name: 'Turn on lock' })));
    // The PIN is hashed off the main thread, so the page is waited for here and in the test that cannot save.
    expect((await screen.findByRole('status')).textContent).toBe('Lock is on Lyra asks for this PIN when it opens on this device.');
    expect(screen.queryByRole('dialog')).toBeNull();
    const lock = screen.getByRole('button', { name: 'Device lock' });
    expect(document.getElementById((lock.getAttribute('aria-describedby') ?? '').split(' ')[0])?.textContent).toBe('On');
    // Open again: the sheet now offers the one way back, and no PIN boxes.
    // The note about the last change goes once the sheet is opened again.
    fireEvent.click(lock);
    expect(screen.queryByText('Lock is on')).toBeNull();
    const again = screen.getByRole('dialog', { name: 'Device lock' });
    expect(within(again).queryByLabelText('Set PIN')).toBeNull();
    await act(async () => fireEvent.click(within(again).getByRole('button', { name: 'Turn off lock' })));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.getElementById((lock.getAttribute('aria-describedby') ?? '').split(' ')[0])?.textContent).toBe('Off');
  });

  it('says which PIN is wrong under the second box, and forgets both when the sheet is closed', async () => {
    await page();
    fireEvent.click(screen.getByRole('button', { name: 'Device lock' }));
    fireEvent.change(screen.getByLabelText('Set PIN'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Confirm PIN'), { target: { value: '12' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Turn on lock' })));
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('PIN must be 4 to 6 digits.');
    expect(screen.getByLabelText('Confirm PIN').getAttribute('aria-describedby')).toBe(alert.id);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Device lock' })).getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Device lock' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect((screen.getByLabelText('Set PIN') as HTMLInputElement).value).toBe('');
  });

  it('says so when this device will not keep the PIN, keeps what was typed, and tries again', async () => {
    await page();
    fireEvent.click(screen.getByRole('button', { name: 'Device lock' }));
    for (const box of ['Set PIN', 'Confirm PIN']) fireEvent.change(screen.getByLabelText(box), { target: { value: '1234' } });
    const keep = window.localStorage.setItem;
    const refuse = () => {
      throw new Error('storage is off');
    };
    Object.defineProperty(window.localStorage, 'setItem', { configurable: true, writable: true, value: refuse });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Turn on lock' })));
    expect((await screen.findByRole('alert')).textContent).toBe('Not saved Check browser storage permissions and try again.');
    expect(screen.getByText('Nothing was changed.')).toBeTruthy();
    expect((screen.getByLabelText('Set PIN') as HTMLInputElement).value).toBe('1234');
    Object.defineProperty(window.localStorage, 'setItem', { configurable: true, writable: true, value: keep });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try again' })));
    expect((await screen.findByRole('status')).textContent).toContain('Lock is on');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('takes the tour the way the account menu does', async () => {
    await page();
    fireEvent.click(screen.getByRole('link', { name: 'Take the tour' }));
    expect(window.localStorage.getItem(TOUR_REPLAY_KEY)).toBe('true');
  });
});

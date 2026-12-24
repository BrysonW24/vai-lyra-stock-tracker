// @vitest-environment jsdom
/**
 * Delete my account while the delete is under way: the sheet cannot be closed, and the box to type
 * DELETE in is switched off, until the server has answered. A failed delete hands both back.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {} }), usePathname: () => '/account/data', useSearchParams: () => new URLSearchParams() }));

afterEach(() => {
  cleanup();
  vi.resetModules();
  vi.unstubAllGlobals();
});

/** The page's other reads answer at once; the delete answers only when the test says so. */
function server() {
  let answer: (response: { ok: boolean; json: () => Promise<unknown> }) => void = () => {};
  const fetcher = vi.fn((_url: string, init?: { method?: string }) =>
    init?.method === 'DELETE'
      ? new Promise<{ ok: boolean; json: () => Promise<unknown> }>((resolve) => {
          answer = resolve;
        })
      : Promise.resolve({ ok: true, json: async () => ({ ok: true, on: true }) }),
  );
  vi.stubGlobal('fetch', fetcher);
  return { deletes: () => fetcher.mock.calls.filter((call) => call[1]?.method === 'DELETE').length, answer: (response: { ok: boolean; json: () => Promise<unknown> }) => answer(response) };
}

async function startDelete() {
  const { AccountSettings } = await import('@/components/AccountSettings');
  render(<AccountSettings section="data" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete my account' }));
  const sheet = () => within(screen.getByRole('dialog', { name: 'Delete my account' }));
  fireEvent.change(sheet().getByRole('textbox', { name: 'Type DELETE to confirm' }), { target: { value: 'DELETE' } });
  fireEvent.click(sheet().getByRole('button', { name: 'Delete my account data' }));
  return sheet;
}

describe('Delete my account, while the delete runs', () => {
  it('keeps the sheet open against Close, the scrim, Escape and Cancel', async () => {
    const api = server();
    const sheet = await startDelete();
    expect(sheet().getByRole('button', { name: 'Deleting…' })).toBeTruthy();
    for (const close of screen.getAllByRole('button', { name: 'Close', hidden: true })) fireEvent.click(close);
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(sheet().getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('dialog', { name: 'Delete my account' })).toBeTruthy();
    expect(api.deletes()).toBe(1);
  });

  it('switches the DELETE box and both buttons off, and sends the delete once', async () => {
    const api = server();
    const sheet = await startDelete();
    const box = sheet().getByRole('textbox', { name: 'Type DELETE to confirm' }) as HTMLInputElement;
    // Switched off as a browser does it: the box takes no typing and is skipped by the keyboard.
    expect(box.matches(':disabled')).toBe(true);
    expect((sheet().getByRole('button', { name: 'Deleting…' }) as HTMLButtonElement).matches(':disabled')).toBe(true);
    expect((sheet().getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).matches(':disabled')).toBe(true);
    fireEvent.submit(box.form!);
    expect(api.deletes()).toBe(1);
  });

  it('hands the sheet back when the delete failed: the box takes typing again and Close closes', async () => {
    const api = server();
    const sheet = await startDelete();
    await act(async () => api.answer({ ok: false, json: async () => ({ error: 'Please try again.' }) }));
    expect(await sheet().findByText('Please try again.')).toBeTruthy();
    const box = sheet().getByRole('textbox', { name: 'Type DELETE to confirm' }) as HTMLInputElement;
    expect(box.matches(':disabled')).toBe(false);
    expect(box.value).toBe('DELETE');
    expect((sheet().getByRole('button', { name: 'Delete my account data' }) as HTMLButtonElement).matches(':disabled')).toBe(false);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

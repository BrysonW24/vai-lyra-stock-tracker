// @vitest-environment jsdom
/**
 * Paste beside the API key box: an empty clipboard and a refused one each say what happened and that the
 * key can be typed, nothing already in the box is lost, and what was on the clipboard is never shown.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const EMPTY = 'There is no text on your clipboard, so copy the key first or type it in the box.';
const REFUSED = 'Your browser did not let Lyra read the clipboard, so type the key in the box instead.';

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, hostedAvailable: false, freeAvailable: true, authenticated: false, answersFrom: 'free' })));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'clipboard');
});

const clipboard = (readText?: () => Promise<string>) =>
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: readText ? { readText } : undefined });

async function open() {
  const { AccountSettings } = await import('@/components/AccountSettings');
  render(<AccountSettings section="ai" />);
  await screen.findByTestId('ai-plain-line');
  (document.getElementById('own-key') as HTMLDetailsElement).open = true;
  return document.getElementById('acct-key') as HTMLInputElement;
}
const paste = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Paste' })); });

describe('Paste beside the API key', () => {
  it.each([['empty', ''], ['only spaces', '  \n ']])('says the clipboard has no text when it is %s, and keeps the key already typed', async (_name, held) => {
    clipboard(async () => held);
    const box = await open();
    fireEvent.change(box, { target: { value: 'typed-already' } });
    await paste();
    expect(screen.getByRole('alert').textContent).toBe(EMPTY);
    expect(box.value).toBe('typed-already');
    expect(box.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id);
  });

  it('says the browser refused, and the line goes once the key is typed', async () => {
    clipboard(async () => { throw new DOMException('Read permission denied.', 'NotAllowedError'); });
    const box = await open();
    await paste();
    expect(screen.getByRole('alert').textContent).toBe(REFUSED);
    fireEvent.change(box, { target: { value: 'typed-instead' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(box.hasAttribute('aria-describedby')).toBe(false);
    expect(box.value).toBe('typed-instead');
  });

  it('says the same where the browser has no clipboard to read', async () => {
    clipboard();
    await open();
    await paste();
    expect(screen.getByRole('alert').textContent).toBe(REFUSED);
  });

  it('puts a real key in the hidden box, clears the line, and never shows, logs or stores it', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
    let held = '';
    clipboard(async () => held);
    const box = await open();
    await paste();
    expect(screen.getByRole('alert').textContent).toBe(EMPTY);
    held = ' made-up-key-123 ';
    await paste();
    expect(box.value).toBe('made-up-key-123');
    expect(box.type).toBe('password');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.body.textContent).not.toContain('made-up-key');
    expect(JSON.stringify(spies.flatMap((spy) => spy.mock.calls))).not.toContain('made-up-key');
    const stored = [window.localStorage, window.sessionStorage].flatMap((store) => Array.from({ length: store.length }, (_, n) => store.getItem(store.key(n) ?? '')));
    expect(stored.join()).not.toContain('made-up-key');
  });
});

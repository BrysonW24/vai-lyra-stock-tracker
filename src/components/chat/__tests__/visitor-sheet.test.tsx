// @vitest-environment jsdom
/** A signed-out visitor to a deployment with accounts has no book: the sheet offers none (V5-040), and the chat sends its screen (row 561). */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/chat/ChatWidget';

vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/trades',
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {} }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function boot(authenticated: boolean) {
  const sent: Array<Record<string, unknown>> = [];
  Element.prototype.scrollTo = () => {};
  Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated });
    sent.push(JSON.parse(String(init?.body ?? '{}')));
    return Response.json({ ok: true, text: 'Noted.' });
  }));
  return sent;
}

describe('the sheet for a signed-out visitor', () => {
  it('offers no "my watchlist" starter and does not say it can read their holdings', async () => {
    boot(false);
    const { container } = render(<ChatWidget open onClose={() => {}} />);
    expect(await screen.findByText('Start here')).toBeTruthy();
    expect(container.textContent).not.toMatch(/my watchlist|my book|my holdings/i);
    expect(container.textContent).not.toMatch(/I can read your holdings, watchlist/);
    expect(container.textContent).toMatch(/Sign in to ask about your own holdings and watchlist/);
  });

  it('keeps the full sheet for a signed-in reader', async () => {
    boot(true);
    const { container } = render(<ChatWidget open onClose={() => {}} />);
    await screen.findByText('Watchlist');
    expect(container.textContent).toMatch(/I can read your holdings, watchlist/);
  });

  it('sends the page it was opened from with the question', async () => {
    const sent = boot(false);
    render(<ChatWidget open onClose={() => {}} />);
    await screen.findByText('Start here');
    const box = screen.getByPlaceholderText(/Ask/);
    fireEvent.change(box, { target: { value: 'what is on this screen?' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await screen.findByText('Noted.');
    expect(sent.at(-1)?.screen).toBe('/trades');
  });
});

// @vitest-environment jsdom
/** The visual library is drawn outside the app's frame, so its example rows only open Ask if the page brings Ask itself. */
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import VisualLibraryPage from '@/app/visual-library/page';

vi.mock('next/navigation', () => ({ usePathname: () => '/visual-library', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async (address: string) => Response.json(String(address).includes('/api/ai/status') ? { freeAvailable: true } : { ok: true, text: 'Example answer.', suggestions: [] })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

// Looked up by plain selectors: this page is every kit piece at once, and a search by role over all of it is slow.
const sheet = () => document.querySelector('[role="dialog"][aria-label="Lyra copilot chat"]');

it.each([['NVDA', 'From Example card'], ['KSL', 'From Example day'], ['the market', 'From Biggest moves']])('the example row about %s opens Ask on its own card', async (name, from) => {
  // One example on this page waits for a read, so the first draw is awaited: left alone, React holds every later change.
  await act(async () => { render(<VisualLibraryPage />); });
  const row = await waitFor(() => {
    const found = [...document.querySelectorAll('button')].find((button) => button.textContent?.startsWith('Ask about this') && button.textContent.includes(name));
    if (!found) throw new Error('no row yet');
    return found;
  }, { timeout: 8000 });
  expect(sheet()).toBeNull();
  fireEvent.click(row);
  await waitFor(() => expect(sheet()?.textContent).toContain(from), { timeout: 8000 });
}, 20_000);

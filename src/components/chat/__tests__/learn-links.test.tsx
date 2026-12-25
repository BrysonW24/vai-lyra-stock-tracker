// @vitest-environment jsdom
/** Under an Ask answer: a link to the lesson or topic the question touches, from code. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MouseEvent, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/chat/ChatWidget';
import { LearnLinks } from '@/components/chat/LearnLinks';

vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
vi.mock('@/lib/timezone', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/timezone')>()),
  deviceTimezone: () => 'Australia/Sydney',
}));
vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className} onClick={(event: MouseEvent) => event.preventDefault()}>
      {children}
    </a>
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function boot(text: string, more: Record<string, unknown> = {}) {
  Element.prototype.scrollTo = () => {};
  Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated: true });
    return Response.json({ ok: true, text, ...more });
  }));
}

async function ask(question: string) {
  render(<ChatWidget open onClose={() => {}} />);
  const box = await screen.findByPlaceholderText('Ask a question');
  fireEvent.change(box, { target: { value: question } });
  fireEvent.keyDown(box, { key: 'Enter' });
}

describe('the Learn links on their own', () => {
  it('draws one link per page, each 44 high and named "Learn: <title>"', () => {
    render(<LearnLinks question="How do RSI and volume fit together?" />);
    const links = within(screen.getByRole('list', { name: 'Learn' })).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Learn: RSI in plain words', 'Learn: Volume Confirmation']);
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/education/lesson/lyra-itself/rsi-in-plain-words', '/education/topics/volume-confirmation']);
    for (const link of links) expect(link.className).toContain('min-h-11');
  });

  it('draws nothing when no page fits', () => {
    const { container } = render(<LearnLinks question="What is HLDN's score today?" />);
    expect(container.innerHTML).toBe('');
  });
});

describe('the Learn links under an answer in Ask', () => {
  it('follows the answer to a question a lesson teaches', async () => {
    boot('RSI compares recent rises with recent falls.');
    await ask('What is RSI?');
    await screen.findByText('RSI compares recent rises with recent falls.');
    const link = within(await screen.findByRole('list', { name: 'Learn' })).getByRole('link', { name: 'Learn: RSI in plain words' });
    expect(link.getAttribute('href')).toBe('/education/lesson/lyra-itself/rsi-in-plain-words');
  });

  it('sits under the confirm card, so Confirm does not move when the link arrives', async () => {
    boot('I can add ADBE to your watchlist. RSI compares recent rises with recent falls.', { action: { type: 'add_watchlist', symbol: 'ADBE', company: 'Adobe · Software', score: 72 } });
    await ask('Add ADBE to my watchlist, and what is RSI?');
    const learn = await screen.findByRole('list', { name: 'Learn' });
    const confirm = screen.getByRole('button', { name: /Confirm/ });
    expect(confirm.compareDocumentPosition(learn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('is absent when the question touches no lesson', async () => {
    boot('HLDN scores 82 today.');
    await ask("What is HLDN's score today?");
    await screen.findByText('HLDN scores 82 today.');
    // The links load after the answer, so give them their turn before saying there are none.
    await import('@/components/chat/LearnLinks');
    await new Promise((done) => setTimeout(done, 0));
    expect(screen.queryByRole('list', { name: 'Learn' })).toBeNull();
  });
});

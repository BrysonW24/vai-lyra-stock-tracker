// @vitest-environment jsdom
/** The chat's first-run surface (row 511): header, disclosure, starters, accessibility and the withheld-book chips. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/chat/ChatWidget';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function boot(shareBook: boolean) {
  const kept = new Map<string, string>(shareBook ? [['lyra.ai.free-share-book', '1']] : []);
  Element.prototype.scrollTo = () => {};
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    },
  });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated: false });
    return Response.json({ ok: true, text: 'Noted.' });
  }));
}

describe('ChatWidget first-run surface, book kept on the device', () => {
  it('says what the answers come from, discloses the free model, offers only book-free starters', async () => {
    boot(false);
    const { container } = render(<ChatWidget open onClose={() => {}} />);
    expect(await screen.findByText("Answers come from Lyra's last scan")).toBeTruthy();
    expect(screen.getByText(/A free open-source model answers\./)).toBeTruthy();
    expect(container.textContent).toMatch(/Your book stays on this device unless you tick Include my book/);
    // Book-free starters, none about "my" book.
    expect(screen.getByText('Start here')).toBeTruthy();
    expect(screen.queryByText('Watchlist')).toBeNull();
    expect(container.textContent).not.toMatch(/Lyra answers only from your data/);
  });

  it('makes the command guide visible before typing a question and from a discovery answer', async () => {
    boot(false);
    const { container } = render(<ChatWidget open onClose={() => {}} />);
    // One tap deeper, in the fold the source line's How it works opens (walk 21 Dec).
    fireEvent.click(await screen.findByText('How it works'));
    expect(screen.getByText('Browse Telegram commands').closest('a')?.getAttribute('href')).toBe('/telegram#commands');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, text: 'Try /today.', guide: 'telegram' })));
    fireEvent.change(screen.getByLabelText('Message to Lyra'), { target: { value: 'What can I do?' } });
    fireEvent.click(screen.getByLabelText('Send'));
    await screen.findByText('Try /today.');
    expect(container.querySelector('a[href="/telegram#commands"]')).toBeTruthy();
  });

  it('is announced to a screen reader and the box is labelled', async () => {
    boot(false);
    const { container } = render(<ChatWidget open onClose={() => {}} />);
    await screen.findByText("Answers come from Lyra's last scan");
    // Not a role query: jsdom throws computing styles for one in this tree.
    expect(container.querySelector('[role="log"]')?.getAttribute('aria-live')).toBe('polite');
    expect(container.querySelector('textarea')?.getAttribute('aria-label')).toBe('Message to Lyra');
  });

  it('keeps no text below the 12px floor in the header or the disclosure', async () => {
    boot(false);
    const { container } = render(<ChatWidget open onClose={() => {}} />);
    await screen.findByText("Answers come from Lyra's last scan");
    const header = screen.getByText("Answers come from Lyra's last scan");
    expect(header.className).not.toMatch(/text-\[(9|10|11)px\]/);
    expect(container.querySelector('details')?.className ?? '').not.toMatch(/text-\[(9|10|11)px\]/);
  });
});

describe('ChatWidget with the book shared', () => {
  it('names the book in the header and offers the book starters', async () => {
    boot(true);
    render(<ChatWidget open onClose={() => {}} />);
    expect(await screen.findByText("Answers come from Lyra's last scan and your book")).toBeTruthy();
    expect(screen.getByText('Watchlist')).toBeTruthy();
  });
});

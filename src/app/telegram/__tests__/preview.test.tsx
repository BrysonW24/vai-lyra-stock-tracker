// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { buildTelegramTextForEvent } from '@/lib/notifications/telegram-templates';
import { PREVIEW_EVENTS, PREVIEW_SYMBOLS, TelegramPreview, telegramHtmlToNodes } from '../TelegramPreview';

afterEach(cleanup);

/** What a reader reads in Telegram: the message without its markup. */
const plain = (html: string) =>
  html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

describe('What reaches you', () => {
  it('is marked as an example with made-up names and prices', () => {
    render(<TelegramPreview />);
    expect(screen.getByRole('heading', { name: 'What reaches you' })).toBeTruthy();
    const label = screen.getByRole('note');
    expect(label.textContent).toContain('Example');
    expect(label.textContent).toContain('Made-up names and prices');
    // A digit in every name, so none can be a listed US or ASX code.
    for (const symbol of PREVIEW_SYMBOLS) expect(symbol).toMatch(/\d/);
  });

  it('shows each message exactly as the Telegram renderer writes it, with no live link', () => {
    const { container } = render(<TelegramPreview />);
    const bubbles = within(container.querySelector('ul')!).getAllByRole('listitem');
    expect(bubbles).toHaveLength(PREVIEW_EVENTS.length);
    PREVIEW_EVENTS.forEach((event, index) => {
      expect(bubbles[index]!.textContent).toBe(plain(buildTelegramTextForEvent(event)));
    });
    expect(container.querySelector('a')).toBeNull();
    const [level, digest] = bubbles.map((bubble) => bubble.textContent ?? '');
    expect(level).toContain('Fell below your US$42 level');
    expect(level).toContain('Example Orbital Co (XORB1) · satellites');
    expect(level).toContain('🔻 US$41.20 at the hourly close, Wed 16 Dec');
    expect(level).toContain('You set US$42.00 on 3 Dec.');
    expect(digest).toContain('2 strong setups and 4 to watch today');
    expect(digest.split('Research, not advice.')).toHaveLength(2);
  });
});

describe('telegramHtmlToNodes', () => {
  it('draws the renderer tags and never turns escaped text into markup', () => {
    const { container } = render(
      <p>{telegramHtmlToNodes('<b>Title</b>\n<blockquote>💡 <b>Why:</b> a &amp; b &lt;script&gt;</blockquote>\n<a href="https://example.test">Open in Lyra</a> <i>Research, not advice.</i> <code>$X1</code>')}</p>,
    );
    expect(container.querySelector('strong')?.textContent).toBe('Title');
    expect(container.querySelector('span.block strong')?.textContent).toBe('Why:');
    expect(container.querySelector('script')).toBeNull();
    expect(container.textContent).toContain('a & b <script>');
    expect(container.querySelector('a')).toBeNull();
    expect(container.querySelector('em')?.textContent).toBe('Research, not advice.');
    expect(container.querySelector('code')?.textContent).toBe('$X1');
  });
});

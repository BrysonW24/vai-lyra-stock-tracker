// @vitest-environment jsdom
/**
 * The ticker page while it loads, as ticker.html draws it: the cards hold their sizes with grey bars, so nothing
 * jumps when the figures arrive (Lyra-check-b, GAPS.md, 17 Dec).
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TickerLoading from '@/app/tickers/[symbol]/loading';

const jar = new Map<string, string>();
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined) }) }));

vi.mock('@/lib/supabase/server', () => ({ getSessionUser: async () => null }));

beforeEach(() => jar.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  document.cookie = 'lyra_demo=; path=/; max-age=0';
});

const draw = async () => render(await TickerLoading());

describe('the ticker loading frame', () => {
  it('draws who, the price, the two buttons, and the score in the page order, as grey bars', async () => {
    const { container } = await draw();
    const order = ['who', 'price', 'actions', 'score'].map((part) => container.querySelector(`[data-testid="loading-${part}"]`));
    expect(order.every(Boolean)).toBe(true);
    for (let i = 1; i < order.length; i += 1) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // The bars are pictures of what is coming, hidden from a screen reader; no figure is made up.
    expect(container.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(10);
    order.forEach((part) => expect(part!.getAttribute('aria-hidden')).toBe('true'));
    expect(container.textContent).not.toMatch(/\d/);
  });

  it('holds the looking-around note above the cards for a visitor, as the page does, and no space for anyone else', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'sample');
    // The page's main holds the note, then the cards. Here the cards' grid and the loading line are all there is.
    await draw();
    expect(screen.queryByText('You are looking around.')).toBeNull();
    expect(screen.getByRole('main').children).toHaveLength(2);
    cleanup();
    jar.set('lyra_demo', '1');
    document.cookie = 'lyra_demo=1; path=/';
    const { container } = await draw();
    const [note, cards] = screen.getByRole('main').children;
    expect(note!.textContent).toContain('You are looking around.');
    expect(cards!.contains(container.querySelector('[data-testid="loading-who"]'))).toBe(true);
    expect(cards!.contains(container.querySelector('[data-testid="loading-score"]'))).toBe(true);
  });

  it('says "Loading the page" once, as a status, and keeps the busy page marked', async () => {
    await draw();
    expect(screen.getAllByRole('status').map((s) => s.textContent)).toContain('Loading the page');
    expect(screen.getByRole('main').getAttribute('aria-busy')).toBe('true');
  });

  it('sits in the shell\'s own column: 1120px, centred, with the same space at the sides', async () => {
    await draw();
    expect([...screen.getByRole('main').classList]).toEqual(expect.arrayContaining(['mx-auto', 'max-w-[1120px]', 'px-[16px]', 'md:px-[24px]']));
  });

  // The shell's 72px rail from 1280 up shows everywhere but the daily view (simple, not short): the frame
  // leaves the same room, so the cards do not jump sideways when the page arrives (Lyra-comms review, 17 Dec).
  it.each([
    ['no stored choice (simple, the daily view)', {}, false],
    ['simple with the short menu', { lyra_view: 'simple', lyra_short_nav: '1' }, true],
    ['full view', { lyra_view: 'full' }, true],
  ] as const)('leaves room for the rail only where the page draws it: %s', async (_name, stored, rail) => {
    for (const [name, value] of Object.entries(stored)) jar.set(name, value);
    const { container } = await draw();
    expect(container.querySelector('[data-testid="ticker-loading"]')!.className.includes('xl:pl-[72px]')).toBe(rail);
    // The daily view's header is 64px tall from 1280 up, as the shell's; elsewhere it is 56px from 640 up.
    expect(container.querySelector('[data-testid="ticker-loading"] > div > div')!.className.includes('xl:h-[64px]')).toBe(!rail);
  });
});

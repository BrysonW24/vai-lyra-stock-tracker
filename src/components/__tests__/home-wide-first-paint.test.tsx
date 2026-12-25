// @vitest-environment jsdom
/**
 * Home starts in two columns on a device that last drew Lyra at laptop width, so no card is taken down and built
 * again once the app starts. The note of the width is one small cookie; a wrong or missing one costs a single redraw.
 */
import { cleanup, render, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandLayout } from '@/components/CommandLayout';
import { HomeWidthNote } from '@/components/HomeWidthNote';
import { HOME_WIDE_COOKIE, homeWideCookie, parseHomeWide } from '@/lib/home-width';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const DEFAULT_ON = ['book', 'needs-you', 'markets-tape', 'watching', 'telegram', 'setups', 'movers', 'news-tape', 'coming-up', 'alerts', 'au-tape'];
const built: string[] = [];
function Card({ id }: { id: string }) {
  useEffect(() => {
    built.push(id);
  }, [id]);
  return <p>{`widget ${id}`}</p>;
}
const sections = DEFAULT_ON.map((id) => ({ id, node: <Card id={id} /> }));
const ids = (selector: string) => [...document.querySelectorAll(selector)].map((cell) => cell.getAttribute('data-widget'));

let changed: (() => void) | undefined;
function screenWidth(wide: () => boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      get matches() {
        return wide() && query === '(min-width: 1100px)';
      },
      addEventListener: (_: string, listener: () => void) => {
        changed = listener;
      },
      removeEventListener: () => {},
    }),
  });
}
const stored = () => document.cookie.match(new RegExp(`(?:^|;\\s*)${HOME_WIDE_COOKIE}=([^;]*)`))?.[1];

beforeEach(() => {
  installMemoryStorage();
  built.length = 0;
  changed = undefined;
  // Outside Australia, so the Australia tape is not added once the app starts: only the width is under test.
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'America/New_York' } as Intl.ResolvedDateTimeFormatOptions);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, 'matchMedia');
  document.cookie = `${HOME_WIDE_COOKIE}=; path=/; max-age=0`;
});

describe('Home, told the screen was laptop width', () => {
  it('is in two columns in the page the server sends', () => {
    const page = document.createElement('div');
    page.innerHTML = renderToString(<CommandLayout sections={sections} startWide />);
    expect(page.querySelector('[data-home-wide]')).not.toBeNull();
    expect([...page.querySelectorAll('[data-home-stack="left"] > [data-widget]')].map((cell) => cell.getAttribute('data-widget'))).toEqual(['telegram', 'setups', 'coming-up', 'alerts']);
    // Told nothing, the server sends the one column every width can draw.
    page.innerHTML = renderToString(<CommandLayout sections={sections} />);
    expect(page.querySelector('[data-home-wide]')).toBeNull();
  });

  it('builds each card once on a laptop', async () => {
    screenWidth(() => true);
    render(<CommandLayout sections={sections} startWide />);
    expect(document.querySelector('[data-home-wide]')).not.toBeNull();
    await waitFor(() => expect(built.length).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect([...built].sort()).toEqual(DEFAULT_ON.filter((id) => id !== 'au-tape').sort());
  });

  it('goes back to one column in the reader order when the screen is a phone after all', async () => {
    screenWidth(() => false);
    render(<CommandLayout sections={sections} startWide />);
    await waitFor(() => expect(document.querySelector('[data-home-wide]')).toBeNull());
    expect(ids('[data-home-widgets] > [data-widget]')).toEqual(DEFAULT_ON.filter((id) => id !== 'au-tape'));
  });

  it('still reaches two columns on a laptop that was told nothing', async () => {
    screenWidth(() => true);
    render(<CommandLayout sections={sections} />);
    await waitFor(() => expect(document.querySelector('[data-home-wide]')).not.toBeNull());
  });
});

describe('the note of the width', () => {
  it('says wide or not and nothing else, and follows the window', () => {
    let wide = true;
    screenWidth(() => wide);
    render(<HomeWidthNote />);
    expect(stored()).toBe('1');
    wide = false;
    changed?.();
    expect(stored()).toBe('0');
    expect(homeWideCookie(true)).toBe('lyra_wide=1; path=/; max-age=31536000; SameSite=Lax');
  });

  it('writes nothing where the screen cannot be asked', () => {
    render(<HomeWidthNote />);
    expect(stored()).toBeUndefined();
  });

  it('takes only its own "1" as wide', () => {
    expect(parseHomeWide('1')).toBe(true);
    for (const raw of ['0', 'true', 'wide', '', undefined, null, '1; path=/']) expect(parseHomeWide(raw)).toBe(false);
  });
});

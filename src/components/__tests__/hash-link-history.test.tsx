// @vitest-environment jsdom
/**
 * A history entry the browser made for a # link is handed to Next.js, once, and nothing else is touched.
 * Back and Forward themselves are proved in real browsers: tests/e2e/back-after-hash.e2e.ts.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ pathname: '/radar', search: '' }));
vi.mock('next/navigation', () => ({ usePathname: () => at.pathname, useSearchParams: () => new URLSearchParams(at.search) }));

import { HashLinkHistory, adoptEntry } from '@/components/HashLinkHistory';

const NEXT = { __NA: true, tree: 'radar' };
let replace: ReturnType<typeof vi.spyOn>;
/** What a browser does for a pressed # link: its own entry with no state, then popstate. */
const pressHashLink = (address: string) => {
  window.history.pushState(null, '', address);
  window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
};

beforeEach(() => {
  Object.assign(at, { pathname: '/radar', search: '' });
  window.history.replaceState(NEXT, '', '/radar');
  replace = vi.spyOn(window.history, 'replaceState');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('hands the entry of a # link to Next.js at its own address, with the # kept', () => {
  render(<HashLinkHistory />);
  pressHashLink('/radar#main');
  expect(replace.mock.calls).toEqual([[null, '', `${window.location.origin}/radar#main`]]);
  expect(window.location.hash).toBe('#main');
});

it('does so on a page with a search, however its address writes a space', () => {
  Object.assign(at, { search: 'theme=power+grid' });
  render(<HashLinkHistory />);
  pressHashLink('/radar?theme=power%20grid#main');
  expect(replace).toHaveBeenCalledTimes(1);
});

it('leaves alone an entry that already has its state', () => {
  render(<HashLinkHistory />);
  window.history.pushState(NEXT, '', '/radar#main');
  window.dispatchEvent(new PopStateEvent('popstate', { state: NEXT }));
  expect(replace).not.toHaveBeenCalled();
});

it('follows the reader to the next page', () => {
  const { rerender } = render(<HashLinkHistory />);
  Object.assign(at, { pathname: '/terms' });
  rerender(<HashLinkHistory />);
  pressHashLink('/terms#contact');
  expect(replace).toHaveBeenCalledTimes(1);
});

it.each([['/terms', ''], ['/radar', '?theme=energy']])('loads an entry for another page (%s%s) rather than marking it as this one', (pathname, search) => {
  // A stand-in window: jsdom cannot load a page, or say that one was asked for.
  const history = { state: null, replaceState: vi.fn() };
  const location = { pathname, search, href: `https://lyra.example${pathname}${search}#main`, reload: vi.fn() };
  adoptEntry({ pathname: '/radar', search: '' }, { history, location } as unknown as Window);
  expect(history.replaceState).not.toHaveBeenCalled();
  expect(location.reload).toHaveBeenCalledTimes(1);
});

it('stops listening when it goes', () => {
  render(<HashLinkHistory />).unmount();
  pressHashLink('/radar#main');
  expect(replace).not.toHaveBeenCalled();
});

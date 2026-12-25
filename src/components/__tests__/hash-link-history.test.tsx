// @vitest-environment jsdom
/**
 * A pressed # link gets its history entry through Next.js, once, and nothing else is touched.
 * Back and Forward themselves are proved in real browsers: tests/e2e/back-after-hash.e2e.ts.
 */
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import type React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
afterEach(async () => {
  // Lets a press announce itself before the next test listens.
  await new Promise((done) => { setTimeout(done); });
  cleanup();
  vi.restoreAllMocks();
});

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

describe('a pressed link', () => {
  let push: ReturnType<typeof vi.spyOn>;
  /** Shows a link and presses it. The browser's own jump is held back at the very end: jsdom's differs from a browser's. */
  const press = (link: React.ReactElement, init: MouseEventInit = {}) => {
    render(<>{link}<HashLinkHistory /></>);
    push = vi.spyOn(window.history, 'pushState');
    const target = screen.getByText('Go');
    const click = createEvent.click(target, { button: 0, ...init });
    let prevented: boolean | null = null;
    const end = (event: Event) => { prevented = event.defaultPrevented; event.preventDefault(); };
    window.addEventListener('click', end);
    fireEvent(target, click);
    window.removeEventListener('click', end);
    return prevented;
  };
  const address = () => `${window.location.origin}/radar#main`;

  it.each([['#main'], ['/radar#main']])('to %s on this page gets its entry before the browser jumps, and the jump still happens', (href) => {
    expect(press(<a href={href}><span>Go</span></a>)).toBe(false);
    expect(push.mock.calls).toEqual([[null, '', address()]]);
  });

  it('is announced once, after the jump, to the screens that open a part by its #', async () => {
    const heard = vi.fn();
    window.addEventListener('hashchange', heard);
    press(<a href="#main">Go</a>);
    expect(heard).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(heard).toHaveBeenCalled());
    window.removeEventListener('hashchange', heard);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard.mock.calls[0]![0]).toMatchObject({ oldURL: `${window.location.origin}/radar`, newURL: address() });
  });

  it('adds no second entry when the address already has that #', () => {
    window.history.replaceState(NEXT, '', '/radar#main');
    press(<a href="#main">Go</a>);
    expect(push).not.toHaveBeenCalled();
  });

  it.each<[string, React.ReactElement, MouseEventInit]>([
    ['with cmd', <a key="a" href="#main">Go</a>, { metaKey: true }],
    ['with ctrl', <a key="a" href="#main">Go</a>, { ctrlKey: true }],
    ['with shift', <a key="a" href="#main">Go</a>, { shiftKey: true }],
    ['with alt', <a key="a" href="#main">Go</a>, { altKey: true }],
    ['with the middle button', <a key="a" href="#main">Go</a>, { button: 1 }],
    ['on a link that opens a new tab', <a key="a" href="#main" target="_blank">Go</a>, {}],
    ['on a download', <a key="a" href="#main" download>Go</a>, {}],
    ['that a handler already took', <a key="a" href="#main" onClick={(event) => event.preventDefault()}>Go</a>, {}],
    ['on a link to another page', <a key="a" href="/terms#contact">Go</a>, {}],
    ['on a link with no #', <a key="a" href="/radar">Go</a>, {}],
    ['on a link to the same page with another search', <a key="a" href="/radar?theme=energy#main">Go</a>, {}],
    ['on something that is not a link', <button key="a" type="button">Go</button>, {}],
  ])('%s is left alone', (_name, link, init) => {
    press(link, init);
    expect(push).not.toHaveBeenCalled();
  });

  it('before Next.js has marked the page is left to the browser, and its entry adopted', () => {
    window.history.replaceState(null, '', '/radar');
    press(<a href="#main">Go</a>);
    expect(push).not.toHaveBeenCalled();
  });
});

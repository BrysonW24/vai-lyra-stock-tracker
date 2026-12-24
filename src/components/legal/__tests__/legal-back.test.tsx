// @vitest-environment jsdom
/**
 * Back on Privacy, Terms and Disclaimer, as legal-page.html's builder note asks: "Back (to /welcome):
 * the back arrow; back to where the reader came from when there is history." A reader who opened the
 * page from Support or sign-up goes back there; one who arrived from outside Lyra goes to /welcome.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

const router = { back: vi.fn(), push: vi.fn() };

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const PAGES: [string, string][] = [
  ['privacy', '@/app/privacy/page'],
  ['terms', '@/app/terms/page'],
  ['disclaimer', '@/app/disclaimer/page'],
];

/** The page a browser says it came from. */
function cameFrom(address: string) {
  Object.defineProperty(document, 'referrer', { value: address, configurable: true });
}

beforeEach(() => {
  router.back.mockClear();
  router.push.mockClear();
});

afterEach(() => {
  cleanup();
  cameFrom('');
});

describe('Back on the legal pages', () => {
  it.each(PAGES)('/%s, opened from outside Lyra: Back goes to /welcome', async (_name, path) => {
    const { default: Page } = (await import(/* @vite-ignore */ path)) as { default: () => ReactNode };
    cameFrom('https://example.com/a-link');
    window.history.pushState({}, '', window.location.pathname);
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(router.push).toHaveBeenCalledWith('/welcome');
    expect(router.back).not.toHaveBeenCalled();
  });

  it.each(PAGES)('/%s, opened from another Lyra page: Back goes to that page', async (_name, path) => {
    const { default: Page } = (await import(/* @vite-ignore */ path)) as { default: () => ReactNode };
    cameFrom(`${window.location.origin}/support`);
    window.history.pushState({}, '', window.location.pathname);
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
  });
});

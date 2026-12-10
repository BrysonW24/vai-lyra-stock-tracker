// @vitest-environment jsdom
/**
 * Row 472: a new visitor follows the device's light or dark setting until they choose one; a saved
 * choice always wins. Row 339: the welcome page's setup button keeps its near-black words at 4.5 to
 * 1 or better across its whole gradient (the blue end was 3.5 to 1).
 */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeToggle } from '@/components/ThemeToggle';
import { THEME_INIT_SCRIPT, THEME_KEY, getStoredTheme } from '@/lib/theme';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, prefetch: () => {} }),
  usePathname: () => '/welcome',
  useSearchParams: () => new URLSearchParams(),
}));

const root = () => document.documentElement;
function deviceSays(scheme: 'dark' | 'light') {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes(scheme), media: query, addEventListener: () => {}, removeEventListener: () => {} }));
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: window.matchMedia ?? globalThis.matchMedia });
}
/** The server's attribute, then the script that runs before paint. */
function firstPaint() {
  root().setAttribute('data-theme', 'light');
  new Function(THEME_INIT_SCRIPT)();
}
const pressed = () => screen.getAllByRole('button').find((button) => button.getAttribute('aria-pressed') === 'true')?.textContent?.trim();

beforeEach(() => installMemoryStorage());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  root().removeAttribute('data-theme');
  document.head.innerHTML = '';
});

describe('a new visitor follows the device until they choose (row 472)', () => {
  it('opens dark, with Dark selected, on a device set to dark', async () => {
    deviceSays('dark');
    firstPaint();
    expect(root().hasAttribute('data-theme')).toBe(false);
    expect(getStoredTheme()).toBe('dark');
    render(<ThemeToggle />);
    expect(await screen.findByRole('button', { pressed: true })).toBeTruthy();
    expect(pressed()).toBe('Dark');
  });

  it('opens light on a device set to light', () => {
    deviceSays('light');
    firstPaint();
    expect(root().getAttribute('data-theme')).toBe('light');
    expect(getStoredTheme()).toBe('light');
  });

  it('keeps a saved choice over the device, both ways', () => {
    deviceSays('dark');
    window.localStorage.setItem(THEME_KEY, 'light');
    firstPaint();
    expect(root().getAttribute('data-theme')).toBe('light');
    expect(getStoredTheme()).toBe('light');

    deviceSays('light');
    window.localStorage.setItem(THEME_KEY, 'dark');
    firstPaint();
    expect(root().hasAttribute('data-theme')).toBe(false);
    expect(getStoredTheme()).toBe('dark');
  });
});

const channel = (hex: string, at: number) => {
  const value = parseInt(hex.slice(at, at + 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

describe('the welcome setup button (row 339)', () => {
  it('reads at 4.5 to 1 or better at every stop of its gradient', async () => {
    const page = (await import('@/app/welcome/page')) as unknown as { default: () => ReactNode | Promise<ReactNode> };
    const { container } = render(<>{await page.default()}</>);
    const button = [...container.querySelectorAll('a')].find((a) => /from-\[#/.test(a.getAttribute('class') ?? '')) as HTMLElement;
    expect(button).toBeTruthy();
    const classes = (button.getAttribute('class') ?? '').split(/\s+/);
    const ink = classes.map((cls) => cls.match(/^text-\[(#[0-9a-fA-F]{6})\]$/)?.[1]).find(Boolean) as string;
    const stops = classes.map((cls) => cls.match(/^(?:from|via|to)-\[(#[0-9a-fA-F]{6})\]$/)?.[1]).filter(Boolean) as string[];
    expect(stops).toHaveLength(3);
    for (const stop of stops) expect(contrast(ink, stop), `${ink} on ${stop}`).toBeGreaterThanOrEqual(4.5);
  });
});

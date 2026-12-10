// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import RootLayout, { viewport } from '@/app/layout';
import { THEME_COLOR, THEME_INIT_SCRIPT, THEME_KEY, getStoredTheme, setTheme } from '@/lib/theme';

vi.mock('@/app/globals.css', () => ({}));
vi.mock('@/components/PinGate', () => ({ PinGate: () => null }));
vi.mock('@/components/NotificationEngagementBeacon', () => ({ NotificationEngagementBeacon: () => null }));
vi.mock('@/components/UsageTracker', () => ({ UsageTracker: () => null }));
vi.mock('@/components/ExternalLinkBoundary', () => ({ ExternalLinkBoundary: () => null }));
vi.mock('@vercel/analytics/next', () => ({ Analytics: () => null }));
vi.mock('@vercel/speed-insights/next', () => ({ SpeedInsights: () => null }));

// This Node build gives jsdom no localStorage, so a small one stands in.
const store = new Map<string, string>();
Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    clear: () => store.clear(),
  },
});
vi.stubGlobal('localStorage', window.localStorage);

const root = () => document.documentElement;
/** What the browser has before the script runs: the server's attribute. */
function firstPaint() {
  root().setAttribute('data-theme', 'light');
  new Function(THEME_INIT_SCRIPT)();
}

afterEach(() => {
  window.localStorage.clear();
  root().removeAttribute('data-theme');
  document.head.innerHTML = '';
});

describe('theme default', () => {
  it('serves light HTML', () => {
    expect(renderToStaticMarkup(<RootLayout>x</RootLayout>)).toMatch(/<html[^>]*data-theme="light"/);
  });

  it('shows a first visit in light', () => {
    firstPaint();
    expect(root().getAttribute('data-theme')).toBe('light');
    expect(getStoredTheme()).toBe('light');
  });

  it('keeps dark for someone who chose it', () => {
    window.localStorage.setItem(THEME_KEY, 'dark');
    firstPaint();
    expect(root().hasAttribute('data-theme')).toBe(false);
    expect(getStoredTheme()).toBe('dark');
  });

  it('switches both ways and remembers', () => {
    setTheme('dark');
    expect(root().hasAttribute('data-theme')).toBe(false);
    setTheme('light');
    expect(root().getAttribute('data-theme')).toBe('light');
    expect(window.localStorage.getItem(THEME_KEY)).toBe('light');
  });
});

/** The colour a phone browser paints its bar: the first theme-color meta in the page. */
const barColour = () => document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content;

describe('the phone browser bar', () => {
  const served = () => {
    document.head.innerHTML = `<meta name="theme-color" content="${viewport.themeColor}">`;
  };

  it('is light on a first visit', () => {
    served();
    firstPaint();
    expect(viewport.themeColor).toBe(THEME_COLOR.light);
    expect(barColour()).toBe(THEME_COLOR.light);
  });

  it('is dark before paint for someone who chose dark', () => {
    served();
    window.localStorage.setItem(THEME_KEY, 'dark');
    firstPaint();
    expect(barColour()).toBe(THEME_COLOR.dark);
  });

  it('follows the switch both ways without piling up tags', () => {
    served();
    setTheme('dark');
    setTheme('dark');
    expect(barColour()).toBe(THEME_COLOR.dark);
    expect(document.head.querySelectorAll('meta[name="theme-color"]')).toHaveLength(2);
    setTheme('light');
    expect(barColour()).toBe(THEME_COLOR.light);
    expect(document.head.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1);
  });
});

describe('the installed app on the light default', () => {
  it('draws the iPhone status bar in dark ink, not white over a light page', async () => {
    const { metadata } = await import('@/app/layout');
    expect(metadata.appleWebApp).toMatchObject({ statusBarStyle: 'default' });
  });

  it('starts and themes the installed app in the light colours', async () => {
    const { readFileSync } = await import('node:fs');
    const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')) as { theme_color: string; background_color: string };
    expect(manifest.theme_color).toBe(THEME_COLOR.light);
    expect(manifest.background_color).toBe(THEME_COLOR.light);
  });
});

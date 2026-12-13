import { readFileSync } from 'fs';
import path from 'path';
import { runInNewContext } from 'node:vm';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Toggle } from '@/components/Toggle';
import { DEFAULT_THEME, THEME_INIT_SCRIPT, THEME_KEY } from '@/lib/theme';
import { APP_VERSION, RELEASES } from '@/lib/version';

const root = path.resolve(__dirname, '../../..');

describe('row 355 - the shared switch keeps a thumb-sized target on every notification and alert screen', () => {
  const html = renderToStaticMarkup(<Toggle checked={false} onChange={() => {}} label="Daily digest" />);

  it('is a labelled switch that reports its state', () => {
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain('aria-label="Daily digest"');
  });

  it('draws at 46x28 but expands its tap area to at least 44px in both axes', () => {
    expect(html).toContain('h-[28px]');
    expect(html).toContain('w-[46px]');
    // after:-inset-y-[8px] makes 28 + 16 = 44 tall; after:-inset-x-[2px] makes 46 + 4 = 50 wide.
    expect(html).toContain('after:-inset-y-[8px]');
    expect(html).toContain('after:-inset-x-[2px]');
    expect(28 + 2 * 8).toBeGreaterThanOrEqual(44);
    expect(46 + 2 * 2).toBeGreaterThanOrEqual(44);
  });

  it('is covered by the global touch-floor rule for switches', () => {
    const css = readFileSync(path.join(root, 'src/app/globals.css'), 'utf8');
    expect(css).toContain("[role='switch']");
  });
});

describe('row 356 - first paint honors saved theme, then the device, with light as the fallback', () => {
  it('defaults to light', () => {
    expect(DEFAULT_THEME).toBe('light');
  });

  it.each([
    { saved: null, deviceDark: undefined, paintsDark: false },
    { saved: null, deviceDark: true, paintsDark: true },
    { saved: null, deviceDark: false, paintsDark: false },
    { saved: 'light', deviceDark: true, paintsDark: false },
    { saved: 'dark', deviceDark: false, paintsDark: true },
  ])('paints correctly for saved $saved and device dark $deviceDark', ({ saved, deviceDark, paintsDark }) => {
    const removeAttribute = vi.fn();
    const insertBefore = vi.fn();
    runInNewContext(THEME_INIT_SCRIPT, {
      localStorage: { getItem: (key: string) => key === THEME_KEY ? saved : null },
      window: { matchMedia: deviceDark === undefined ? undefined : () => ({ matches: deviceDark }) },
      document: {
        documentElement: { removeAttribute },
        createElement: () => ({ setAttribute: vi.fn() }),
        head: { insertBefore, firstChild: null },
      },
    });
    if (paintsDark) {
      expect(removeAttribute).toHaveBeenCalledExactlyOnceWith('data-theme');
      expect(insertBefore).toHaveBeenCalledTimes(1);
    } else {
      expect(removeAttribute).not.toHaveBeenCalled();
      expect(insertBefore).not.toHaveBeenCalled();
    }
  });
});

describe('row 64 - the re-walk has one unambiguous version to walk against', () => {
  it('release entries are unique and strictly newest-first', () => {
    const v = RELEASES.map((r) => r.version);
    expect(new Set(v).size).toBe(v.length);
    const num = (s: string) => s.split('.').map(Number);
    for (let i = 1; i < v.length; i++) {
      const [a, b] = [num(v[i - 1]), num(v[i])];
      const newer = a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2];
      expect(newer, `${v[i - 1]} should be newer than ${v[i]}`).toBe(true);
    }
  });

  it('the live version is the newest release and matches package.json', () => {
    expect(APP_VERSION).toBe(RELEASES[0].version);
    const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string };
    expect(pkg.version).toBe(APP_VERSION);
  });
});

import { readFileSync } from 'fs';
import path from 'path';
import { runInNewContext } from 'node:vm';
import { describe, it, expect, vi } from 'vitest';
import { DEFAULT_THEME, THEME_INIT_SCRIPT, THEME_KEY } from '@/lib/theme';
import { APP_VERSION, RELEASES } from '@/lib/version';

const root = path.resolve(__dirname, '../../..');

describe('row 356 - first paint honors saved theme, otherwise light whatever the device says', () => {
  it('defaults to light', () => {
    expect(DEFAULT_THEME).toBe('light');
  });

  it.each([
    { saved: null, deviceDark: undefined, paintsDark: false },
    { saved: null, deviceDark: true, paintsDark: false },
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

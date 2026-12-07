import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Guard for the readability floors in globals.css (vd-ux-ui conventions 02 and 03). The floor is a
 * list of class names, so a new size it does not name would paint under 12px on a phone unnoticed.
 */
const src = join(__dirname, '../..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '__tests__' || entry.name === 'generated') return [];
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const css = readFileSync(join(src, 'app/globals.css'), 'utf8');
const escape = (cls: string) => `.${cls.replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`)}`;
const code = sources(src).map((file) => readFileSync(file, 'utf8')).join('\n');

describe('readability floors', () => {
  it('floors every pixel type size under 12px', () => {
    const used = new Set(code.match(/(?:[a-z0-9-]+:)*text-\[\d+(?:\.\d+)?px\]/g));
    const uncovered = [...used].filter((cls) => {
      const px = Number(cls.match(/\[(\d+(?:\.\d+)?)px/)![1]);
      return px < 12 && !css.includes(`${escape(cls)},`) && !css.includes(`${escape(cls)} {`);
    });
    expect(uncovered).toEqual([]);
  });

  it('does not size type under 12px in rem or em', () => {
    // 0.8rem is 12px at the 15px root.
    const used = code.match(/text-\[0?\.\d+(?:rem|em)\]/g) ?? [];
    expect(used.filter((cls) => Number(cls.match(/\[(0?\.\d+)/)![1]) < 0.8)).toEqual([]);
  });

  it('keeps Tailwind xs at the floor', () => {
    const config = readFileSync(join(src, '../tailwind.config.ts'), 'utf8');
    expect(config).toMatch(/xs: \['0\.8rem'/);
  });

  it('keeps the phone floors for running copy and drawn controls', () => {
    const phone = css.slice(css.lastIndexOf('Phone floors'));
    expect(phone).toContain('@media (max-width: 640px)');
    for (const cls of ['text-xs', 'text-[10px]', 'text-[11px]', 'text-[12px]', 'text-[13px]']) {
      expect(phone).toContain(escape(cls));
    }
    expect(phone).toMatch(/font-size: 14px/);
    expect(phone).toMatch(/min-height: 28px/);
  });
});

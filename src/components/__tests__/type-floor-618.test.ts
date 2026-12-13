import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import tailwindConfig from '../../../tailwind.config';

/**
 * Row 618: the 12px type floor held only up to 760px, so a tablet (768) and the desktop (1280) read
 * the app header, labels and copy at 11px. This resolves the floor from globals.css at each width,
 * the way the browser would, and checks every small size the code asks for lands on 12px or more.
 */
const src = join(__dirname, '../..');
const css = readFileSync(join(src, 'app/globals.css'), 'utf8');

/** Each `--lyra-type-floor` declaration with the @media conditions around it. */
function floorDeclarations(): { px: number; media: string[] }[] {
  const found: { px: number; media: string[] }[] = [];
  const stack: (string | null)[] = [];
  let pending = '';
  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    if (ch === '{') {
      const head = pending.trim();
      stack.push(head.startsWith('@media') ? head : null);
      pending = '';
    } else if (ch === '}') {
      stack.pop();
      pending = '';
    } else if (ch === ';') {
      const decl = pending.match(/--lyra-type-floor:\s*(\d+(?:\.\d+)?)px/);
      if (decl) found.push({ px: Number(decl[1]), media: stack.filter((m): m is string => m !== null) });
      pending = '';
    } else {
      pending += ch;
    }
  }
  return found;
}

/** Whether a width-only media query applies at this viewport width. */
function applies(media: string, width: number): boolean {
  const max = media.match(/max-width:\s*(\d+)px/);
  const min = media.match(/min-width:\s*(\d+)px/);
  if (max && width > Number(max[1])) return false;
  if (min && width < Number(min[1])) return false;
  return true;
}

/** The floor in force at a width: the last declaration whose media all apply, as the cascade picks. */
function floorAt(width: number): number {
  const live = floorDeclarations().filter((d) => d.media.every((m) => applies(m, width)));
  expect(live.length).toBeGreaterThan(0);
  return live[live.length - 1].px;
}

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '__tests__' || entry.name === 'generated') return [];
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

describe('the 12px type floor holds at every width (row 618)', () => {
  for (const width of [375, 768, 1024, 1280]) {
    it(`is 12px at ${width}`, () => {
      expect(floorAt(width)).toBe(12);
    });
  }

  it('never declares a floor under 12px', () => {
    expect(floorDeclarations().filter((d) => d.px < 12)).toEqual([]);
  });

  it('puts every small pixel size the app uses on 12px or more at 768 and 1280', () => {
    const code = sources(src).map((file) => readFileSync(file, 'utf8')).join('\n');
    const small = [...new Set(code.match(/(?:[a-z0-9-]+:)*text-\[\d+(?:\.\d+)?px\]/g))].filter(
      (cls) => Number(cls.match(/\[(\d+(?:\.\d+)?)px/)![1]) < 12,
    );
    expect(small.length).toBeGreaterThan(0);
    // The floor block sizes these classes to max(floor, 11px), so the floor alone decides.
    expect(css).toMatch(/font-size: max\(var\(--lyra-type-floor\), 11px\);/);
    for (const width of [768, 1280]) expect(Math.max(floorAt(width), 11)).toBeGreaterThanOrEqual(12);
  });

  it('keeps Tailwind xs at 12px on the root size globals.css sets', () => {
    const xs = (tailwindConfig.theme?.extend?.fontSize as Record<string, [string, unknown]>).xs[0];
    const root = Number(/html\s*\{[^}]*?font-size:\s*(\d+)px/.exec(css)?.[1]);
    expect(root).toBeGreaterThan(0);
    expect(parseFloat(xs) * root).toBeGreaterThanOrEqual(12);
  });
});

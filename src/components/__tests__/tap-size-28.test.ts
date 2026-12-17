/**
 * min-h-7 is the 28px a control gets with a mouse. At the 15px root, Tailwind's stock 1.75rem painted at 26.25px,
 * so the size is read from the CSS the config really generates, not from the config text.
 */
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import { describe, expect, it } from 'vitest';
import tailwindConfig from '../../../tailwind.config';

async function css(classes: string): Promise<string> {
  const result = await postcss([tailwindcss({ ...tailwindConfig, content: [{ raw: classes, extension: 'html' }] })]).process('@tailwind utilities;', { from: undefined });
  return result.css;
}

describe('the 28px mouse height', () => {
  it('min-h-7 generates min-height: 28px, and min-h-11 still 44px', async () => {
    const out = await css('min-h-7 min-h-11 md:min-h-7');
    expect(out).toMatch(/\.min-h-7\s*\{\s*min-height:\s*28px/);
    expect(out).toMatch(/\.min-h-11\s*\{\s*min-height:\s*44px/);
    expect(out).toMatch(/min-height:\s*28px/);
    expect(out).not.toContain('1.75rem');
  });

  it('moves only minHeight: h-7 and p-7 keep the stock scale', async () => {
    const out = await css('h-7 p-7');
    expect(out).toMatch(/\.h-7\s*\{\s*height:\s*1\.75rem/);
    expect(out).toMatch(/\.p-7\s*\{\s*padding:\s*1\.75rem/);
  });
});

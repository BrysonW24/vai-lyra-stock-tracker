/**
 * Reading a computed CSS colour for the contrast checks, in Node (not inside page.evaluate): the page
 * hands back the raw string and this turns it into numbers.
 *
 * Chrome reports a colour as `rgb(...)`/`rgba(...)` with 0-255 channels, or, for a colour made with
 * color-mix() or a wide-gamut value, as `color(srgb r g b / a)` with 0-1 channels. Reading the second
 * as if it were the first makes every colour near-black, so a faint label passes any contrast check.
 * Any other format throws: a check that cannot read the colour must fail, never guess.
 */
export type Rgba = [number, number, number, number];

const NUMBER = /^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i;

function num(part: string, css: string): number {
  if (!NUMBER.test(part)) throw new Error(`Cannot read colour component "${part}" in "${css}"`);
  return Number(part);
}

function alphaOf(part: string | undefined, css: string): number {
  if (part === undefined) return 1;
  const value = part.endsWith('%') ? num(part.slice(0, -1), css) / 100 : num(part, css);
  if (value < 0 || value > 1) throw new Error(`Alpha out of range in "${css}"`);
  return value;
}

/** Split "a, b, c, d", "a b c / d" or "a b c" into the channels and the optional alpha. */
function channelsAndAlpha(body: string, css: string): { channels: string[]; alpha?: string } {
  const [main, slashAlpha, extra] = body.split('/').map((part) => part.trim());
  if (extra !== undefined) throw new Error(`Cannot read colour "${css}"`);
  const parts = main.split(/[\s,]+/).filter(Boolean);
  if (slashAlpha !== undefined) return parts.length === 3 ? { channels: parts, alpha: slashAlpha } : fail(css);
  if (parts.length === 3) return { channels: parts };
  if (parts.length === 4) return { channels: parts.slice(0, 3), alpha: parts[3] };
  return fail(css);
}

function fail(css: string): never {
  throw new Error(`Cannot read colour "${css}"`);
}

/** A computed colour as [r, g, b, a]: channels 0-255, alpha 0-1. */
export function parseColour(raw: string): Rgba {
  const css = raw.trim().toLowerCase();
  if (css === 'transparent') return [0, 0, 0, 0];
  const rgb = /^rgba?\((.*)\)$/.exec(css);
  if (rgb) {
    const { channels, alpha } = channelsAndAlpha(rgb[1], raw);
    const [r, g, b] = channels.map((part) => {
      if (part.endsWith('%')) fail(raw);
      const value = num(part, raw);
      if (value < 0 || value > 255) fail(raw);
      return value;
    });
    return [r, g, b, alphaOf(alpha, raw)];
  }
  const srgb = /^color\(\s*srgb\s+(.*)\)$/.exec(css);
  if (srgb) {
    const { channels, alpha } = channelsAndAlpha(srgb[1], raw);
    if (!/\//.test(srgb[1]) && alpha !== undefined) fail(raw);
    const [r, g, b] = channels.map((part) => {
      if (part.endsWith('%')) fail(raw);
      const value = num(part, raw);
      if (value < 0 || value > 1) fail(raw);
      return value * 255;
    });
    return [r, g, b, alphaOf(alpha, raw)];
  }
  return fail(raw);
}

function luminance([r, g, b]: number[]): number {
  const [lr, lg, lb] = [r, g, b].map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

/** WCAG contrast of `text` painted over an opaque `back` (a see-through `text` is blended in first). */
export function contrast(text: Rgba, back: Rgba): number {
  if (back[3] !== 1) throw new Error('contrast needs an opaque background');
  const over = [0, 1, 2].map((i) => text[i] * text[3] + back[i] * (1 - text[3]));
  const [light, dark] = [luminance(over), luminance(back)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

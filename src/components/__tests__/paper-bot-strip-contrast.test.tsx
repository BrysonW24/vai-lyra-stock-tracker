// @vitest-environment jsdom
/** The first-trade button's violet label holds 4.5:1 on its own fill in the light theme. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PaperBotStrip } from '@/components/paper-bot/PaperBotStrip';
import type { PaperAccountSummary } from '@/lib/trading/paper-account-store';

afterEach(cleanup);

const css = readFileSync(path.resolve(__dirname, '../../styles/lyra-tokens.css'), 'utf8');
const light = css.slice(css.indexOf(":root[data-theme='light'] {"));
const token = (name: string) => light.match(new RegExp(`--lyra-${name}-rgb: (\\d+) (\\d+) (\\d+)`))!.slice(1).map(Number);
const mix = (top: number[], under: number[], alpha: number) => top.map((v, i) => v * alpha + under[i] * (1 - alpha));
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('PaperBotStrip first-trade button, light theme', () => {
  it.each([
    ['at rest', ''],
    ['under the pointer', 'hover:'],
  ])('reads at 4.5:1 or better %s', (_state, hover) => {
    render(<PaperBotStrip account={{ fillCount: 0, openPositions: 0 } as PaperAccountSummary} />);
    const classes = screen.getByRole('link', { name: /Start your first trade/ }).className.split(/\s+/);
    // The light-theme fill wins over the shared one when the button carries it.
    const alphaOf = (prefix: string) => classes.find((c) => c.startsWith(`${prefix}bg-blue-deep/`))?.split('/')[1];
    const raw = alphaOf(`[[data-theme=light]_&]:${hover}`) ?? alphaOf(hover)!;
    const alpha = raw.startsWith('[') ? Number(raw.slice(1, -1)) : Number(raw) / 100;
    const fill = mix(token('blue-deep'), token('blue-tint'), alpha);
    expect(contrast(token('pending'), fill)).toBeGreaterThanOrEqual(4.5);
  });
});

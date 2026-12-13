// @vitest-environment jsdom
/**
 * Row 551 (V5B-082): in dark the example text in the "Log a trade" boxes was the browser's grey at
 * 7.3 to 1, so the form looked already filled in; in light it was 2.5 to 1. Examples now use the
 * dim ink (readable, well under typed text) and say "e.g.". The rating prompt's Send, before a star
 * is picked, is a flat grey button with readable words, not white on a faded gradient.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

import { RatingPrompt } from '@/components/RatingPrompt';
import { LogTradeForm } from '@/components/trades/LogTradeForm';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

type Theme = 'dark' | 'light';
type Rgb = number[];
const styles = path.resolve(__dirname, '../..');
const tokensCss = readFileSync(path.join(styles, 'styles/lyra-tokens.css'), 'utf8');
const globalsCss = readFileSync(path.join(styles, 'app/globals.css'), 'utf8');
const lightAt = tokensCss.indexOf(":root[data-theme='light'] {");
const tokenBlock: Record<Theme, string> = { dark: tokensCss.slice(0, lightAt), light: tokensCss.slice(lightAt) };
/** A colour token's value in one theme, from the stylesheet the app ships. */
const token = (name: string, theme: Theme): Rgb => {
  const hex = tokenBlock[theme].match(new RegExp(`--lyra-${name}:\\s*#([0-9a-fA-F]{6})`))?.[1];
  if (!hex) throw new Error(`no --lyra-${name} in ${theme}`);
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
};
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};
const THEMES: Theme[] = ['dark', 'light'];
const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
/** The colour token the app's one `::placeholder` rule names. */
const placeholderToken = () => globalsCss.match(/(?:input|textarea)::placeholder\s*\{[^}]*?color:\s*var\(--lyra-([a-z0-9-]+)\)/)?.[1];

describe('example text in a box', () => {
  it.each(THEMES)('%s: reads as an example, at 4.5 to 1 or more and under half of typed text', (theme) => {
    const name = placeholderToken();
    expect(name, 'the ::placeholder rule sets a colour from a token').toBeTruthy();
    const example = contrast(token(name as string, theme), token('panel', theme));
    const typed = contrast(token('ink', theme), token('panel', theme));
    expect(example).toBeGreaterThanOrEqual(4.5);
    expect(example).toBeLessThan(typed / 2);
  });

  it('says "e.g." in each Log a trade box, and those boxes take the shared example colour', () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ valid: true, price: 100 }) })));
    const { container } = render(<LogTradeForm />);
    const boxes = [...container.querySelectorAll('input[placeholder]')];
    expect(boxes.map((box) => box.getAttribute('placeholder'))).toEqual(['e.g. NVDA', 'e.g. 10', 'e.g. 120.50']);
    for (const box of boxes) {
      // Typed text is the full ink; no box sets its own example colour over the shared rule.
      expect(classesOf(box)).toContain('text-ink');
      expect(classesOf(box).filter((cls) => /^placeholder:text-/.test(cls))).toEqual([]);
    }
    // The ticker box upper-cases what is typed, not the words "e.g.".
    expect(classesOf(screen.getByPlaceholderText('e.g. NVDA'))).toEqual(expect.arrayContaining(['uppercase', 'placeholder:normal-case']));
  });
});

describe('the rating prompt before a star is picked', () => {
  it('shows Send as a flat grey button with readable words, in both themes', async () => {
    window.history.pushState({}, '', '/?rate=now');
    render(<RatingPrompt />);
    const send = (await waitFor(() => screen.getByRole('button', { name: 'Send' }))) as HTMLButtonElement;
    expect(send.getAttribute('aria-disabled')).toBe('true');
    const classes = classesOf(send);
    // The gradient is taken off and the fill and words are set; nothing fades the button.
    expect(classes).toEqual(expect.arrayContaining(['aria-disabled:bg-none', 'aria-disabled:bg-panel-deep', 'aria-disabled:text-ink-dim']));
    expect(classes.filter((cls) => /^(aria-)?disabled:opacity-/.test(cls))).toEqual([]);
    for (const theme of THEMES) {
      expect(contrast(token('ink-dim', theme), token('panel-deep', theme))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('says in words why Send does nothing yet, keeps it reachable, and drops the reason after a star', async () => {
    window.history.pushState({}, '', '/?rate=now');
    const fetchSpy = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    vi.stubGlobal('fetch', fetchSpy);
    render(<RatingPrompt />);
    const send = (await waitFor(() => screen.getByRole('button', { name: 'Send' }))) as HTMLButtonElement;
    // Not natively disabled, so it stays in the tab order and a keyboard reader reaches it.
    expect(send.disabled).toBe(false);
    send.focus();
    expect(document.activeElement).toBe(send);
    const why = screen.getByText('Pick a star to send.');
    expect(why.id).toBe('rating-send-why');
    expect(send.getAttribute('aria-describedby')).toBe('rating-send-why');
    // 12px, visible text.
    expect(classesOf(why)).toContain('text-xs');
    // A click before a star sends nothing.
    fireEvent.click(send);
    expect(fetchSpy).not.toHaveBeenCalled();
    // After one star the reason goes, and Send is live.
    fireEvent.click(screen.getAllByRole('button', { name: /star/i })[3]);
    expect(screen.queryByText('Pick a star to send.')).toBeNull();
    expect(send.getAttribute('aria-disabled')).toBe('false');
    expect(send.getAttribute('aria-describedby')).toBeNull();
  });
});

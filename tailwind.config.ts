import type { Config } from 'tailwindcss';

/*
 * Tailwind mirror of the LYRA DESIGN TOKENS - v1.7.0 (2026-12-25).
 * Source of truth: lyra-ux/TOKENS.md + src/styles/lyra-tokens.css (same version).
 * v1.1.0 THEMING: colours reference the token RGB-channel vars via
 * `rgb(var(--lyra-x-rgb) / <alpha-value>)` - this keeps opacity modifiers (bg-panel/60)
 * working AND lets a light theme re-theme every utility by overriding the vars under
 * :root[data-theme="light"]. `node lyra-ux/check-tokens.mjs` enforces the mirror.
 * The pre-2026-08-02 "warm paper" palette was removed at v1.0.0; the real light palette
 * lives in lyra-tokens.css (light block), not here.
 */
const SYSTEM_FONT = [
  '-apple-system',
  'BlinkMacSystemFont',
  '"SF Pro Text"',
  '"SF Pro Display"',
  'system-ui',
  '"Helvetica Neue"',
  'Arial',
  'sans-serif',
];

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // rgb(var(--lyra-x-rgb) / <alpha-value>): opacity modifiers work AND the token re-themes
        // when :root[data-theme="light"] overrides the channel vars. Var names are spelled out (not
        // built from a helper) so lyra-ux/check-tokens.mjs can verify each reference in the file text.
        ground: 'rgb(var(--lyra-ground-rgb) / <alpha-value>)',
        chrome: 'rgb(var(--lyra-chrome-rgb) / <alpha-value>)',
        panel: {
          DEFAULT: 'rgb(var(--lyra-panel-rgb) / <alpha-value>)',
          deep: 'rgb(var(--lyra-panel-deep-rgb) / <alpha-value>)',
        },
        well: 'rgb(var(--lyra-well-rgb) / <alpha-value>)',
        // The empty part of a bar or a step strip.
        track: 'rgb(var(--lyra-track-rgb) / <alpha-value>)',
        line: {
          DEFAULT: 'rgb(var(--lyra-line-rgb) / <alpha-value>)',
          strong: 'rgb(var(--lyra-line-strong-rgb) / <alpha-value>)',
          hair: 'rgb(var(--lyra-hairline-rgb) / <alpha-value>)',
        },
        ink: {
          DEFAULT: 'rgb(var(--lyra-ink-rgb) / <alpha-value>)',
          title: 'rgb(var(--lyra-ink-title-rgb) / <alpha-value>)',
          '2': 'rgb(var(--lyra-ink-2-rgb) / <alpha-value>)',
          '3': 'rgb(var(--lyra-ink-3-rgb) / <alpha-value>)',
          dim: 'rgb(var(--lyra-ink-dim-rgb) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'rgb(var(--lyra-accent-rgb) / <alpha-value>)',
          border: 'rgb(var(--lyra-accent-border-rgb) / <alpha-value>)',
          tint: 'rgb(var(--lyra-accent-tint-rgb) / <alpha-value>)',
        },
        teal: {
          DEFAULT: 'rgb(var(--lyra-teal-rgb) / <alpha-value>)',
          tint: 'rgb(var(--lyra-teal-tint-rgb) / <alpha-value>)',
        },
        positive: {
          DEFAULT: 'rgb(var(--lyra-positive-rgb) / <alpha-value>)',
          tint: 'rgb(var(--lyra-positive-tint-rgb) / <alpha-value>)',
        },
        negative: {
          DEFAULT: 'rgb(var(--lyra-negative-rgb) / <alpha-value>)',
          soft: 'rgb(var(--lyra-negative-soft-rgb) / <alpha-value>)',
          tint: 'rgb(var(--lyra-negative-tint-rgb) / <alpha-value>)',
        },
        pending: {
          DEFAULT: 'rgb(var(--lyra-pending-rgb) / <alpha-value>)',
          tint: 'rgb(var(--lyra-pending-tint-rgb) / <alpha-value>)',
        },
        // A named thing's colour in a chart (a holding): series-1 to series-8, in that order, never a status.
        series: {
          1: 'rgb(var(--lyra-series-1-rgb) / <alpha-value>)',
          2: 'rgb(var(--lyra-series-2-rgb) / <alpha-value>)',
          3: 'rgb(var(--lyra-series-3-rgb) / <alpha-value>)',
          4: 'rgb(var(--lyra-series-4-rgb) / <alpha-value>)',
          5: 'rgb(var(--lyra-series-5-rgb) / <alpha-value>)',
          6: 'rgb(var(--lyra-series-6-rgb) / <alpha-value>)',
          7: 'rgb(var(--lyra-series-7-rgb) / <alpha-value>)',
          8: 'rgb(var(--lyra-series-8-rgb) / <alpha-value>)',
        },
        blue: {
          DEFAULT: 'rgb(var(--lyra-blue-rgb) / <alpha-value>)',
          deep: 'rgb(var(--lyra-blue-deep-rgb) / <alpha-value>)',
          info: 'rgb(var(--lyra-blue-info-rgb) / <alpha-value>)',
          focus: 'rgb(var(--lyra-blue-focus-rgb) / <alpha-value>)',
          tint: 'rgb(var(--lyra-blue-tint-rgb) / <alpha-value>)',
        },
      },
      // The root is 15px, so Tailwind's stock `xs` painted at 11.25px - under the 12px floor.
      fontSize: {
        xs: ['0.8rem', { lineHeight: '1.15rem' }],
        // `sm` and `base` in pixels, as the renders draw them (14 and 16): on the 15px root the stock
        // rem sizes painted 13.1 and 15. The line heights are Tailwind's own, unchanged, so no row
        // grows taller (approved 20 Dec, uplift/lyra-ux-ui.md).
        sm: ['14px', { lineHeight: '1.25rem' }],
        base: ['16px', { lineHeight: '1.5rem' }],
        // The kit's five sizes in pixels (lyra-ux/TOKENS.md), so a screen can match its render exactly.
        // Size only: the line height stays as inherited.
        small: '12px',
        sub: '14px',
        body: '16px',
        title: '20px',
        figure: '34px',
      },
      // The root is 15px, so Tailwind's stock `11` (2.75rem) painted at 41px - under the 44px touch
      // target it is used for. Sizes only: `spacing` would also move offsets and indents.
      height: { 11: '44px' },
      width: { 11: '44px' },
      // The 28px a mouse gets (min-h-7) is 26.25px at this root, for the same reason; sizes only.
      minHeight: { 7: '28px', 11: '44px' },
      minWidth: { 11: '44px' },
      // The lesson win card's medal pops once, as learn-lesson.html draws its first 0.6s; under reduced
      // motion it is still (`motion-reduce:animate-none`).
      keyframes: {
        pop: { '0%': { transform: 'scale(0.6)', opacity: '0' }, '100%': { transform: 'scale(1)', opacity: '1' } },
        // learn-home.html's journey: the current lesson's ring breathes, and the line draws itself once.
        // Both are `motion-safe:` only, so reduced motion shows the still frame.
        'journey-pulse': { '0%, 100%': { transform: 'scale(1)', opacity: '1' }, '50%': { transform: 'scale(1.5)', opacity: '0.5' } },
        'journey-draw': { '0%': { strokeDashoffset: '700' }, '55%, 100%': { strokeDashoffset: '0' } },
      },
      animation: {
        pop: 'pop 0.6s ease-out',
        'journey-pulse': 'journey-pulse 1.8s ease-in-out infinite',
        'journey-draw': 'journey-draw 3.6s ease-out 1 forwards',
      },
      borderRadius: {
        // The kit's two radii in pixels, as every render draws them: cards 14, controls 10. `card` and
        // `control` are the renders' names (--r-card, --r-control) for the same two values.
        panel: '14px',
        cell: '10px',
        card: '14px',
        control: '10px',
      },
      // Apple's system face everywhere. `mono` is the same stack on purpose: `font-mono` marks
      // figures, which line up with tabular numerals (globals.css), not with a typewriter face.
      // Real code blocks keep monospace (globals.css).
      fontFamily: {
        sans: SYSTEM_FONT,
        mono: SYSTEM_FONT,
      },
    },
  },
  plugins: [],
};

export default config;

import type { ReactNode } from 'react';

/**
 * The landing page's shared look (welcome.html). Colours are written as light literals: the page's own
 * theme rules (src/app/welcome/welcome-theme.ts) give each its dark token, so the page follows the theme.
 */

/** The frosted card every section sits on. */
export const GLASS = 'w-glass rounded-[18px] border border-white/80 bg-white/60 backdrop-blur-[16px]';
export const INK = 'text-[#0E1E3A]';
/** The mockup's second ink: sub lines, status words, captions. */
export const INK_2 = 'text-[#4a5a72]';
export const INK_3 = 'text-[#5A6B82]';
export const H2 = `text-[24px] font-[650] leading-tight tracking-[-0.02em] ${INK} lg:text-[32px]`;
export const SECTION = 'py-[30px] lg:py-[42px]';
/** The quiet button: a bordered card-coloured control, 44px or taller. */
export const QUIET = `inline-flex min-h-[44px] items-center justify-center rounded-[12px] border border-line-strong bg-white/70 px-5 text-[15px] font-[550] ${INK} hover:underline`;

/** Status colours as the mockup draws them: green on, purple learning, amber off or example data. */
export const STATUS_COLOUR = {
  on: '#1f9d66',
  running: '#1f9d66',
  learning: '#8b6be0',
  off: '#c9862b',
  example: '#c9862b',
  unknown: '#9aa7b5',
} as const;
export type StatusKind = keyof typeof STATUS_COLOUR;

/**
 * A status in words with its dot. The word carries the meaning; the dot is decoration. A sheet is drawn
 * outside the page's own theme rules, so there the words take the theme's ink.
 */
export function Status({ kind, children, className = '', sheet = false }: { kind: StatusKind; children: ReactNode; className?: string; sheet?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-[6px] text-[13px] font-semibold ${sheet ? 'text-ink-2' : INK_2} ${className}`}>
      <span aria-hidden className="h-[9px] w-[9px] shrink-0 rounded-full" style={{ background: STATUS_COLOUR[kind] }} />
      {children}
    </span>
  );
}

/** One line of a sheet. Each sentence is its own line. */
export function SheetLines({ lines }: { lines: string[] }) {
  return (
    <div className="space-y-2 text-sub leading-relaxed text-ink-2">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

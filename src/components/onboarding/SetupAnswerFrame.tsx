'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Check, ChevronLeft, type LucideIcon } from 'lucide-react';
import { Action, IconTile, SourceLine } from '@/components/ScreenKit';

/** A single answer from Finish setting up. The page owns saving, failure and return to Home. */
export function SetupAnswerFrame({ label, title, sub, eyebrow, counts = 'Step', step, total, done, back, close, saving, children, action, note }: {
  label: string;
  title: string;
  /**
   * A list opened from an answer, as the renders' .head: Back, the title at 20px and this muted line
   * beside it, with no progress bar and no Close.
   */
  sub?: string;
  eyebrow?: string;
  /** What the bar counts, said beside the number: screens are steps. */
  counts?: 'Step' | 'Question';
  step: number;
  total: number;
  done?: boolean;
  back: () => void;
  /** Close in the top bar. A screen the render draws without one leaves it out. */
  close?: () => void;
  saving?: boolean;
  children: ReactNode;
  action?: ReactNode;
  /** The words before "How it works" on the source line under the action. */
  note?: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'nearest' });
  }, [title]);
  const progress = done ? 'done' : `${counts} ${step} of ${total}`;
  const backButton = (
    <button type="button" aria-label="Back" disabled={saving} onClick={back} className="-ml-[12px] grid h-11 w-11 shrink-0 place-items-center text-ink-2">
      <ChevronLeft size={20} aria-hidden />
    </button>
  );
  return (
    <div className={`mx-auto flex min-h-[min(100dvh,760px)] w-full max-w-xl flex-col px-[16px] pb-[max(24px,env(safe-area-inset-bottom))] ${sub === undefined ? 'pt-[max(10px,env(safe-area-inset-top))]' : 'pt-[max(12px,env(safe-area-inset-top))]'} text-ink`}>
      {sub === undefined ? (
        <div className="mb-[16px] flex items-center gap-[12px]">
          {backButton}
          <div className="min-w-0 flex-1">
            <div className="h-[6px] overflow-hidden rounded-full bg-well" role="progressbar" aria-label={label}
              aria-valuemin={1} aria-valuemax={total} aria-valuenow={step} aria-valuetext={progress}>
              <div className="h-full rounded-full bg-blue" style={{ width: `${step * 100 / total}%` }} />
            </div>
            <p aria-hidden className="mt-[4px] text-xs text-ink-3">{label} · {progress}</p>
          </div>
          {close && <Action quiet onClick={close} disabled={saving}>Close</Action>}
        </div>
      ) : (
        // The kit's PageHeader draws the same, but its title cannot take focus, and a screen that swaps
        // in place moves focus to its title.
        <div className="mb-[12px] flex items-center gap-[8px]">
          {backButton}
          <div className="min-w-0">
            <h1 tabIndex={-1} ref={heading} className="text-title font-bold leading-[1.15] tracking-[-0.01em] outline-none">{title}</h1>
            <p className="text-sub text-ink-3">{sub}</p>
          </div>
        </div>
      )}
      <fieldset disabled={saving} className="grid min-w-0 gap-[12px]">
        {eyebrow && <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">{eyebrow}</p>}
        {sub === undefined && (
          <h1 tabIndex={-1} ref={heading} className="text-[clamp(1.25rem,6.1vw,1.5rem)] font-bold leading-[1.15] tracking-[-0.025em] outline-none">{title}</h1>
        )}
        {children}
      </fieldset>
      {(action || note) && <footer className="mt-auto pt-6">
        {action}
        {note && <div className={action ? 'mt-[12px]' : ''}><SourceLine words={note} /></div>}
      </footer>}
    </div>
  );
}

/** A tap goes straight to a new screen. Use buttons so arrowing through radio
 * options never moves a keyboard user on before they confirm their choice. */
export function AnswerRow({ name, second, icon, picture, picked, onClick }: {
  name: string;
  second?: string;
  icon?: LucideIcon;
  /** In place of the icon tile. */
  picture?: ReactNode;
  picked: boolean;
  onClick: () => void;
}) {
  return (
    <li className="border-b border-line last:border-none">
      <button type="button" aria-pressed={picked} onClick={onClick}
        className={`flex min-h-[56px] w-full items-center gap-[12px] px-[16px] py-[8px] text-left focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue ${picked ? 'bg-blue-tint' : 'hover:bg-well'}`}>
        {picture ?? (icon && <IconTile icon={icon} row />)}
        <span className="min-w-0 flex-1">
          <span className="block text-body font-semibold text-ink">{name}</span>
          {second && <span className="block text-xs text-ink-3">{second}</span>}
        </span>
        {/* The kit's pick mark (ChoiceList mark="pick"): 24px, a 1.5px ring, the tick at 14px. */}
        <span aria-hidden className={`grid h-[24px] w-[24px] shrink-0 place-items-center rounded-full border-[1.5px] ${picked ? 'border-blue bg-blue text-white' : 'border-line-strong bg-panel'}`}>
          {picked && <Check size={14} strokeWidth={3} />}
        </span>
      </button>
    </li>
  );
}

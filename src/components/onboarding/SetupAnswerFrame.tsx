'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { Check, ChevronLeft, type LucideIcon } from 'lucide-react';
import { Action, IconTile } from '@/components/ScreenKit';

/** A single answer from Finish setting up. The page owns saving, failure and return to Home. */
export function SetupAnswerFrame({ label, title, eyebrow, step, total, done, back, close, saving, children, action, note }: {
  label: string;
  title: string;
  eyebrow?: string;
  step: number;
  total: number;
  done?: boolean;
  back: () => void;
  close: () => void;
  saving?: boolean;
  children: ReactNode;
  action?: ReactNode;
  note?: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'nearest' });
  }, [title]);
  const progress = done ? 'done' : `${step} of ${total}`;
  return (
    <div className="mx-auto flex min-h-[min(100dvh,760px)] w-full max-w-xl flex-col px-[16px] pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(10px,env(safe-area-inset-top))] text-ink">
      <div className="mb-[16px] flex items-center gap-[12px]">
        <button type="button" aria-label="Back" disabled={saving} onClick={back} className="-ml-[12px] grid h-11 w-11 shrink-0 place-items-center text-ink-2">
          <ChevronLeft size={20} aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <div className="h-[6px] overflow-hidden rounded-full bg-well" role="progressbar" aria-label={label}
            aria-valuemin={1} aria-valuemax={total} aria-valuenow={step} aria-valuetext={progress}>
            <div className="h-full rounded-full bg-blue" style={{ width: `${step * 100 / total}%` }} />
          </div>
          <p aria-hidden className="mt-[4px] text-xs text-ink-3">{label} · {progress}</p>
        </div>
        <Action quiet onClick={close} disabled={saving}>Close</Action>
      </div>
      <fieldset disabled={saving} className="grid min-w-0 gap-[12px]">
        {eyebrow && <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">{eyebrow}</p>}
        <h1 tabIndex={-1} ref={heading} className="text-[clamp(1.3125rem,6.7vw,1.625rem)] font-bold leading-[1.15] tracking-[-0.025em] outline-none">{title}</h1>
        {children}
      </fieldset>
      {(action || note) && <footer className="mt-auto pt-6">
        {action}
        {note && <p className="mt-1 text-center text-xs text-ink-3">
          {note} · <Link href="/account/how-it-works" className="inline-flex min-h-11 items-center text-blue-info">How it works</Link>
        </p>}
      </footer>}
    </div>
  );
}

/** A tap goes straight to a new screen. Use buttons so arrowing through radio
 * options never moves a keyboard user on before they confirm their choice. */
export function AnswerRow({ name, second, icon, picked, onClick }: {
  name: string;
  second?: string;
  icon?: LucideIcon;
  picked: boolean;
  onClick: () => void;
}) {
  return (
    <li className="border-b border-line last:border-none">
      <button type="button" aria-pressed={picked} onClick={onClick}
        className={`flex min-h-[56px] w-full items-center gap-[12px] px-[16px] py-[8px] text-left focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue ${picked ? 'bg-blue-tint' : 'hover:bg-well'}`}>
        {icon && <IconTile icon={icon} row />}
        <span className="min-w-0 flex-1">
          <span className="block text-body font-semibold text-ink">{name}</span>
          {second && <span className="block text-xs text-ink-3">{second}</span>}
        </span>
        <span aria-hidden className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border ${picked ? 'border-blue bg-blue text-white' : 'border-line-strong bg-panel'}`}>
          {picked && <Check size={16} />}
        </span>
      </button>
    </li>
  );
}

'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { SheetHead } from '@/components/ScreenKitForms';
import { containFocus, registerDialog } from '@/lib/focus-trap';

type DetailDrawerProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
} & (
  | {
      /**
       * For one item opened from a list (an event, a name): Back in place of Close and the name at the page
       * title's size, on the page's own ground with the renders' 12px between blocks, so the cards inside
       * read as they do on a page. The renders draw no badge there. Without it the drawer is unchanged.
       */
      back: true;
      badge?: never;
    }
  | { back?: false; badge?: ReactNode }
);

/**
 * Reusable right-slide explainer drawer. Right-anchored on desktop, full-screen sheet on
 * mobile; scrollable body, sticky header, slides in, closes on backdrop click or Esc. The
 * shared shell behind the calendar / signal / smart-money explainers (mirrors IpoDrawer).
 */
export function DetailDrawer({ open, onClose, title, subtitle, badge, back = false, children }: DetailDrawerProps) {
  const [shown, setShown] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  // Portal to <body> so the fixed overlay escapes any ancestor with a
  // backdrop-filter / transform (e.g. .terminal-panel), which would otherwise
  // become the containing block for `position: fixed` and trap the drawer
  // inside the panel - mislaying it and making the close button unclickable.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) {
      setShown(false);
      return;
    }
    // A drawer drawn already open shows nothing on its first pass, so there is no Back or Close to focus yet.
    if (!mounted) return;
    const id = requestAnimationFrame(() => setShown(true));
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
      containFocus(asideRef.current, e);
    }
    document.addEventListener('keydown', onKey);
    // Lock the page behind the drawer: without this, reaching the end of the drawer's
    // scroll chains into scrolling the page underneath (worst on mobile touch).
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Move focus in so Esc/tab act on the dialog, and return it on close.
    const previousFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const unregister = asideRef.current ? registerDialog(asideRef.current) : undefined;
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      unregister?.();
      previousFocus?.focus?.();
    };
  }, [open, onClose, mounted]);

  if (!open || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-50">
      <div
        className={`absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-300 ${shown ? 'opacity-100' : 'opacity-0'}`}
        onClick={onClose}
      />
      <aside
        ref={asideRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`absolute right-0 top-0 flex h-full w-full max-w-[440px] flex-col overflow-y-auto border-l border-line ${back ? 'bg-ground' : 'bg-chrome'} shadow-2xl transition-transform duration-300 ${
          shown ? 'translate-x-0' : 'translate-x-full'
        }`}
        style={{ paddingRight: 'env(safe-area-inset-right)' }}
      >
        {back ? (
          <div className="sticky top-0 z-10 bg-ground px-[16px] py-[12px]" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>
            <SheetHead title={title} sub={subtitle} onBack={onClose} backRef={closeRef} />
          </div>
        ) : (
          <div
            className="sticky top-0 z-10 flex items-start justify-between gap-2 border-b border-line bg-chrome/95 px-4 py-3 backdrop-blur"
            style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
          >
            <div className="min-w-0">
              {badge}
              {/* On a phone the title and the line under it wrap; they are only cut from 768px up. */}
              <p className="text-sm font-semibold text-ink md:truncate">{title}</p>
              {subtitle && <p className="mt-0.5 font-mono text-xs text-ink-3 md:truncate">{subtitle}</p>}
            </div>
            <button
              ref={closeRef}
              onClick={onClose}
              type="button"
              aria-label="Close"
              // 44px at every width. From 768px the negative margin keeps the header the height it had
              // with the old 32px button; a phone already had 44px and is unchanged.
              className="grid md:-my-1.5 h-11 w-11 shrink-0 place-items-center rounded border border-line-strong text-ink-3 transition hover:text-ink"
            >
              <X size={15} />
            </button>
          </div>
        )}
        {/* Bottom padding clears the iOS home indicator (same pattern as AppShell). */}
        <div className={back ? 'space-y-[12px] px-[16px]' : 'space-y-4 px-4 py-4'} style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
          {children}
        </div>
      </aside>
    </div>,
    document.body,
  );
}

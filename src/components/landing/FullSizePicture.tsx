'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { useModalDialog } from '@/components/useModalDialog';

type Picture = { src: string; width: number; height: number; alt: string };

/** One press of Larger or Smaller. */
const STEP = 1.5;
/** The largest a picture gets: twice its own size, past which it only blurs. */
const MOST = 2;
const CONTROL = 'grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-2 disabled:opacity-40';

const apart = (touches: TouchList) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);

/**
 * The picture over the whole screen, opened at its own size, where a slide's small words can be read.
 * It moves up, down and sideways inside its own box, and Larger, Smaller or a pinch changes its size;
 * the page behind keeps its place and its size.
 */
function FullSize({ title, picture, onClose }: { title: string; picture: Picture; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(picture.width);
  // The smallest size: the whole width in view, or the picture's own size where the box is wider.
  const [least, setLeast] = useState(0);
  const most = picture.width * MOST;
  useModalDialog({ open: true, container: panel, initialFocus: box, onEscape: onClose });

  /** Changes the size and keeps the point at (x, y) of the box where it is. */
  const resize = (from: number, wanted: number, x: number, y: number) => {
    const el = box.current;
    if (!el) return;
    const to = Math.min(most, Math.max(least, wanted));
    const left = el.scrollLeft + x;
    const top = el.scrollTop + y;
    flushSync(() => setWidth(to));
    el.scrollLeft = (left * to) / from - x;
    el.scrollTop = (top * to) / from - y;
  };
  const step = (by: number) => resize(width, width * by, (box.current?.clientWidth ?? 0) / 2, (box.current?.clientHeight ?? 0) / 2);

  useEffect(() => {
    const measure = () => setLeast(Math.min(picture.width, box.current?.clientWidth ?? 0));
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [picture.width]);

  // Read through a ref, so the listeners below are added once and still see the size now on screen.
  const now = useRef({ width, resize });
  now.current = { width, resize };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let start: { gap: number; width: number } | null = null;
    const begin = (event: TouchEvent) => {
      start = event.touches.length === 2 ? { gap: apart(event.touches), width: now.current.width } : null;
    };
    const move = (event: TouchEvent) => {
      if (!start || start.gap === 0 || event.touches.length !== 2) return;
      // The pinch is the picture's: without this the browser would enlarge the whole page.
      event.preventDefault();
      const at = el.getBoundingClientRect();
      const [a, b] = [event.touches[0], event.touches[1]];
      now.current.resize(now.current.width, (start.width * apart(event.touches)) / start.gap, (a.clientX + b.clientX) / 2 - at.left, (a.clientY + b.clientY) / 2 - at.top);
    };
    el.addEventListener('touchstart', begin, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', begin, { passive: true });
    return () => {
      el.removeEventListener('touchstart', begin);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', begin);
    };
  }, []);

  return (
    <div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-label={`${title}, full size`}
      className="fixed inset-0 z-[60] flex flex-col bg-panel pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]"
    >
      <div className="flex items-center gap-1 border-b border-line py-1 pl-4 pr-2">
        <p className="min-w-0 flex-1 break-words text-body font-semibold text-ink">{title}</p>
        <button type="button" aria-label="Smaller" disabled={width <= least} onClick={() => step(1 / STEP)} className={CONTROL}>
          <ZoomOut aria-hidden size={20} strokeWidth={1.8} />
        </button>
        <button type="button" aria-label="Larger" disabled={width >= most} onClick={() => step(STEP)} className={CONTROL}>
          <ZoomIn aria-hidden size={20} strokeWidth={1.8} />
        </button>
        <button type="button" aria-label="Close" onClick={onClose} className={CONTROL}>
          <X aria-hidden size={20} strokeWidth={1.8} />
        </button>
      </div>
      {/* Focus starts here, so the arrow keys move the picture straight away. */}
      <div ref={box} tabIndex={0} role="group" aria-label="Picture. Move it with the arrow keys." className="min-h-0 flex-1 touch-pan-x touch-pan-y overflow-auto overscroll-contain outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-focus">
        <Image src={picture.src} alt={picture.alt} width={picture.width} height={picture.height} unoptimized className="mx-auto h-auto max-w-none" style={{ width }} />
      </div>
    </div>
  );
}

/** A picture inside a sheet that opens full size when it is pressed. */
export function FullSizePicture({ title, ...picture }: Picture & { title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className="block w-full cursor-zoom-in rounded-cell focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-focus">
        <Image {...picture} alt={picture.alt} unoptimized className="h-auto w-full rounded-cell border border-line" />
        {/* The space sits outside the hidden words: one inside them is dropped from the spoken name. */}{' '}
        <span className="sr-only">Open it full size.</span>
      </button>
      {open ? createPortal(<FullSize title={title} picture={picture} onClose={() => setOpen(false)} />, document.body) : null}
    </>
  );
}

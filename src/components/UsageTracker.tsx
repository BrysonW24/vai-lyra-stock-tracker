'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { track } from '@vercel/analytics';
import { ensureSession, recordSurfaceVisit, accrueSurfaceDwell, startNewSession } from '@/lib/usage-store';
import { hide, input, show, startClock, take, type ActiveClock, type Step } from '@/lib/active-time';

/**
 * Usage tracking - two complementary layers:
 *
 *  1. LOCAL (private, in-app): feeds the "Your activity" page from the user's OWN browser storage -
 *     sessions, per-surface visits + dwell (the heatmap), all on-device, no server, no plan needed.
 *  2. VERCEL Web Analytics (owner-side aggregate): default pageviews are captured by <Analytics/>;
 *     this adds `page_time` and `ui_click` custom events (visible in the Vercel dashboard). `track()`
 *     is a safe no-op until Vercel Analytics is enabled, and custom events may require the Pro plan.
 *     Nothing pressed inside `data-usage="off"` is sent: there a label would say what a person sold.
 *
 * No PII, no content, no cookies - only the route + a visible label. Both layers are best-effort and
 * never block the app.
 */
export function UsageTracker() {
  const pathname = usePathname();
  const clock = useRef<ActiveClock>(startClock(Date.now()));
  const currentPath = useRef<string>(pathname);

  // One local session per browser session (deduped in the store).
  useEffect(() => {
    ensureSession();
  }, []);

  // Credit the page being left, as the active-time clock allows (src/lib/active-time.ts).
  const credit = (step: Step, path: string) => {
    clock.current = step.clock;
    const seconds = Math.round(step.creditMs / 1000);
    if (seconds > 0 && seconds < 3600) track('page_time', { path, seconds });
    if (step.creditMs > 0) accrueSurfaceDwell(path, step.creditMs);
    if (step.newSession) startNewSession();
  };

  // On route change: credit the path we are leaving, then count the local visit to the new surface.
  // Changing page is also an input: it restarts the idle grace, and after a long idle a new session.
  useEffect(() => {
    const now = Date.now();
    if (currentPath.current !== pathname) {
      credit(take(clock.current, now), currentPath.current);
      credit(input(clock.current, now), currentPath.current);
    }
    recordSurfaceVisit(pathname, 0);
    currentPath.current = pathname;
  }, [pathname]);

  // Inputs keep the clock running; hiding stops it and coming back starts it again, so hidden time
  // never counts. Page unload flushes what was earned.
  useEffect(() => {
    const onInput = () => credit(input(clock.current, Date.now()), currentPath.current);
    const onVisibility = () => {
      const now = Date.now();
      if (document.visibilityState === 'hidden') credit(hide(clock.current, now), currentPath.current);
      else credit(show(clock.current, now), currentPath.current);
    };
    const onPageHide = () => credit(take(clock.current, Date.now()), currentPath.current);
    const inputs = ['pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart'] as const;
    for (const name of inputs) window.addEventListener(name, onInput, { passive: true, capture: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      for (const name of inputs) window.removeEventListener(name, onInput, { capture: true });
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  // Delegated click tracking for buttons + links (Vercel only) - captures the visible label only.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const el = target?.closest('button, a[href]') as HTMLElement | null;
      if (!el || el.closest('[data-usage="off"]')) return;
      const label =
        el.getAttribute('aria-label') ||
        (el.textContent || '').trim().slice(0, 40) ||
        el.getAttribute('href') ||
        el.tagName.toLowerCase();
      track('ui_click', { label, path: currentPath.current });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  return null;
}

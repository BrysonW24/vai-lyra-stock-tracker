'use client';

import { useEffect, useRef, useState } from 'react';
import { Gauge, House, MessageSquareText, Sparkles, type LucideIcon } from 'lucide-react';
import { GitHubMark } from '@/components/GitHubMark';
import { OPEN_LAUNCHER_EVENT, openLauncher } from '@/lib/launcher-events';
import { markProductTourSeen, shouldAutoOpenProductTour, TOUR_SEEN_KEY } from '@/lib/product-tour';
import { SOLO_SCORED } from '@/lib/onboarding';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { Action, ICON, IconTile, type TileGroup } from '@/components/ScreenKit';
import { FlowSteps } from '@/components/ScreenKitCards';
import { FEEDBACK_IN_FOUR } from '@/components/feedback/steps';
import { useModalDialog } from '@/components/useModalDialog';

type Step = { icon: LucideIcon; group: TileGroup; title: string; body: string[]; /** The real button this card points at. */ spot?: string };

const STEPS: Step[] = [
  { icon: House, group: 'desk', title: 'This is Home', body: ['Your names come first.'] },
  { icon: Gauge, group: 'research', title: 'Each name gets a score', body: ['From 0 to 100.', 'Higher means more signs of a recovery.'] },
  { icon: Sparkles, group: 'learn', title: 'Ask anything', body: ['Tap Ask for a plain answer about any name.'], spot: 'a[aria-label^="Ask Lyra"], button[aria-label^="Ask Lyra"]' },
];

/** The last card where feedback becomes a GitHub issue (feedback.html, 1). Without that there is no such card. */
const FEEDBACK_STEP: Step = {
  icon: GitHubMark, group: 'desk', title: 'Lyra is in beta: ask for a change', body: ['A feature, a change or a bug.', 'It is always in Explore.'], spot: 'button[data-tour="explore"]',
};

export const OPEN_TOUR_EVENT = 'lyra:tour-open';
export const CLOSE_TOUR_EVENT = 'lyra:tour-close';
export const TOUR_REPLAY_KEY = 'lyra.tourReplay';

/** A window in the dimmer over the real button a card points at. The overlay still catches taps there. */
function Spotlight({ on }: { on: string }) {
  const [tab, setTab] = useState<DOMRect | null>(null);
  useEffect(() => {
    const update = () => {
      const buttons = document.querySelectorAll(on);
      const box = Array.from(buttons, (b) => b.getBoundingClientRect()).find((b) => b.width && b.height);
      setTab(box ?? null);
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [on]);
  return tab ? (
    <div aria-hidden className="pointer-events-none fixed rounded-control border-2 border-blue bg-blue-tint/20 shadow-[0_0_0_200vmax_rgb(0_0_0/40%)]"
      style={{ left: tab.left, top: tab.top, width: tab.width, height: tab.height }} />
  ) : <div aria-hidden className="pointer-events-none absolute inset-0 bg-black/40" />;
}

/** Shown once per device, or replayed on request from the profile menu. */
export function ProductTour({ feedback = false }: { /** Feedback becomes a GitHub issue here. */ feedback?: boolean } = {}) {
  const steps = feedback ? [...STEPS, FEEDBACK_STEP] : STEPS;
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const card = useRef<HTMLDivElement>(null);
  const forward = useRef<HTMLButtonElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const openAgain = () => {
      setIndex(0);
      setOpen(true);
      window.dispatchEvent(new Event(OPEN_TOUR_EVENT + ':shown'));
    };
    try {
      const seen = window.localStorage.getItem(TOUR_SEEN_KEY) === 'true';
      const replay = window.localStorage.getItem(TOUR_REPLAY_KEY) === 'true';
      if (replay) window.localStorage.removeItem(TOUR_REPLAY_KEY);
      if (replay || shouldAutoOpenProductTour(seen)) openAgain();
    } catch {
      // A reader with storage disabled can still replay the tour from Home.
    }
    window.addEventListener(OPEN_TOUR_EVENT, openAgain);
    return () => window.removeEventListener(OPEN_TOUR_EVENT, openAgain);
  }, []);

  useEffect(() => {
    if (!open) return;
    // Ignore requests from shortcuts behind the dialog. There is nothing to replay on Done.
    const blockLauncher = (event: Event) => event.stopImmediatePropagation();
    window.addEventListener(OPEN_LAUNCHER_EVENT, blockLauncher, true);
    return () => window.removeEventListener(OPEN_LAUNCHER_EVENT, blockLauncher, true);
  }, [open]);

  function close() {
    setOpen(false);
    markProductTourSeen();
    window.dispatchEvent(new Event(CLOSE_TOUR_EVENT));
  }

  /** The tour holds back every sheet while it is open, so it closes first and then opens this one. */
  function sendFeedback() {
    close();
    window.setTimeout(() => openLauncher('feedback'), 0);
  }

  useModalDialog({ open, container: card, initialFocus: forward, onEscape: close });
  if (!open) return null;

  const step = steps[index];
  const last = index === steps.length - 1;
  function move(by: number) {
    setIndex((i) => Math.max(0, Math.min(steps.length - 1, i + by)));
    forward.current?.focus();
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center overflow-hidden px-[10px] pb-[calc(84px+env(safe-area-inset-bottom))] sm:items-center sm:pb-0">
      {step.spot ? <Spotlight on={step.spot} /> : <div aria-hidden className="absolute inset-0 bg-black/40" />}
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-progress"
        aria-describedby="tour-step-title tour-step-body"
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            move(e.key === 'ArrowLeft' ? -1 : 1);
          }
        }}
        onTouchStart={(e) => {
          const touch = e.touches[0];
          start.current = e.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
        }}
        onTouchEnd={(e) => {
          const from = start.current;
          start.current = null;
          const to = e.changedTouches[0];
          if (from && to && to.clientX - from.x > Math.max(44, Math.abs(to.clientY - from.y))) move(-1);
        }}
        onTouchCancel={() => { start.current = null; }}
        className="terminal-panel relative max-h-[calc(100dvh-96px-env(safe-area-inset-bottom))] w-full max-w-md touch-pan-y overflow-y-auto rounded-panel bg-panel p-[16px] shadow-xl sm:max-h-[90dvh]"
      >
        <div className="flex min-h-[44px] items-center justify-between">
          <IconTile icon={step.icon} group={step.group} row />
          {!last && (
            <button type="button" aria-label="Skip tour" onClick={close}
              className="min-h-[44px] min-w-[44px] rounded-control border border-line-strong bg-panel px-[16px] text-body font-medium text-ink hover:bg-well">
              Skip
            </button>
          )}
        </div>
        <div aria-live="polite" aria-atomic="true">
          <p id="tour-progress" className="sr-only">Quick tour, {index + 1} of {steps.length}</p>
          <h2 id="tour-step-title" className="mt-[8px] text-title font-bold tracking-[-0.01em] text-ink">{step.title}</h2>
          <div id="tour-step-body" className="mt-[8px] text-body text-ink-2">
            {step.body.map((line) => <p key={line}>{line}</p>)}
            {index === 1 && (
              <p className="mt-[8px] text-xs text-ink-3">
                {isSupabaseConfigured()
                  ? 'Each US name in the scan, about twice an hour, gets a score.'
                  : `Lyra scores ${SOLO_SCORED}.`}
              </p>
            )}
          </div>
        </div>
        {step === FEEDBACK_STEP ? (
          <div className="mt-[16px] grid gap-[16px]">
            <FlowSteps short label="How feedback works" steps={FEEDBACK_IN_FOUR} />
            <Action quiet wide onClick={sendFeedback}>
              <MessageSquareText aria-hidden size={ICON.small} strokeWidth={ICON.stroke} /> Send feedback
            </Action>
          </div>
        ) : null}
        {/* Stays at the foot of the card, so a phone on its side shows Next and Done whole while the rest scrolls. */}
        <div className="sticky -bottom-[16px] -mx-[16px] -mb-[16px] flex items-center justify-between gap-3 bg-panel p-[16px]">
          <div aria-hidden className="flex gap-[6px]">
            {steps.map(({ title }, i) => (
              <span key={title} className={`h-[8px] rounded-full ${i === index ? 'w-[22px] bg-blue' : 'w-[8px] bg-well'}`} />
            ))}
          </div>
          <button ref={forward} type="button" onClick={() => last ? close() : move(1)}
            className="min-h-[44px] min-w-[44px] rounded-control bg-[image:var(--lyra-brand-gradient)] px-[16px] py-[6px] text-body font-semibold text-[color:var(--lyra-on-brand)]">
            {last ? 'Done' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
}

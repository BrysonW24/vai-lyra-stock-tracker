'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BriefcaseBusiness,
  GraduationCap,
  Radar,
  Sparkles,
  X,
} from 'lucide-react';
import { shouldAutoOpenProductTour, TOUR_SEEN_KEY } from '@/lib/product-tour';
import { SOLO_SCORED } from '@/lib/onboarding';
import { TAP } from '@/lib/tap';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { useModalDialog } from '@/components/useModalDialog';

/**
 * First-run product tour - a sequence of modern glass flashcards that walk a new user
 * through what's around (4 short steps). Shows once (localStorage), can be skipped any time,
 * and never blocks the app. A "Take a tour" entry point can re-open it by clearing the
 * flag, but by default it self-dismisses after the first run.
 */

type IconType = typeof Sparkles;

interface TourStep {
  icon: IconType;
  title: string;
  body: string;
  href?: string;
  hrefLabel?: string;
}

const STEPS: TourStep[] = [
  { icon: Sparkles, title: 'Welcome to your console', body: 'This is Home. It shows how your book is doing and the setups turning up, in plain English, and nothing here places a trade.' },
  { icon: BriefcaseBusiness, title: 'Your book', body: 'Add what you own in Portfolio and what you follow in Watchlist, and Home starts to talk about your names.', href: '/portfolio', hrefLabel: 'Open Portfolio' },
  { icon: Radar, title: 'Setups worth a look', body: 'Each US name in the scan, about twice an hour, is scored 0-100 from hard maths - RSI, MACD, trend, volume, price location. Ranked so you always know what deserves attention.' },
  { icon: GraduationCap, title: 'Ask and learn', body: 'Tap Ask Lyra with a question, or open Education to see what each number means. This tour is always under your account menu as Take the tour.', href: '/education', hrefLabel: 'Open Education' },
];

/** Opens the tour again from anywhere: the account menu's "Take the tour". */
export const OPEN_TOUR_EVENT = 'lyra:tour-open';
export const CLOSE_TOUR_EVENT = 'lyra:tour-close';
export const TOUR_REPLAY_KEY = 'lyra.tourReplay';

export function ProductTour() {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const openAgain = () => {
      setIndex(0);
      setOpen(true);
      window.dispatchEvent(new Event(OPEN_TOUR_EVENT + ':shown'));
    };
    try {
      const seen = window.localStorage.getItem(TOUR_SEEN_KEY) === 'true';
      // "Take the tour" from another page leaves a note here, then comes Home.
      const replay = window.localStorage.getItem(TOUR_REPLAY_KEY) === 'true';
      if (replay) window.localStorage.removeItem(TOUR_REPLAY_KEY);
      if (replay || shouldAutoOpenProductTour(seen)) {
        setOpen(true);
        window.dispatchEvent(new Event(OPEN_TOUR_EVENT + ':shown'));
      }
    } catch {
      /* ignore */
    }
    window.addEventListener(OPEN_TOUR_EVENT, openAgain);
    return () => window.removeEventListener(OPEN_TOUR_EVENT, openAgain);
  }, []);

  function close() {
    setOpen(false);
    try {
      window.localStorage.setItem(TOUR_SEEN_KEY, 'true');
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new Event(CLOSE_TOUR_EVENT));
  }

  // Keyboard (audit V4-159): focus starts on the tour's main button and stays inside the card,
  // Escape skips the tour like every other panel, and focus goes back to where it was.
  const cardRef = useRef<HTMLDivElement>(null);
  const forwardRef = useRef<HTMLButtonElement>(null);
  useModalDialog({ open, container: cardRef, initialFocus: forwardRef, onEscape: close });

  if (!open) return null;

  const shown = STEPS[index];
  const step =
    shown.title === 'Setups worth a look' && !isSupabaseConfigured()
      ? { ...shown, body: `Lyra scores ${SOLO_SCORED}. Each score is 0-100 from hard maths - RSI, MACD, trend, volume, price location - and ranked.` }
      : shown;
  const isLast = index === STEPS.length - 1;
  const Icon = step.icon;

  return (
    <div className="fixed inset-0 z-[90] grid place-items-end justify-center bg-ground/70 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:place-items-center sm:pb-0">
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-step-title"
        className="w-full max-w-md overflow-hidden rounded-panel border border-line-strong bg-panel-deep/95 shadow-2xl backdrop-blur"
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-3">
            <Sparkles size={13} className="text-accent" /> Quick tour
          </span>
          <button type="button" onClick={close} aria-label="Skip tour" className={`grid h-11 w-11 place-items-center rounded text-ink-3 transition hover:text-ink sm:h-7 sm:w-7 ${TAP}`}>
            <X size={15} />
          </button>
        </div>

        <div className="px-5 py-6">
          <span className="grid h-11 w-11 place-items-center rounded-cell border border-accent-border/50 bg-accent-tint/80 text-accent">
            <Icon size={20} />
          </span>
          <h2 id="tour-step-title" className="mt-4 text-lg font-semibold text-ink">{step.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">{step.body}</p>

          {step.href && (
            <Link href={step.href} onClick={close} className={`mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline ${TAP}`}>
              {step.hrefLabel} <ArrowRight size={13} />
            </Link>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
          <div className="flex items-center gap-1.5">
            {STEPS.map((_, i) => (
              <span
                key={i}
                className={`h-1.5 rounded-full transition-all ${i === index ? 'w-5 bg-accent' : 'w-1.5 bg-line-strong'}`}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            {index > 0 && (
              <button type="button" onClick={() => setIndex((i) => i - 1)} className={`rounded-cell border border-line-strong bg-panel px-3 py-1.5 text-xs text-ink-2 transition hover:text-ink ${TAP}`}>
                Back
              </button>
            )}
            {isLast ? (
              <button ref={forwardRef} type="button" onClick={close} className={`rounded-cell border border-accent bg-accent-tint/80 px-4 py-1.5 text-xs font-semibold text-accent transition hover:bg-accent-tint ${TAP}`}>
                Finish
              </button>
            ) : (
              <button ref={forwardRef} type="button" onClick={() => setIndex((i) => i + 1)} className={`inline-flex items-center gap-1 rounded-cell border border-accent bg-accent-tint/80 px-4 py-1.5 text-xs font-semibold text-accent transition hover:bg-accent-tint ${TAP}`}>
                Next <ArrowRight size={13} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

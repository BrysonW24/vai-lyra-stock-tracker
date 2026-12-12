'use client';

import { ReactNode, useEffect } from 'react';
import { ChevronLeft } from 'lucide-react';
import { ONBOARDING_STEPS } from '@/lib/onboarding';
import { BrandLogo } from '@/components/BrandLogo';

interface OnboardingShellProps {
  currentStep: number; // step ID (for title lookup)
  stepNumber: number; // 1-based position within the chosen path (for progress/labels)
  totalSteps: number;
  /** The first answer chooses which later steps apply. Hide the total until that answer is complete. */
  totalKnown?: boolean;
  canGoBack: boolean;
  onBack: () => void;
  children: ReactNode;
  visual?: ReactNode;
  /** When true, the visual also renders as a compact strip above the content on
   *  mobile (desktop always shows it in the side column). Use on steps with the
   *  vertical headroom for it - e.g. the dense market-universe step. */
  mobileVisual?: boolean;
  /**
   * One question opened on its own (from the setup checklist or "Change my setup"). There is no
   * journey to show progress through, so the bar, the dots and "Setup n/N" are left out, and the
   * arrow at the top says where it goes (audit V4-018).
   */
  single?: boolean;
  /** A line shown under the title, above the step. */
  notice?: ReactNode;
}

export function OnboardingShell({
  currentStep,
  stepNumber,
  totalSteps,
  totalKnown = true,
  canGoBack,
  onBack,
  children,
  visual,
  mobileVisual = false,
  single = false,
  notice,
}: OnboardingShellProps) {
  const stepInfo = ONBOARDING_STEPS.find((s) => s.id === currentStep);

  // Each setup question is the page heading; keep the browser tab in step with it.
  useEffect(() => {
    if (stepInfo?.title) document.title = `${stepInfo.title} · Lyra`;
  }, [stepInfo?.title]);
  const safeNumber = Math.min(Math.max(stepNumber, 1), totalSteps);
  const progressPercent = Math.round((safeNumber / totalSteps) * 100);

  // Every step change starts at the top - a new step must never inherit the
  // previous step's scroll position. A focused field keeps iOS scrolled to it
  // (keyboard up), so blur first, then jump to the top instantly - now and again
  // after layout settles (rAF) - bypassing the page's smooth-scroll.
  useEffect(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    const toTop = () => {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    toTop();
    // Re-assert the top across the next paints and a couple of short delays so a late
    // autoFocus / layout shift (which scrolls a field into view a frame or two later)
    // can't leave the step nudged down.
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      toTop();
      raf2 = requestAnimationFrame(toTop);
    });
    const t1 = window.setTimeout(toTop, 60);
    const t2 = window.setTimeout(toTop, 180);
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [currentStep]);

  // Lock page scroll while the step fits the viewport (no scroll, no rubber-band),
  // and release it the instant content overflows - so dynamic steps (adding
  // holdings, expanding the advanced strategy panel) and smaller screens are never
  // trapped. A ResizeObserver re-measures whenever the content height changes.
  useEffect(() => {
    const update = () => {
      const fits = document.documentElement.scrollHeight <= window.innerHeight + 1;
      document.body.style.overflowY = fits ? 'hidden' : '';
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(document.body);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
      document.body.style.overflowY = '';
    };
  }, [currentStep]);

  return (
    <div className="min-h-screen text-ink">
      {/* Header */}
      <header
        className="glass-chrome sticky top-0 z-20 border-b border-line"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="flex h-14 items-center justify-between px-3 md:px-5">
          <div className="flex items-center gap-2">
            {canGoBack && (
              <button
                onClick={onBack}
                className="grid h-11 w-11 place-items-center rounded-cell text-ink-3 transition hover:bg-panel hover:text-ink"
                title={single ? 'Back to Lyra' : 'Go back'}
                aria-label={single ? 'Back to Lyra' : 'Go back'}
                type="button"
              >
                <ChevronLeft size={18} />
              </button>
            )}
            <BrandLogo size={24} showWordmark />
            {!single && (
              <span className="ml-1 font-mono text-[11px] uppercase tracking-[0.16em] text-ink-3">
                Setup · {safeNumber}{totalKnown ? `/${totalSteps}` : ''}
              </span>
            )}
          </div>
          {/* No exit/close: onboarding is mandatory and must be completed. */}
        </div>

        {/* Progress bar */}
        {!single && totalKnown && (
          <div className="h-0.5 bg-panel" data-testid="setup-progress">
            <div
              className="h-full bg-gradient-to-r from-blue-deep via-positive to-accent transition-all duration-500"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        )}
      </header>

      {/* Main content - auto-adapts: two columns when a side visual exists,
          otherwise one comfortably wide centred column (no wasted half on desktop). */}
      <main className="px-3 py-3 md:px-6 md:py-10">
        <div
          className={
            visual
              ? 'mx-auto grid max-w-6xl items-start gap-8 lg:grid-cols-[1.05fr_0.95fr]'
              : 'mx-auto w-full max-w-4xl'
          }
        >
          {/* Left column: form / content */}
          <div className="min-w-0 space-y-2.5 md:space-y-4">
            {/* Step dots */}
            {!single && totalKnown && (
            <div className="flex items-center gap-1.5" data-testid="setup-dots">
              {Array.from({ length: totalSteps }).map((_, i) => (
                <span
                  key={i}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    i < safeNumber ? 'w-6 bg-accent' : 'w-1.5 bg-line-strong'
                  }`}
                />
              ))}
            </div>
            )}

            <h1 className="text-lg font-semibold tracking-tight md:text-2xl">{stepInfo?.title}</h1>
            {notice}

            <div className="space-y-3 md:space-y-4">{children}</div>

            {/* Footer: Back only - onboarding is mandatory, there is no skip. */}
            <div className="flex items-center justify-between gap-3 border-t border-line pt-3 md:pt-4">
              {/* On the first step Back has nowhere to go: it says so in words, tied to it, and stays
                  reachable by keyboard (row 583). */}
              <button
                onClick={() => {
                  if (canGoBack) onBack();
                }}
                aria-disabled={!canGoBack}
                aria-describedby={canGoBack ? undefined : 'onboarding-back-why'}
                type="button"
                className={`inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold uppercase tracking-[0.12em] transition ${
                  canGoBack ? 'text-ink-2 hover:text-ink' : 'cursor-not-allowed text-ink-dim'
                }`}
              >
                <ChevronLeft size={14} /> Back
              </button>
              {canGoBack ? (
                <span />
              ) : (
                <p id="onboarding-back-why" className="text-right text-xs text-ink-3">
                  This is the first step - answer it to go on.
                </p>
              )}
            </div>
          </div>

          {/* Right column: visual */}
          {visual && (
            <div
              className={`terminal-panel items-center justify-center overflow-hidden lg:order-none lg:flex lg:h-auto lg:min-h-[420px] lg:rounded-panel lg:p-6 ${
                mobileVisual ? 'order-first flex h-[120px] rounded-panel p-2' : 'hidden'
              }`}
            >
              {visual}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

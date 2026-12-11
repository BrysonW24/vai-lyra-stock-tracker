/**
 * Animation timing constants for the Signal Calibration activation sequence.
 * All durations in milliseconds.
 */

export const ANIMATION_TIMING = {
  // Scene 1: Choose your market
  scene1: {
    // Row 480: step 1 is solid by 1s on any phone. These run as CSS from first paint, not as JS
    // timers after hydration, so a slow phone cannot stretch them (it was 3 to 7s).
    entrance: { searchDelay: 0, cardsDelay: 100, chipDelay: 150, chipStagger: 40, chipMaxDelay: 400, duration: 350 },
    searchFadeIn: 300,
    chipGlideDelay: 200,
    chipGlideDuration: 600,
    cardSlideDelay: 800,
    cardSlideDuration: 600,
    radarPulseDuration: 2000,
    totalDuration: 2800,
  },

  // Scene 2: Read the momentum
  scene2: {
    priceLine: {
      drawDelay: 200,
      drawDuration: 1200,
    },
    rsiPanel: {
      fadeInDelay: 400,
      fadeInDuration: 400,
      lineDrawDelay: 600,
      lineDrawDuration: 1000,
    },
    macdPanel: {
      fadeInDelay: 600,
      fadeInDuration: 400,
      barsDelay: 800,
      barsDuration: 1200,
    },
    badgeDelay: 1800,
    badgeDuration: 400,
    totalDuration: 3800,
  },

  // Scene 3: Act from the console
  scene3: {
    panelsGlideDelay: 200,
    panelsGlideDuration: 600,
    tableSlideDelay: 400,
    tableSlideDuration: 800,
    alertSlideDelay: 600,
    alertSlideDuration: 700,
    totalDuration: 3200,
  },

  // Scene transitions
  sceneWipe: {
    duration: 700,
  },

  // Final scene timing
  final: {
    fadeIn: 400,
    ctas: 0,
  },

  // Auto-advance
  sceneAutoAdvanceDelay: (totalDuration: number): number => totalDuration + 500,
} as const;

/**
 * Get prefers-reduced-motion status.
 * When true, skip all timers and render static explanation cards.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Row 480: when the last element of step 1 is solid, in ms. The test holds this under 1000. */
export function sceneOneSolidBy(chipCount: number): number {
  const e = ANIMATION_TIMING.scene1.entrance;
  const lastChip = Math.min(e.chipDelay + Math.max(chipCount - 1, 0) * e.chipStagger, e.chipMaxDelay);
  return Math.max(e.searchDelay, e.cardsDelay, lastChip) + e.duration;
}

/** Row 480: a step-1 entrance delay for chip `i`, capped so a long list cannot run past 1s. */
export function sceneOneChipDelay(i: number): number {
  const e = ANIMATION_TIMING.scene1.entrance;
  return Math.min(e.chipDelay + i * e.chipStagger, e.chipMaxDelay);
}

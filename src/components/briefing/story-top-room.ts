/**
 * The room left above a story the page goes to: more than the top bar, which stays over the page and grows
 * by the phone's safe area. In a file of its own so tests/e2e/briefing-story-top.e2e.ts can hold the bar to it.
 */
export const STORY_TOP_ROOM = 'scroll-mt-[calc(80px+env(safe-area-inset-top))]';

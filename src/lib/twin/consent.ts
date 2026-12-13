/**
 * "Keep what you open and ask": the one place its default lives.
 *
 * user_settings.twin_capture_enabled is true or false once a reader has chosen, and null until then
 * (migration 111). On for everyone who has not chosen (founder, 13 Dec 2026: "on for everyone"); a
 * reader who chose off stays off. A settings read that FAILED is not "not chosen": callers keep nothing.
 */
export const CAPTURE_WHEN_UNCHOSEN = true;

export function captureOn(settings: { twin_capture_enabled?: unknown } | null | undefined): boolean {
  const chosen = settings?.twin_capture_enabled;
  return typeof chosen === 'boolean' ? chosen : CAPTURE_WHEN_UNCHOSEN;
}

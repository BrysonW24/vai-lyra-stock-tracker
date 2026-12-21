'use client';

import { useEffect, useState } from 'react';
import { ctaGradientClass } from '@/lib/ui';

/**
 * Two-week rating prompt - "Has Lyra helped you trade?" -> 5 stars + an optional line.
 *
 * Shows once a user has had the app for ~2 weeks (the window where there is enough lived experience
 * to answer honestly), never on day one. State lives in localStorage so it is per-device and needs no
 * table: first_seen is stamped on first mount, "Maybe later" snoozes a week, a submitted rating (or
 * dismiss) retires it for good. The rating is sent through the existing /api/feedback intake, so there
 * is no new backend. This card never says "public", so it never asks for a GitHub issue: a rating goes
 * to the private channel or the log. Preview any time with ?rate=now in the URL.
 */

const KEY_FIRST_SEEN = 'lyra_first_seen';
const KEY_STATE = 'lyra_rating_state'; // 'done' once rated/dismissed
const KEY_SNOOZE = 'lyra_rating_snooze'; // ISO date to wait until
const RATING_AFTER_DAYS = 14;
const SNOOZE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

function shouldShow(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.search.includes('rate=now')) return true; // preview hook
  try {
    if (localStorage.getItem(KEY_STATE) === 'done') return false;
    const snooze = localStorage.getItem(KEY_SNOOZE);
    if (snooze && Date.now() < new Date(snooze).getTime()) return false;
    let firstSeen = localStorage.getItem(KEY_FIRST_SEEN);
    if (!firstSeen) {
      firstSeen = new Date().toISOString();
      localStorage.setItem(KEY_FIRST_SEEN, firstSeen);
    }
    return Date.now() - new Date(firstSeen).getTime() >= RATING_AFTER_DAYS * DAY_MS;
  } catch {
    return false;
  }
}

export function RatingPrompt() {
  const [open, setOpen] = useState(false);
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(() => {
    setOpen(shouldShow());
  }, []);

  if (!open) return null;

  const retire = () => {
    try {
      localStorage.setItem(KEY_STATE, 'done');
    } catch {
      /* ignore */
    }
    setOpen(false);
  };

  const snooze = () => {
    try {
      localStorage.setItem(KEY_SNOOZE, new Date(Date.now() + SNOOZE_DAYS * DAY_MS).toISOString());
    } catch {
      /* ignore */
    }
    setOpen(false);
  };

  const submit = async () => {
    if (stars === 0) return;
    setSent(true);
    try {
      await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'other',
          message: `2-week rating: ${stars}/5 stars.${comment.trim() ? ` ${comment.trim()}` : ''}`,
        }),
      });
    } catch {
      /* best-effort - retire either way so we never nag a user who tried to rate */
    }
    setTimeout(retire, 1100);
  };

  const active = hover || stars;

  return (
    // Below xl the phone bar owns the bottom of the screen, so the card sits above it.
    <div
      data-testid="rating-prompt"
      className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+80px)] z-40 mx-auto max-w-sm rounded-panel border border-line-strong bg-panel-deep p-3 shadow-2xl xl:bottom-3 xl:left-auto xl:right-4 xl:mx-0"
    >
      {sent ? (
        <p className="py-2 text-center text-[12px] text-positive">Thank you - that helps shape what we build next.</p>
      ) : (
        <>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[12px] font-semibold text-ink">Has Lyra helped you trade?</p>
              <p className="mt-0.5 text-[11px] leading-snug text-ink-3">You have used it for a couple of weeks - how is it going?</p>
            </div>
            <button type="button" onClick={snooze} aria-label="Dismiss" className="grid min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded px-1.5 text-[14px] leading-none sm:min-h-0 sm:min-w-0 sm:px-1.5 text-ink-dim hover:text-ink-2">
              x
            </button>
          </div>

          <div className="mt-2 flex items-center gap-1" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setStars(n)}
                onMouseEnter={() => setHover(n)}
                aria-label={`${n} star${n > 1 ? 's' : ''}`}
                className={`text-[22px] leading-none transition ${n <= active ? 'text-accent' : 'text-line-hair hover:text-ink-dim'}`}
              >
                {n <= active ? '★' : '☆'}
              </button>
            ))}
          </div>

          {stars > 0 && (
            <input
              type="text"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={200}
              placeholder={stars >= 4 ? 'What is working? (optional)' : 'What would make it better? (optional)'}
              className="mt-2 h-8 w-full rounded-cell border border-line-strong bg-panel px-2.5 text-[12px] text-ink-title placeholder:text-ink-dim outline-none focus:border-blue-focus/50"
            />
          )}

          <div className="mt-2 flex items-center justify-end gap-2">
            {/* Why Send does nothing yet, in words: a reader on a keyboard or a screen reader reaches it. */}
            {stars === 0 && (
              <p id="rating-send-why" className="mr-auto text-xs text-ink-3">
                Pick a star to send.
              </p>
            )}
            <button type="button" onClick={snooze} className="rounded-cell px-2.5 py-1 text-[11px] text-ink-3 hover:text-ink-2">
              Maybe later
            </button>
            {/* The one gradient CTA on this card (--lyra-cta-gradient). */}
            <button
              type="button"
              onClick={submit}
              // aria-disabled, not disabled: a natively disabled button leaves the tab order, so a
              // keyboard reader never reaches it and a screen reader hears "dimmed" with no reason.
              // submit() refuses the click until a star is picked; the line above says why.
              aria-disabled={stars === 0}
              aria-describedby={stars === 0 ? 'rating-send-why' : undefined}
              // Before a star is picked: a flat grey button with readable grey words. Fading the
              // gradient left white on pale teal, about 2 to 1, which read as a broken button.
              className={`${ctaGradientClass} aria-disabled:cursor-not-allowed aria-disabled:border aria-disabled:border-line aria-disabled:bg-panel-deep aria-disabled:bg-none aria-disabled:text-ink-dim aria-disabled:hover:brightness-100`}
            >
              Send
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Whether the free evening briefing is being sent, and when: the one place a reader-facing promise
 * about it is read from. Off unless FREE_BRIEFING_ENABLED is '1' - the same name as the repository
 * variable that switches the sending job on, set here for the app too.
 */
export const BRIEFING_WHEN = 'around 8pm Sydney, Tuesday to Saturday';

export const BRIEFING_NOT_YET = 'The free evening briefing is not being sent yet. Subscribing means you will get it when it starts.';

export function briefingIsOn(): boolean {
  return process.env.FREE_BRIEFING_ENABLED?.trim() === '1';
}

/**
 * Whether a subscriber is actually sent the briefing on Telegram or by email. Publishing it to
 * /updates (above) sends nobody anything, so no send time is promised until this is on too.
 */
export function subscriberBriefingIsOn(): boolean {
  return briefingIsOn() && process.env.SUBSCRIBER_BRIEFING_ENABLED?.trim() === '1';
}

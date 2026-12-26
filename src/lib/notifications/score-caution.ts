import { STRONG_LIST_UNTESTED } from '@/lib/score-words';
import type { NotificationEvent, NotificationType } from './types';

/** The scanner's own messages: the only ones whose figures are Lyra's score. A practice order's are the app's. */
export const SCANNED_TYPES: ReadonlySet<NotificationType> = new Set<NotificationType>(['signal_alert', 'signal_followup', 'daily_digest', 'weekly_report']);

/** "78/100", "score 78" or "2 strong setups". "0 strong setups" names none. */
const SAYS_ONE = /\b\d{1,3}\/100\b|\bscore:? \d|\bstrong setup\b|\b[1-9]\d* strong setups\b/i;

/**
 * What a message says of the score while it has not passed its market test, and the body without its own copy.
 * A worker's body can already carry the line, last of all, where a short channel cuts it off. So it is taken out of
 * the body and handed back, for the renderer to keep with the lines it never cuts.
 */
export function scoreCaution(event: Pick<NotificationEvent, 'type' | 'title' | 'body' | 'triggerReason'>): { body: string; caution: string } {
  if (!SCANNED_TYPES.has(event.type)) return { body: event.body, caution: '' };
  const pieces = event.body.split(STRONG_LIST_UNTESTED);
  const said = pieces.length > 1;
  const body = said ? pieces.map((piece) => piece.trimEnd()).join('') : event.body;
  // An alert is sent because of its score, whether or not its words give it.
  const scored = said || event.type === 'signal_alert' || SAYS_ONE.test(`${event.title}\n${event.body}\n${event.triggerReason}`);
  return { body, caution: scored ? STRONG_LIST_UNTESTED : '' };
}

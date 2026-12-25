/**
 * A forgotten account PIN (auth-forgot-pin-b-v3.html): the reader asks for a link by email, opens it in the same
 * browser, and chooses a new PIN. Two short-lived cookies carry that between the three steps, both under /auth
 * only, and the email typed on sign in is handed on in this tab's own storage, never in a web address.
 */

/** Set in the browser when a link is asked for, so the page the link opens knows what it was for. */
export const PIN_LINK_ASKED = 'lyra_pin_link';
/** Set when that link is opened and has signed the reader in: the new PIN page is open while it lasts. */
export const NEW_PIN_OPEN = 'lyra_new_pin';
/** How long an asked-for link is waited on, and how long the new PIN page stays open, in seconds. */
export const PIN_LINK_ASKED_SECONDS = 60 * 60;
export const NEW_PIN_OPEN_SECONDS = 15 * 60;
const AUTH_PATH = '/auth';
const EMAIL_KEY = 'lyra_forgot_email';

const cookie = (name: string, value: string, maxAge: number) =>
  `${name}=${value}; path=${AUTH_PATH}; max-age=${maxAge}; samesite=lax${typeof location !== 'undefined' && location.protocol === 'https:' ? '; secure' : ''}`;

/** The reader asked for a link in this browser. */
export function notePinLinkAsked(): void {
  if (typeof document !== 'undefined') document.cookie = cookie(PIN_LINK_ASKED, '1', PIN_LINK_ASKED_SECONDS);
}

/** The new PIN is saved, or the reader left: the page closes. */
export function closeNewPin(): void {
  if (typeof document === 'undefined') return;
  document.cookie = cookie(NEW_PIN_OPEN, '', 0);
  document.cookie = cookie(PIN_LINK_ASKED, '', 0);
}

/** Whether a cookie header carries `name=1`. */
export function hasMark(cookieHeader: string | null | undefined, name: string): boolean {
  return (cookieHeader ?? '').split(';').some((part) => part.trim() === `${name}=1`);
}

/** The cookie the link's page sets on its answer, and the one it clears. */
export const newPinOpenCookie = { name: NEW_PIN_OPEN, value: '1', path: AUTH_PATH, maxAge: NEW_PIN_OPEN_SECONDS, sameSite: 'lax' as const };
export const pinLinkAskedCleared = { name: PIN_LINK_ASKED, value: '', path: AUTH_PATH, maxAge: 0, sameSite: 'lax' as const };

/** The email typed on sign in, for the next page's box. */
export function keepForgotEmail(email: string): void {
  try {
    if (email.trim()) sessionStorage.setItem(EMAIL_KEY, email.trim());
    else sessionStorage.removeItem(EMAIL_KEY);
  } catch {
    // A browser that keeps nothing: the box starts empty.
  }
}

/** Read once, then forgotten. */
export function takeForgotEmail(): string {
  try {
    const kept = sessionStorage.getItem(EMAIL_KEY) ?? '';
    sessionStorage.removeItem(EMAIL_KEY);
    return kept;
  } catch {
    return '';
  }
}

/** After a link is asked for, the next ask waits this long, whatever the email and whatever the answer was. */
export const SEND_GAP_MS = 60_000;
const SENT_KEY = 'lyra_pin_link_sent';

/** A link was asked for at `now`. Kept in this browser, so a reload or a different email waits the same. It holds a time and nothing else. */
export function noteLinkAsked(now: number): void {
  try {
    window.localStorage.setItem(SENT_KEY, String(now));
  } catch {
    // A browser that keeps nothing: there is no wait to keep.
  }
}

/** How long until the next ask may go, in ms. 0 when it may go now. */
export function sendWaitMs(now: number): number {
  try {
    const at = Number(window.localStorage.getItem(SENT_KEY));
    if (!Number.isFinite(at) || at <= 0 || at > now) return 0;
    return Math.max(0, at + SEND_GAP_MS - now);
  } catch {
    return 0;
  }
}

/**
 * The account service's own short wait between two asks for one email. The page answers such an ask as it answered
 * the first, with "Check your email", so Forgot your PIN reads the same every time.
 */
export function askedAgainTooSoon(message: string): boolean {
  return message.toLowerCase().includes('security purposes');
}

/** What the account service said when a link could not be sent or a PIN could not be saved, in Lyra's words. */
export function plainPinError(message: string, doing: 'send' | 'save'): string {
  const text = message.toLowerCase();
  if (text.includes('rate limit') || text.includes('too many') || text.includes('security purposes')) return 'Too many tries, so wait a minute and try again.';
  if (doing === 'save' && text.includes('different from the old')) return 'Choose a PIN other than the one you have now.';
  if (doing === 'save' && text.includes('password should be')) return 'Your PIN must be 6 digits.';
  return doing === 'send' ? 'The email was not sent, and nothing has changed.' : 'The PIN was not saved, and nothing has changed.';
}

/** The account service saying the reader is no longer signed in, so the link has to be asked for again. */
export function linkIsSpent(message: string): boolean {
  const text = message.toLowerCase();
  return text.includes('session') || text.includes('not authenticated') || text.includes('jwt') || text.includes('missing sub');
}

// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { closeNewPin, hasMark, keepForgotEmail, linkIsSpent, NEW_PIN_OPEN, newPinOpenCookie, notePinLinkAsked, PIN_LINK_ASKED, pinLinkAskedCleared, plainPinError, takeForgotEmail } from '@/lib/auth/pin-link';

afterEach(() => sessionStorage.clear());

describe('the marks that carry a forgotten PIN between its steps', () => {
  it('reads a mark only when it is exactly on', () => {
    expect(hasMark(`a=b; ${PIN_LINK_ASKED}=1; c=d`, PIN_LINK_ASKED)).toBe(true);
    expect(hasMark(`${PIN_LINK_ASKED}=1`, PIN_LINK_ASKED)).toBe(true);
    for (const header of [null, undefined, '', `${PIN_LINK_ASKED}=`, `${PIN_LINK_ASKED}=10`, `x${PIN_LINK_ASKED}=1`, `${NEW_PIN_OPEN}=1`]) expect(hasMark(header, PIN_LINK_ASKED)).toBe(false);
  });

  it('keeps both marks under /auth only, for a short time', () => {
    expect(newPinOpenCookie).toMatchObject({ name: NEW_PIN_OPEN, value: '1', path: '/auth', maxAge: 15 * 60, sameSite: 'lax' });
    expect(pinLinkAskedCleared).toMatchObject({ name: PIN_LINK_ASKED, value: '', path: '/auth', maxAge: 0 });
  });

  it('does not throw where there is a page to write to', () => {
    expect(() => { notePinLinkAsked(); closeNewPin(); }).not.toThrow();
  });
});

describe('the email typed on sign in', () => {
  it('is handed on once, trimmed, then forgotten', () => {
    keepForgotEmail('  ana@example.com ');
    expect(takeForgotEmail()).toBe('ana@example.com');
    expect(takeForgotEmail()).toBe('');
  });

  it('is not kept when the box was empty, and clears what was kept before', () => {
    keepForgotEmail('ana@example.com');
    keepForgotEmail('   ');
    expect(takeForgotEmail()).toBe('');
  });
});

describe("the account service's words, in Lyra's", () => {
  it('says to wait when asked too often', () => {
    for (const said of ['email rate limit exceeded', 'Too many requests', 'For security purposes, you can only request this after 30 seconds.']) {
      expect(plainPinError(said, 'send')).toBe('Too many tries. Wait a minute and try again.');
    }
  });

  it('never repeats words it does not know', () => {
    expect(plainPinError('some internal failure 0x1', 'send')).toBe('The email was not sent. Nothing has changed.');
    expect(plainPinError('some internal failure 0x1', 'save')).toBe('The PIN was not saved. Nothing has changed.');
    expect(plainPinError('', 'send')).toBe('The email was not sent. Nothing has changed.');
  });

  it('names a PIN that is the same as before, and one that is too short', () => {
    expect(plainPinError('New password should be different from the old password.', 'save')).toBe('That is the PIN you have now. Choose another.');
    expect(plainPinError('Password should be at least 6 characters.', 'save')).toBe('Your PIN must be 6 digits.');
  });

  it('knows when the reader is no longer signed in', () => {
    expect(linkIsSpent('Auth session missing!')).toBe(true);
    expect(linkIsSpent('email rate limit exceeded')).toBe(false);
  });
});

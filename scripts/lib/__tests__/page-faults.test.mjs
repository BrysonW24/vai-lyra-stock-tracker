import { describe, expect, it } from 'vitest';
import { BOUNDARY_LOG, ERROR_SCREENS, landingFault, pageFault } from '../page-faults.mjs';

const HOME = 'Home. Ones to watch today, your watchlist and what is coming up this week.';

describe('a page opened after a deploy', () => {
  it('is fine when it answered and drew something to read', () => {
    expect(pageFault({ status: 200, text: HOME })).toBeNull();
    expect(pageFault({ status: 200, text: HOME, logged: ['a slow picture'] })).toBeNull();
  });

  it('fails when the server said no, or gave no answer', () => {
    expect(pageFault({ status: 500, text: HOME })).toBe('the page answered 500');
    expect(pageFault({ status: 404, text: HOME })).toBe('the page answered 404');
    expect(pageFault({ status: undefined, text: HOME })).toBe('the page gave no answer');
  });

  it("fails on each error screen, in a fixed word and never in the page's own", () => {
    for (const screen of ERROR_SCREENS) {
      expect(pageFault({ status: 200, text: `Lyra ${screen.words} Reference abc123 ${HOME}` })).toBe(screen.reason);
    }
  });

  it('fails when the error boundary was drawn and the page then went on', () => {
    expect(pageFault({ status: 200, text: HOME, logged: [`${BOUNDARY_LOG}: 4242`] })).toBe('the page drew its error boundary, then went on');
  });

  it('fails on a page with nothing to read', () => {
    expect(pageFault({ status: 200, text: '  \n ' })).toBe('the page drew nothing to read');
  });

  it('goes by the main part where there is one, so a menu around a page stuck on loading is not a page', () => {
    expect(pageFault({ status: 200, text: HOME, main: 'Loading' })).toBe('the page drew nothing to read');
    expect(pageFault({ status: 200, text: HOME, main: HOME })).toBeNull();
    expect(pageFault({ status: 200, text: HOME, main: null })).toBeNull();
  });
});

describe('where a page lands', () => {
  it('is fine on the page that was asked for, for either reader', () => {
    for (const reader of ['signed out', 'Look around']) expect(landingFault({ reader, asked: '/portfolio', landed: '/portfolio' })).toBeNull();
  });

  it('fails Look around anywhere else, so a tour that stopped working is not eight welcome pages called fine', () => {
    for (const landed of ['/welcome', '/auth/login', '/']) {
      expect(landingFault({ reader: 'Look around', asked: '/portfolio', landed })).toBe('Look around was sent on to another page');
    }
  });

  it('lets a visitor with no account be sent to the welcome page, and nowhere else', () => {
    expect(landingFault({ reader: 'signed out', asked: '/portfolio', landed: '/welcome' })).toBeNull();
    expect(landingFault({ reader: 'signed out', asked: '/portfolio', landed: '/onboarding' })).toBe('a visitor was sent on to a page that is not the welcome page');
  });
});

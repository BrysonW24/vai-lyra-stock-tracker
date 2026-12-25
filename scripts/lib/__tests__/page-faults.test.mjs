import { describe, expect, it } from 'vitest';
import { BOUNDARY_LOG, ERROR_SCREENS, pageFault } from '../page-faults.mjs';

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
});

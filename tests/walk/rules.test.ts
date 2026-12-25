import { describe, expect, it } from 'vitest';
import { isSampleButton, isSamplePage, kindOfLink, maySendOn, valueWasUsed, whyNotPressed } from './rules';

const ORIGIN = 'http://localhost:3044';
const why = (name: string, role = 'button', page = '/portfolio') => whyNotPressed({ name, role }, page, ORIGIN);

describe('what the walk does not press', () => {
  it.each([
    ['Sign out', 'signs out'], ['Delete account', 'deletes or removes'], ['Remove NVDA from watchlist', 'deletes or removes'],
    ['Stop watching NVDA', 'deletes or removes'], ['Reset setup', 'resets or clears'], ['Send', 'sends, posts or invites'], ['Post idea', 'sends, posts or invites'],
    ['Invite a friend', 'sends, posts or invites'], ['Confirm', 'places or confirms'], ['Place paper order', 'places or confirms'],
    ['Buy NVDA', 'places or confirms'], ['Log trade', 'saves something'], ['Connect Telegram', 'connects or disconnects an account'], ['Save changes', 'saves something'],
    ['Turn off alerts', 'changes a setting'],
  ])('%s', (name, reason) => expect(why(name)).toBe(reason));

  it.each(['Clear search', 'Clear filters', 'Saved', 'More', 'Filters', 'What to buy first', 'Details', 'Import from a broker', 'Log a trade', 'Pause the News tape'])('presses "%s"', (name) => {
    expect(why(name)).toBeNull();
  });

  it('never creates an account', () => {
    expect(why('Create account', 'button', '/auth/signup')).toBe('creates an account');
    expect(why('Create an account', 'button', '/visual-library')).toBeNull();
  });

  it('opens any summary, whatever its text says', () => expect(why('A failed circle delete now says so', 'summary', '/whats-new')).toBeNull());

  it('leaves a switch alone on a settings page, and presses it elsewhere', () => {
    expect(why('Voice', 'switch', '/account/notifications')).toBe('changes a setting');
    expect(why('Show averages', 'switch', '/charts')).toBeNull();
  });

  it('follows links inside Lyra whatever they are called, except to sign out', () => {
    const link = (name: string, href: string) => whyNotPressed({ name, role: 'link', href }, '/', ORIGIN);
    expect(link('Add to your holdings', '/portfolio#add-holding')).toBeNull();
    expect(link('Look around', '/api/demo')).toBeNull();
    expect(link('Sign out', '/auth/out')).toBe('signs out');
    expect(link('Download', '/api/portfolio/export')).toBe('an address that acts or downloads');
    expect(link('SEC', 'https://www.sec.gov/')).toBe('leaves Lyra');
    expect(link('Email', 'mailto:help@example.test')).toBe('opens another app (mailto)');
  });
});

describe('a page that sends the reader somewhere else', () => {
  it('is a fault unless it is named, for that reader and that place', () => {
    expect(maySendOn('signed in', '/today', '/')).toBe(true);
    expect(maySendOn('signed in', '/onboarding', '/')).toBe(true);
    expect(maySendOn('look around', '/onboarding', '/')).toBe(false);
    expect(maySendOn('signed in', '/today', '/welcome')).toBe(false);
    expect(maySendOn('signed in', '/portfolio', '/welcome')).toBe(false);
  });
});

describe('the exception for sample parts', () => {
  const button = (name: string, role = 'button') => ({ name, role });
  it('covers a named button on its own page only', () => {
    expect(isSampleButton('/visual-library', button('Undo'))).toBe(true);
    expect(isSampleButton('/visual-library', button('A new one'))).toBe(false);
    expect(isSampleButton('/visual-library/calendar', button('Undo'))).toBe(false);
    expect(isSampleButton('/portfolio', button('Undo'))).toBe(false);
    expect(isSampleButton('/visual-library', button('Undo', 'link'))).toBe(false);
  });
  it('knows its pages by address, not by a likeness', () => {
    expect(['/visual-library', '/visual-library/calendar'].every(isSamplePage)).toBe(true);
    expect(['/', '/visual-library-2', '/tickers/visual-library'].some(isSamplePage)).toBe(false);
  });
});

describe('kinds of link', () => {
  const routes = ['/', '/radar', '/tickers/[symbol]', '/tickers/[symbol]/more', '/education/lesson/[track]/[n]'];
  it.each([
    ['/tickers/NVDA', '/tickers/[symbol]'], ['/tickers/NVDA/more?open=chart', '/tickers/[symbol]/more?open'], ['/radar?band=strong', '/radar?band'],
    ['/education/lesson/rsi/2', '/education/lesson/[track]/[n]'], ['/portfolio#add-holding', '/portfolio#'], ['/nowhere', '/nowhere'],
  ])('%s is %s', (href, kind) => expect(kindOfLink(href, ORIGIN, routes)).toBe(kind));
});

describe('whether a page used the value in its address', () => {
  const plain = ['Radar', '12 names', 'Read 3 min ago'];
  it('is used when something else is shown', () => expect(valueWasUsed(['Radar', '4 names above 70', 'Read 3 min ago'], plain, plain)).toBe(true));
  it('is ignored when the page is the same', () => expect(valueWasUsed(plain, plain, plain)).toBe(false));
  it('does not take a moving clock for a use', () => {
    expect(valueWasUsed(['Radar', '12 names', 'Read 5 min ago'], plain, ['Radar', '12 names', 'Read 4 min ago'])).toBe(false);
  });
  it('is used when the value takes something away', () => expect(valueWasUsed(['Radar', 'Read 3 min ago'], plain, plain)).toBe(true));
});

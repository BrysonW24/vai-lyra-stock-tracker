// @vitest-environment jsdom
/**
 * Home's setup row is in the page the server sends (lib/setup-first-draw). What shows before the app starts has to be
 * what the app then draws, or Home moves under a finger. Every kind of reader is drawn both ways here and compared.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RootLayout from '@/app/layout';
import { GettingStartedBanner } from '@/components/GettingStartedBanner';
import { SimpleBook } from '@/components/simple/SimpleBook';
import { demoDashboardData } from '@/lib/demo-data';
import { TELEGRAM_OFFER_KEY, TelegramOffer } from '@/components/simple/TelegramOffer';
import { forgetOwner } from '@/lib/device-owner';
import { SETUP_FIRST_DRAW_SCRIPT } from '@/lib/setup-first-draw';
import type { SetupStatus } from '@/lib/setup-status';

let configured = true;
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => configured, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/app/globals.css', () => ({}));
vi.mock('@/components/PinGate', () => ({ PinGate: () => null }));
vi.mock('@/components/NotificationEngagementBeacon', () => ({ NotificationEngagementBeacon: () => null }));
vi.mock('@/components/UsageTracker', () => ({ UsageTracker: () => null }));

const NOBODY: SetupStatus = { signedIn: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false, profileComplete: false };
const css = readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** The rules of the real stylesheet that read the early script's words. */
const rules = (css.match(/[^{}]+\{[^{}]*\}/g) ?? []).filter((rule) => rule.includes('data-setup')).join('\n');

const store = new Map<string, string>();
let blocked = false;
const storage = {
  get length() { return store.size; },
  key: (i: number) => [...store.keys()][i] ?? null,
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
};
const storageOrThrow = () => {
  if (blocked) throw new DOMException('The operation is insecure.', 'SecurityError');
  return storage;
};
Object.defineProperty(window, 'localStorage', { configurable: true, get: storageOrThrow });
Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: storageOrThrow });

const signIn = (id: string | null) => {
  document.cookie = id
    ? `sb-x-auth-token=base64-${Buffer.from(JSON.stringify({ user: { id, email: `${id}@example.test` } })).toString('base64url')}; path=/`
    : 'sb-x-auth-token=; path=/; max-age=0';
};

beforeEach(() => {
  configured = true;
  blocked = false;
  const style = document.createElement('style');
  style.textContent = rules;
  document.head.append(style);
});
afterEach(() => {
  cleanup();
  blocked = false;
  store.clear();
  signIn(null);
  document.cookie = 'lyra_demo=; path=/; max-age=0';
  document.head.innerHTML = '';
  document.documentElement.removeAttribute('data-setup');
  forgetOwner();
  vi.unstubAllEnvs();
});

/** What a person can see: every link, button and finished step, whether the row is open, and any line above the account. */
function seen(root: Element): string[] {
  const found: string[] = [];
  const walk = (node: Element) => {
    if (getComputedStyle(node).display === 'none') return;
    if (node.tagName === 'SUMMARY') found.push('row');
    else if (node.tagName === 'A') found.push(node.getAttribute('href')!);
    else if (node.tagName === 'BUTTON' || node.textContent === 'Done') found.push(node.textContent!);
    if (node.textContent?.startsWith('A free account') && node.tagName === 'P') {
      found.push(getComputedStyle(node).borderTopWidth === '0px' || node.matches(':first-child') ? 'account, no line' : 'account, line above');
    }
    const shut = node.tagName === 'DETAILS' && !(node as HTMLDetailsElement).open;
    for (const child of node.children) if (!shut || child.tagName === 'SUMMARY') walk(child);
  };
  for (const child of root.children) walk(child);
  return found;
}

function bothWays(status: SetupStatus, visitor: boolean) {
  document.documentElement.removeAttribute('data-setup');
  const sent = document.createElement('div');
  document.body.append(sent);
  // The server has no browser to ask.
  sent.innerHTML = renderToStaticMarkup(<GettingStartedBanner status={status} visitor={visitor} />);
  new Function(SETUP_FIRST_DRAW_SCRIPT)();
  const before = seen(sent);
  sent.remove();
  const app = render(<GettingStartedBanner status={status} visitor={visitor} />);
  const after = seen(app.container);
  const open = app.container.querySelector('details')?.open ?? null;
  app.unmount();
  return { before, after, open };
}

const summary = (more: object) => JSON.stringify({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, ...more });
const SUMMARIES: [string, string | null][] = [
  ['no setup', null],
  ['a setup nobody can read', '{"onboarded":tr'],
  ['a setup from before skipping', summary({})],
  ['a setup with nothing skipped', summary({ skipped: [], riskComfort: 'balanced' })],
  ['goal and risk skipped', summary({ skipped: ['profile'], riskComfort: 'balanced' })],
  ['everything skipped', summary({ skipped: ['profile', 'markets', 'strategy', 'capital', 'holdings', 'watchlist'] })],
  ['your money skipped', summary({ skipped: ['capital'], experienceLevel: 'advanced' })],
  ['never traded', summary({ tradedBefore: 'no', skipped: [] })],
  ['never traded, markets skipped', summary({ tradedBefore: 'no', skipped: ['markets'] })],
];
const OWNED = JSON.stringify([{ symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 }]);
const WATCHED = JSON.stringify([{ symbol: 'AMD', addedAt: '2026-12-01T00:00:00Z' }]);
const BOOKS: [string, Record<string, string>][] = [
  ['nothing added', {}],
  ['one owned', { 'lyra.portfolio.holdings': OWNED }],
  ['one owned and one watched', { 'lyra.portfolio.holdings': OWNED, 'lyra.watchlist.items': WATCHED }],
];

const people = SUMMARIES.flatMap(([setup, value]) => BOOKS.flatMap(([book, names]) => [false, true].map((away) => ({ who: `${setup}, ${book}${away ? ', put away' : ''}`, value, names, away }))));

describe('what shows before the app starts is what the app then draws', () => {
  it.each(people)('a visitor on the main site: $who', ({ value, names, away }) => {
    document.cookie = 'lyra_demo=1; path=/';
    if (value) store.set('lyra.onboarding.summary', value);
    for (const [k, v] of Object.entries(names)) store.set(k, v);
    if (away) store.set('lyra.gettingStartedDismissed', 'true');
    const { before, after } = bothWays(NOBODY, true);
    expect(before).toEqual(after);
    expect(after, 'the way to an account always stays').toContain('/auth/signup');
  });

  it.each(people)('Solo: $who', ({ value, names, away }) => {
    configured = false;
    if (value) store.set('lyra.onboarding.summary', value);
    for (const [k, v] of Object.entries(names)) store.set(k, v);
    if (away) store.set('lyra.gettingStartedDismissed', 'true');
    const { before, after } = bothWays(NOBODY, false);
    expect(before).toEqual(after);
  });

  const accounts: [string, Partial<SetupStatus>][] = [
    ['a new account', {}],
    ['part way', { hasPortfolio: true, profileComplete: true }],
    ['goal and risk only', { profileComplete: true }],
    ['everything done', { hasPortfolio: true, hasWatchlist: true, hasNotifications: true, profileComplete: true }],
  ];
  it.each(accounts.flatMap(([account, done]) => people.filter((p) => p.names === BOOKS[0]![1]).map((p) => ({ ...p, account, done }))))('signed in, $account: $who', ({ value, away, done }) => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
    signIn('sam');
    // A visitor's own answers are in the browser too, and are never the account's.
    store.set('lyra.device.set-aside', '{}');
    store.set('lyra.gettingStartedDismissed', away ? 'false' : 'true');
    if (value) store.set('lyra.onboarding.summary:sam', value);
    if (away) store.set('lyra.setupChecklistDismissed', 'true');
    const { before, after } = bothWays({ ...NOBODY, ...done, signedIn: true }, false);
    expect(before).toEqual(after);
  });
});

describe('the five who open Home', () => {
  const visitor = () => { document.cookie = 'lyra_demo=1; path=/'; return bothWays(NOBODY, true); };

  it('someone new has the open row in the page the server sends', () => {
    const { before, open } = visitor();
    expect(open).toBe(true);
    expect(before.slice(0, 3)).toEqual(['row', '/education?track=beginner', '/onboarding?beat=holdings&only=1']);
  });

  it('someone who put it away sees the account line and no row', () => {
    store.set('lyra.gettingStartedDismissed', 'true');
    expect(visitor().before).toEqual(['account, no line', '/auth/login', '/auth/signup']);
  });

  it('someone who finished sees no row, and on Solo nothing at all', () => {
    store.set('lyra.onboarding.summary', summary({ skipped: [], riskComfort: 'balanced' }));
    store.set('lyra.portfolio.holdings', OWNED);
    store.set('lyra.watchlist.items', WATCHED);
    expect(visitor().before).toEqual(['account, no line', '/auth/login', '/auth/signup']);
    configured = false;
    expect(bothWays(NOBODY, false).before).toEqual([]);
  });

  it('with storage blocked the row stays as it was sent', () => {
    blocked = true;
    const { before, after, open } = visitor();
    expect(document.documentElement.hasAttribute('data-setup')).toBe(false);
    expect(open).toBe(true);
    expect(before).toEqual(after);
    expect(before).toContain('row');
  });

  it('a visitor whose sign-up waits for its email is still a visitor', () => {
    store.set('lyra.gettingStartedDismissed', 'true');
    document.cookie = 'sb-x-auth-token-code-verifier=base64-abc; path=/';
    const { before, after } = visitor();
    document.cookie = 'sb-x-auth-token-code-verifier=; path=/; max-age=0';
    expect(before).toEqual(['account, no line', '/auth/login', '/auth/signup']);
    expect(after).toEqual(before);
  });
});

describe('signed in, only the answers under the account\'s own id count', () => {
  const words = () => {
    document.documentElement.removeAttribute('data-setup');
    new Function(SETUP_FIRST_DRAW_SCRIPT)();
    return document.documentElement.getAttribute('data-setup');
  };
  const alex = () => store.set('lyra.onboarding.summary:alex', summary({ skipped: ['markets'] }));
  beforeEach(() => vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co'));

  it('leaves no words when there are none under it', () => {
    signIn('sam');
    alex();
    store.set('lyra.onboarding.summary', summary({ skipped: ['strategy'] }));
    expect(words()).toBeNull();
    store.set('lyra.device.set-aside', '{}');
    const done = { signedIn: true, hasPortfolio: true, hasWatchlist: true, hasNotifications: true, profileComplete: true };
    const { before, after } = bothWays(done, false);
    expect(before).toEqual(after);
  });

  it('reads the ones under it', () => {
    signIn('sam');
    alex();
    store.set('lyra.onboarding.summary:sam', summary({ skipped: ['capital'] }));
    store.set('lyra.device.set-aside', '{}');
    expect(words()).toBe('set-up lists skipped skip-capital');
    const { before, after } = bothWays({ ...NOBODY, signedIn: true }, false);
    expect(before).toEqual(after);
  });

  it('reads a sign-in saved in parts, with a name outside plain letters in it', () => {
    const saved = Buffer.from(JSON.stringify({ user: { id: 'sam', email: 'zoë@example.test' } })).toString('base64url');
    document.cookie = `sb-x-auth-token.0=base64-${saved.slice(0, 20)}; path=/`;
    document.cookie = `sb-x-auth-token.1=${saved.slice(20)}; path=/`;
    alex();
    store.set('lyra.onboarding.summary:sam', summary({ skipped: ['capital'] }));
    const found = words();
    document.cookie = 'sb-x-auth-token.0=; path=/; max-age=0';
    document.cookie = 'sb-x-auth-token.1=; path=/; max-age=0';
    expect(found).toBe('set-up lists skipped skip-capital');
  });

  it('leaves no words when the id cannot be read', () => {
    document.cookie = 'sb-x-auth-token=base64-%%%; path=/';
    alex();
    expect(words()).toBeNull();
  });
});

describe("Solo's first card, before the app starts", () => {
  const solo = { ...demoDashboardData, mode: 'solo' as const, signals: [], portfolio: [], watchlist: [], unavailable: false };
  /** What can be pressed on the card, before and after the app has read this browser. */
  const card = () => {
    configured = false;
    const pressed = (root: Element) => seen(root).filter((part) => part !== 'Done');
    const sent = document.createElement('div');
    document.body.append(sent);
    sent.innerHTML = renderToStaticMarkup(<SimpleBook data={solo} />);
    new Function(SETUP_FIRST_DRAW_SCRIPT)();
    const before = pressed(sent);
    sent.remove();
    return { before, after: pressed(render(<SimpleBook data={solo} />).container) };
  };

  it('keeps the whole card, chart and all, for someone who owns something here', () => {
    store.set('lyra.portfolio.holdings', OWNED);
    const { before, after } = card();
    expect(before).toEqual(['1W', '1M', '1Y', 'Since bought', 'row', '/portfolio']);
    expect(after).toEqual(before);
  });

  it('keeps the chart, from the first drawing, for someone who owns US and Australian shares: both go in one line', () => {
    store.set('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 }, { symbol: 'BHP.AX', quantity: 1, averageBuyPrice: 40 }]));
    const { before, after } = card();
    expect(before).toEqual(['1W', '1M', '1Y', 'Since bought', 'row', '/portfolio']);
    expect(after).toEqual(before);
  });

  it('keeps no room for a chart it will not draw, for someone who owns nothing listed in the US', () => {
    store.set('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'BHP.AX', quantity: 1, averageBuyPrice: 40 }, { symbol: 'CBA.AX', quantity: 1, averageBuyPrice: 150 }]));
    expect(card()).toEqual({ before: ['/portfolio'], after: ['/portfolio'] });
  });

  it('is the one short line for someone who owns nothing, watches only, or keeps nothing', () => {
    expect(card()).toEqual({ before: ['/portfolio'], after: ['/portfolio'] });
    cleanup();
    store.set('lyra.watchlist.items', WATCHED);
    expect(card()).toEqual({ before: ['/portfolio'], after: ['/portfolio'] });
    cleanup();
    blocked = true;
    expect(card()).toEqual({ before: ['/portfolio'], after: ['/portfolio'] });
  });
});

describe('the Telegram card on Home', () => {
  const STATES: [string, Parameters<typeof TelegramOffer>[0]][] = [
    ['not connected', { connected: false }],
    ['connected', { connected: true, summary: { daily: true, weekly: true, instant: true, muted: false } }],
    ['connected, settings not read', { connected: true }],
    ['not known', { connected: null }],
  ];
  /** Its place on Home as CommandLayout draws it: what shows, and whether the place itself is there. */
  const place = (props: Parameters<typeof TelegramOffer>[0]) => <div data-widget="telegram"><TelegramOffer {...props} /></div>;
  const drawn = (root: Element) => {
    const at = root.querySelector('[data-widget]')!;
    return { place: at.childElementCount > 0 && getComputedStyle(at).display !== 'none', shows: seen(root) };
  };
  const bothDrawings = (props: Parameters<typeof TelegramOffer>[0]) => {
    const sent = document.createElement('div');
    document.body.append(sent);
    sent.innerHTML = renderToStaticMarkup(place(props));
    new Function(SETUP_FIRST_DRAW_SCRIPT)();
    const before = drawn(sent);
    sent.remove();
    const app = render(place(props));
    return { before, after: drawn(app.container) };
  };

  it.each(STATES.flatMap(([state, props]) => ['kept', 'closed', 'blocked'].map((browser) => ({ state, props, browser }))))('is drawn once and stays: $state, $browser', ({ state, props, browser }) => {
    if (browser === 'closed') store.set(TELEGRAM_OFFER_KEY, '1');
    blocked = browser === 'blocked';
    const { before, after } = bothDrawings(props);
    expect(before).toEqual(after);
    expect(before.place).toBe(browser !== 'closed' && (state === 'not connected' || state === 'connected'));
  });

  describe('in a browser that cannot read :has, which drops every rule it is in', () => {
    // The page is drawn under the real stylesheet with those rules taken out, as such a browser would apply it.
    beforeEach(() => {
      document.head.querySelector('style')!.textContent = (rules.match(/[^{}]+\{[^{}]*\}/g) ?? []).filter((rule) => !rule.includes(':has(')).join('\n');
    });

    it('still hides the card and the row', () => {
      store.set(TELEGRAM_OFFER_KEY, '1');
      expect(bothDrawings({ connected: false }).before.shows).toEqual([]);
      cleanup();
      store.set('lyra.gettingStartedDismissed', 'true');
      document.cookie = 'lyra_demo=1; path=/';
      expect(bothWays(NOBODY, true).before).toEqual(['account, no line', '/auth/login', '/auth/signup']);
    });
  });

  it('is not hidden by putting the setup row away, nor the row by closing the card', () => {
    signIn('sam');
    store.set('lyra.setupChecklistDismissed', 'true');
    expect(bothDrawings({ connected: false }).before.place).toBe(true);
    cleanup();
    store.clear();
    store.set(TELEGRAM_OFFER_KEY, '1');
    const { before, after } = bothWays({ ...NOBODY, signedIn: true }, false);
    expect(before).toEqual(after);
    expect(before).toContain('row');
  });
});

it('rides with the theme in one script, and adds no second one', () => {
  const page = renderToStaticMarkup(<RootLayout>x</RootLayout>);
  const scripts = page.match(/<script>[\s\S]*?<\/script>/g) ?? [];
  expect(scripts.filter((script) => script.includes('data-setup'))).toHaveLength(1);
  expect(scripts.find((script) => script.includes('data-setup'))).toContain('lyra-theme');
});

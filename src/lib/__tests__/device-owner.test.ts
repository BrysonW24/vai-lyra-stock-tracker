// @vitest-environment jsdom
/** Two accounts and a visitor on one browser: each keeps their own values, through the functions the screens call. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildLocalCopy, loadAgent, loadAi, loadProfile, removeAiKey, saveAgent, saveAi, saveProfile, DEFAULT_AI, DEFAULT_PROFILE } from '@/lib/account';
import { forgetOwner, openedForAnother, ownerHasLeft } from '@/lib/device-owner';
import { broughtByVisitor, clearOnboardingProgress, loadOnboardingProgress, saveOnboardingProgress } from '@/lib/onboarding-progress';
import { createInitialOnboardingState, SETUP_PATHS } from '@/lib/onboarding';
import { loadOnboardingSummary, saveOnboardingSummary } from '@/lib/onboarding-summary';
import { plannedReason, savePlannedReason } from '@/lib/trade-check';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

const NAME = 'sb-x-auth-token';
const ASIDE = 'lyra.device.set-aside';
const EARLIER = 'lyra.device.earlier';
const FIRST = { id: 'first', email: 'first@example.test' };
const SECOND = { id: 'second', email: 'second@example.test' };
const clear = () => {
  for (const part of document.cookie.split('; ')) if (part.startsWith('sb-')) document.cookie = `${part.split('=')[0]}=; path=/; max-age=0`;
};
/** Signs in without opening the page again, as another tab would. */
const signIn = (user: { id: string; email: string } | null, parts = 1) => {
  clear();
  if (!user) return;
  const value = `base64-${Buffer.from(JSON.stringify({ access_token: 'a.b.c', user })).toString('base64url')}`;
  if (parts === 1) document.cookie = `${NAME}=${value}; path=/`;
  else for (let i = 0, size = Math.ceil(value.length / parts); i < parts; i += 1) document.cookie = `${NAME}.${i}=${value.slice(i * size, (i + 1) * size)}; path=/`;
};
/** A page opened by this person. */
const open = (user: { id: string; email: string } | null, parts = 1) => {
  signIn(user, parts);
  forgetOwner();
};

const step = SETUP_PATHS.full_setup.steps[0];
const write = (word: string) => {
  saveProfile({ ...DEFAULT_PROFILE, displayName: word });
  saveAi({ ...DEFAULT_AI, mode: 'byo', apiKey: `key-${word}` });
  saveAgent({ actionsEnabled: true });
  saveOnboardingProgress({ state: createInitialOnboardingState('full_setup'), currentStep: step, phase: 'questionnaire', savedAt: word });
  saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 1, watchlistCount: 2, experienceLevel: 'advanced' });
  savePlannedReason('ABC', word);
};
const read = () => ({
  name: loadProfile().displayName,
  key: loadAi().apiKey,
  act: loadAgent().actionsEnabled,
  setup: loadOnboardingProgress()?.savedAt ?? '',
  answers: loadOnboardingSummary()?.experienceLevel ?? '',
  reason: plannedReason('ABC'),
});
const NOTHING = { name: '', key: '', act: false, setup: '', answers: '', reason: '' };
const all = (word: string) => ({ name: word, key: `key-${word}`, act: true, setup: word, answers: 'advanced', reason: word });

/** Values as they were stored before each account had its own, with the email the profile held. */
const earlier = (email?: string) => {
  open(null);
  write('before');
  // Nothing said then who began a setup.
  window.localStorage.setItem('lyra.onboarding.progress', JSON.stringify({ ...loadOnboardingProgress(), visitor: undefined }));
  window.localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: 'before', ...(email ? { email } : {}) }));
};
const names = () => Array.from({ length: window.localStorage.length }, (_, i) => window.localStorage.key(i)!).sort();

beforeEach(() => {
  installMemoryStorage();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  open(null);
});
afterEach(() => {
  open(null);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('one browser, two accounts and a visitor', () => {
  it.each([1, 3])('gives each account its own values, with the sign-in saved in %i part(s)', (parts) => {
    open(FIRST, parts);
    write('one');
    open(SECOND, parts);
    expect(read()).toEqual(NOTHING);
    write('two');
    open(null);
    expect(read()).toEqual(NOTHING);
    open(FIRST, parts);
    expect(read()).toEqual(all('one'));
    open(SECOND, parts);
    expect(read()).toEqual(all('two'));
  });

  it('keeps a visitor’s own values for the visitor, under the names they had', () => {
    // An account has been used here, so the browser has had its one look at earlier values.
    open(FIRST);
    read();
    open(null);
    write('visitor');
    expect(names()).toContain('lyra.onboarding.summary');
    open(FIRST);
    expect(read()).toEqual(NOTHING);
    clearOnboardingProgress();
    open(null);
    // A site with accounts lets only a signed-in person choose a key, so none is used here.
    expect(read()).toEqual({ ...all('visitor'), key: '' });
  });

  it('changes nothing on Solo', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    open(null);
    write('solo');
    expect(read()).toEqual(all('solo'));
  });

  it('puts only the reader’s own values in their copy, and never a key', () => {
    open(FIRST);
    write('alfa');
    open(SECOND);
    write('two');
    const copy = buildLocalCopy(window.localStorage);
    expect(copy.data['lyra.account.profile']).toMatchObject({ displayName: 'two' });
    expect(JSON.stringify(copy)).not.toMatch(/alfa|key-/);
  });
});

describe('a page and the person it was opened for', () => {
  it('reads and writes nothing once another account has signed in elsewhere', () => {
    open(FIRST);
    write('one');
    signIn(SECOND);
    expect(openedForAnother()).toBe(true);
    expect(read()).toEqual(NOTHING);
    expect(saveProfile({ ...DEFAULT_PROFILE, displayName: 'one' })).toBe(false);
    write('one again');
    open(SECOND);
    expect(read()).toEqual(NOTHING);
    open(FIRST);
    expect(read()).toEqual(all('one'));
  });

  it('keeps the page with its owner when a sign-in ends by itself', () => {
    open(FIRST);
    write('one');
    signIn(null);
    expect([openedForAnother(), ownerHasLeft()]).toEqual([false, true]);
    expect(read()).toEqual(all('one'));
    savePlannedReason('ABC', 'later');
    open(null);
    expect(read()).toEqual(NOTHING);
  });

  it('reads and writes nothing with a sign-in nobody can read', () => {
    write('visitor');
    document.cookie = `${NAME}=base64-broken; path=/`;
    forgetOwner();
    expect(read()).toEqual(NOTHING);
    expect(savePlannedReason('ABC', 'x')).toBe(false);
  });
});

describe('values stored before each account had its own', () => {
  it('moves them to the account whose email the profile holds, and leaves no plain copy', () => {
    earlier(' First@Example.test ');
    open(FIRST);
    expect(read()).toEqual(all('before'));
    expect(names().filter((name) => !name.endsWith(':first'))).toEqual(['lyra.device.earlier', ASIDE]);
    expect(window.localStorage.getItem(ASIDE)).toBe('{}');
    open(SECOND);
    expect(read()).toEqual(NOTHING);
    open(null);
    expect(read()).toEqual(NOTHING);
  });

  it.each([
    ['only their owner has been here', [FIRST, FIRST], 'first'],
    ['another account came after their owner', [FIRST, SECOND, FIRST], 'several'],
    ['another account came before their owner', [SECOND, FIRST], 'several'],
  ])('says whose the values not yet kept per account are when %s', (_, visits, whose) => {
    earlier(FIRST.email);
    for (const who of visits) {
      open(who);
      read();
    }
    expect(read()).toEqual({ ...all('before'), key: visits[0] === FIRST ? 'key-before' : '' });
    expect(window.localStorage.getItem(EARLIER)).toBe(whose);
  });

  it('keeps a moved AI key working until Sign out', () => {
    earlier(FIRST.email);
    open(FIRST);
    expect(loadAi().apiKey).toBe('key-before');
    removeAiKey();
    open(FIRST);
    expect(read()).toEqual({ ...all('before'), key: '' });
  });

  /** Nobody here reads them, the words are still there, and the key is nowhere. */
  const outOfReach = () => {
    for (const who of [null, FIRST, SECOND, null]) {
      open(who);
      expect(read()).toEqual(NOTHING);
    }
    expect(names()).toEqual([EARLIER, ASIDE]);
    expect(window.localStorage.getItem(EARLIER)).toBe('several');
    expect(window.localStorage.getItem(ASIDE)).toContain('before');
    expect(window.localStorage.getItem(ASIDE)).not.toContain('key-');
  };

  it.each([['another email', 'someone@example.test'], ['no email', undefined]])('puts them out of reach when someone is signed in and the profile has %s', (_, email) => {
    earlier(email);
    open(FIRST);
    expect(read()).toEqual(NOTHING);
    outOfReach();
  });

  it('puts them out of reach when the profile cannot be read', () => {
    earlier();
    window.localStorage.setItem('lyra.account.profile', '{before');
    open(FIRST);
    expect(read()).toEqual(NOTHING);
    outOfReach();
  });

  it.each(['lyra.holding.plans:first', 'lyra.trade.reasons:first'])('puts them out of reach for a visitor when someone signed out before the update (%s)', (sign) => {
    earlier();
    window.localStorage.setItem(sign, '[]');
    open(null);
    expect(read()).toEqual(NOTHING);
    window.localStorage.removeItem(sign);
    outOfReach();
  });

  it('gives them back to the account with the same email after that, without the key', () => {
    earlier(FIRST.email);
    window.localStorage.setItem('lyra.holding.plans:first', '[]');
    open(null);
    expect(read()).toEqual(NOTHING);
    open(SECOND);
    expect(read()).toEqual(NOTHING);
    open(FIRST);
    expect(read()).toEqual({ ...all('before'), key: '' });
    expect(window.localStorage.getItem(ASIDE)).toBe('{}');
  });

  it('changes nothing in a browser no account has used', () => {
    earlier();
    const before = names().map((name) => [name, window.localStorage.getItem(name)]);
    open(null);
    expect(read()).toEqual({ ...all('before'), key: '' });
    expect(names().map((name) => [name, window.localStorage.getItem(name)])).toEqual(before);
  });

  it('does it once: what a visitor stores later is theirs', () => {
    earlier();
    open(FIRST);
    expect(read()).toEqual(NOTHING);
    open(null);
    write('visitor');
    open(SECOND);
    expect(read()).toEqual(NOTHING);
    open(null);
    expect(read()).toEqual({ ...all('visitor'), key: '' });
  });

  it('never touches holdings, the watchlist or trades', () => {
    earlier();
    const lists = ['lyra.portfolio.holdings', 'lyra.watchlist.items', 'lyra.trades.logs'];
    for (const name of lists) window.localStorage.setItem(name, `[${name}]`);
    open(FIRST);
    expect(lists.map((name) => window.localStorage.getItem(name))).toEqual(lists.map((name) => `[${name}]`));
  });

  it('keeps the words where they were when they cannot be set aside, but not the key', () => {
    earlier();
    const store = window.localStorage;
    const put = store.setItem.bind(store);
    vi.spyOn(store, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === ASIDE) throw new Error('full');
      put(key, value);
    });
    open(FIRST);
    expect(read()).toEqual(NOTHING);
    expect(store.getItem('lyra.account.profile')).toContain('before');
    expect(names().map((name) => store.getItem(name)).join()).not.toContain('key-');
    vi.restoreAllMocks();
    open(FIRST);
    expect(read()).toEqual(NOTHING);
    outOfReach();
  });

  it('keeps a value that could not be stored, and moves it next time', () => {
    earlier(FIRST.email);
    const store = window.localStorage;
    const put = store.setItem.bind(store);
    vi.spyOn(store, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'lyra.onboarding.summary:first') throw new Error('full');
      put(key, value);
    });
    open(FIRST);
    expect(loadProfile().displayName).toBe('before');
    expect(store.getItem(ASIDE)).toContain('advanced');
    vi.restoreAllMocks();
    open(FIRST);
    expect(read()).toEqual(all('before'));
    expect(store.getItem(ASIDE)).toBe('{}');
  });

  it('never writes over a value the account already has', () => {
    open(FIRST);
    savePlannedReason('ABC', 'mine');
    earlier(FIRST.email);
    open(FIRST);
    expect(plannedReason('ABC')).toBe('mine');
    expect(window.localStorage.getItem('lyra.trade.planned-reason')).toContain('before');
  });
});

describe('the AI key at Sign out', () => {
  it('goes for the person signing out, and everything else stays as it was', () => {
    earlier();
    open(FIRST);
    write('one');
    open(SECOND);
    write('two');
    removeAiKey();
    expect(read()).toEqual({ ...all('two'), key: '' });
    expect(names().map((name) => window.localStorage.getItem(name)).join()).not.toContain('key-before');
    open(FIRST);
    expect(read()).toEqual(all('one'));
  });
});

describe('a setup a visitor began and did not finish', () => {
  const begin = () => {
    open(null);
    saveOnboardingProgress({ state: createInitialOnboardingState('full_setup'), currentStep: step, phase: 'questionnaire', savedAt: 'visitor' });
  };
  const waits = () => [broughtByVisitor(), loadOnboardingProgress()];

  it('is still the visitor’s until someone signs in', () => {
    begin();
    open(null);
    expect(loadOnboardingProgress()?.savedAt).toBe('visitor');
    expect(broughtByVisitor()).toBe(false);
  });

  it('waits for the first account ever used here, and for no other', () => {
    begin();
    open(FIRST);
    // Not resumed by itself: the setup page settles it first.
    expect(waits()).toEqual([true, null]);
    open(SECOND);
    expect(waits()).toEqual([false, null]);
    open(null);
    expect(waits()).toEqual([false, null]);
  });

  it.each<[string, () => void]>([
    ['an account has been signed in here', () => { open(SECOND); loadProfile(); }],
    ['an account kept a holding plan here', () => window.localStorage.setItem('lyra.holding.plans:second', '[]')],
    ['someone pressed Sign out here', () => { document.cookie = 'lyra_signed_out=earlier; path=/'; }],
  ])('goes to nobody when %s', (_, sign) => {
    sign();
    begin();
    open(FIRST);
    expect(waits()).toEqual([false, null]);
    document.cookie = 'lyra_signed_out=; path=/; max-age=0';
  });

  it('still comes along when the visitor typed an email in Look around', () => {
    begin();
    saveProfile({ ...DEFAULT_PROFILE, email: 'second@example.test' });
    open(FIRST);
    expect(waits()).toEqual([true, null]);
  });

  it('goes to nobody when it does not say a visitor began it', () => {
    earlier();
    open(FIRST);
    expect(waits()).toEqual([false, null]);
  });
});

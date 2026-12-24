// @vitest-environment jsdom
/** A browser that holds nothing for the signed-in reader is filled from their own account, once, over nothing. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadProfile, saveProfile, DEFAULT_PROFILE } from '@/lib/account';
import { forgetOwner } from '@/lib/device-owner';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';
import { fillFromAccount } from '@/lib/own-from-account';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

const open = (id: string | null) => {
  document.cookie = id
    ? `sb-x-auth-token=base64-${Buffer.from(JSON.stringify({ user: { id, email: `${id}@example.test` } })).toString('base64url')}; path=/`
    : 'sb-x-auth-token=; path=/; max-age=0';
  forgetOwner();
};
const HELD = { ok: true, account: { userId: 'one', profile: { display_name: 'Alfa', base_currency: 'NZD' } } };
const SETUP = { ok: true, profile: { tradedBefore: 'no', experienceLevel: 'advanced', riskComfort: 'balanced' }, capital: { cashAvailable: 50, baseCurrency: 'NZD' } };
let answers: Record<string, () => Response | Promise<Response>>;

beforeEach(() => {
  installMemoryStorage();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  answers = { '/api/account': () => Response.json(HELD), '/api/onboarding': () => Response.json(SETUP) };
  vi.stubGlobal('fetch', vi.fn(async (address: string) => answers[address]()));
  open('one');
});
afterEach(() => {
  open(null);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('fills the name, the setup answers and the currency, tells the open screens, and asks once', async () => {
  const heard = vi.fn();
  window.addEventListener('storage', heard);
  await fillFromAccount();
  window.removeEventListener('storage', heard);
  expect(loadProfile()).toMatchObject({ displayName: 'Alfa', baseCurrency: 'NZD', baseCurrencyChosen: true });
  expect(loadOnboardingSummary()).toMatchObject({ tradedBefore: 'no', experienceLevel: 'advanced', riskComfort: 'balanced', capital: { cashAvailable: 50 } });
  expect(heard).toHaveBeenCalledTimes(1);
  await fillFromAccount();
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('never writes over what the reader already has here', async () => {
  answers['/api/account'] = () => {
    saveProfile({ ...DEFAULT_PROFILE, displayName: 'typed meanwhile' });
    return Response.json(HELD);
  };
  await fillFromAccount();
  expect(loadProfile().displayName).toBe('typed meanwhile');
});

it('leaves setup unanswered when the account has no answers', async () => {
  answers['/api/onboarding'] = () => Response.json({ ok: true, profile: null, capital: null });
  await fillFromAccount();
  expect(loadProfile().displayName).toBe('Alfa');
  expect(loadOnboardingSummary()).toBeNull();
});

it('asks nothing for a visitor', async () => {
  open(null);
  await fillFromAccount();
  expect(fetch).not.toHaveBeenCalled();
});

it.each<[string, () => void]>([
  ['the account cannot be read', () => void (answers['/api/account'] = () => new Response(null, { status: 503 }))],
  ['the setup answers cannot be read', () => void (answers['/api/onboarding'] = () => Promise.reject(new TypeError('Failed to fetch')))],
  ['the answer is for another account', () => void (answers['/api/account'] = () => Response.json({ ...HELD, account: { ...HELD.account, userId: 'two' } }))],
])('keeps nothing and asks again on the next page when %s', async (_what, trouble) => {
  trouble();
  await fillFromAccount();
  expect(window.localStorage.getItem('lyra.account.profile:one')).toBeNull();
  answers = { '/api/account': () => Response.json(HELD), '/api/onboarding': () => Response.json(SETUP) };
  await fillFromAccount();
  expect(loadProfile().displayName).toBe('Alfa');
});

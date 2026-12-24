// @vitest-environment jsdom
/** A page brought back after its owner left, or left open while another account signed in, is hidden and loaded again. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PageOwnerGuard } from '@/components/PageOwnerGuard';
import { forgetOwner } from '@/lib/device-owner';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

const signIn = (id: string | null) => {
  document.cookie = id
    ? `sb-x-auth-token=base64-${Buffer.from(JSON.stringify({ user: { id, email: `${id}@example.test` } })).toString('base64url')}; path=/`
    : 'sb-x-auth-token=; path=/; max-age=0';
};
const back = (persisted: boolean) => window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
const hidden = () => document.documentElement.style.visibility === 'hidden';

beforeEach(() => {
  installMemoryStorage();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  forgetOwner();
});
afterEach(() => {
  cleanup();
  signIn(null);
  document.documentElement.style.visibility = '';
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it.each<[string, string | null, string | null, () => void, boolean]>([
  ['brought back after its owner left', 'one', null, () => back(true), true],
  ['brought back for another account', 'one', 'two', () => back(true), true],
  ['looked at again after another account signed in', 'one', 'two', () => window.dispatchEvent(new Event('focus')), true],
  ['a visitor’s, looked at again after someone signed in', null, 'two', () => window.dispatchEvent(new Event('focus')), true],
  ['looked at again when its sign-in ended by itself', 'one', null, () => window.dispatchEvent(new Event('focus')), false],
  ['brought back for the same person', 'one', 'one', () => back(true), false],
  ['a visitor’s, brought back for a visitor', null, null, () => back(true), false],
])('a page %s', (_what, opened, now, happens, again) => {
  signIn(opened);
  render(<PageOwnerGuard />);
  signIn(now);
  happens();
  expect(hidden()).toBe(again);
});

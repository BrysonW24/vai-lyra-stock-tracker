// @vitest-environment jsdom
/**
 * Safari pass on live, 25 Dec: "You are looking around" arrived after the page was drawn and pushed everything
 * down about 95px on every page but Home. It is in the server's own HTML now, and nothing is held for anyone else.
 */
import { act, cleanup } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoConversionCta } from '@/components/DemoConversionCta';
import { lookingAroundNow } from '@/lib/looking-around-server';

const jar = new Map<string, string>();
const session = vi.fn<() => Promise<{ id: string } | null>>();
let accounts = true;
let pathname = '/radar';
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined) }) }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => accounts }));
vi.mock('@/lib/supabase/server', () => ({ getSessionUser: () => session() }));

const NAMES = ['lyra_demo', 'lyra_explore', 'lyra_onboarded', 'lyra_looking_around_away'];
/** The same cookies for the server's request and the browser. */
function visit(...names: string[]) {
  for (const name of NAMES) document.cookie = `${name}=; path=/; max-age=0`;
  jar.clear();
  for (const name of names) {
    jar.set(name, '1');
    document.cookie = `${name}=1; path=/`;
  }
}
function deployment(withAccounts: boolean) {
  accounts = withAccounts;
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', withAccounts ? 'https://example.test' : '');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', withAccounts ? 'sample' : '');
}

beforeEach(() => {
  pathname = '/radar';
  session.mockReset().mockResolvedValue(null);
  deployment(true);
  visit();
});
afterEach(() => {
  cleanup();
  visit();
  vi.unstubAllEnvs();
  document.body.innerHTML = '';
});

/** What the server sends, and what stands once the browser has taken the page over. */
async function open() {
  const note = <DemoConversionCta start={await lookingAroundNow()} />;
  const box = document.createElement('div');
  document.body.append(box);
  const first = renderToString(note);
  box.innerHTML = first;
  const wrong: unknown[] = [];
  let root: ReturnType<typeof hydrateRoot> | undefined;
  await act(async () => {
    root = hydrateRoot(box, note, { onRecoverableError: (error) => wrong.push(error) });
  });
  const after = box.innerHTML;
  await act(async () => root?.unmount());
  return { first, after, wrong };
}

describe('the looking-around note, from the first paint', () => {
  it('a visitor on the tour has it in the first HTML, and it does not move', async () => {
    visit('lyra_demo');
    const { first, after, wrong } = await open();
    expect(first).toContain('You are looking around.');
    expect(first).toContain('/auth/signup');
    expect(after).toBe(first);
    expect(wrong).toEqual([]);
  });

  it('so does a Solo device that has not finished setup, and not one that has', async () => {
    deployment(false);
    visit('lyra_explore');
    const { first, after } = await open();
    expect(first).toContain('/onboarding');
    expect(after).toBe(first);
    visit('lyra_explore', 'lyra_onboarded');
    expect(await open()).toEqual({ first: '', after: '', wrong: [] });
    expect(session).not.toHaveBeenCalled();
  });

  it('someone signed in gets nothing at either moment, and costs no session read', async () => {
    session.mockResolvedValue({ id: 'reader' });
    expect(await open()).toEqual({ first: '', after: '', wrong: [] });
    expect(session).not.toHaveBeenCalled();
  });

  it('someone who has just signed in and still sends the tour cookie gets nothing', async () => {
    visit('lyra_demo');
    session.mockResolvedValue({ id: 'reader' });
    // The middleware clears the cookie in this same response, so the browser no longer has it.
    document.cookie = 'lyra_demo=; path=/; max-age=0';
    expect(await open()).toEqual({ first: '', after: '', wrong: [] });
  });

  it('after Not now the next page has no note and no space for one', async () => {
    visit('lyra_demo', 'lyra_looking_around_away');
    expect(await open()).toEqual({ first: '', after: '', wrong: [] });
  });

  it.each(['/', '/onboarding'])('%s never has it', async (path) => {
    pathname = path;
    visit('lyra_demo');
    expect(await open()).toEqual({ first: '', after: '', wrong: [] });
  });
});

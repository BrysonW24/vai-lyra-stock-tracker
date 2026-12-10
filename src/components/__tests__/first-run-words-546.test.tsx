// @vitest-environment jsdom
/** Rows 453 and 546: the account menu never offers Sign out without a session; trade log says trade, not buy. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const src = (p: string) => readFileSync(p, 'utf8');

describe('rows 453 and 546', () => {
  it('Sign out needs a confirmed session and the status never claims one', () => {
    const menu = src('src/components/AccountMenu.tsx');
    expect(menu).toContain("isSupabaseConfigured() && session === 'in' && (");
    expect(menu).toContain("session === 'in' ? 'Signed in' : session === 'out' ? 'Not signed in' : ''");
  });
  it('the Trade Log gloss covers sells too', () => {
    expect(src('src/components/AppShellClient.tsx')).toContain('Every trade you have logged through Lyra');
  });
  it('the investors intro does not promise small-cap signal it may not have', () => {
    expect(src('src/app/investors/page.tsx')).toContain('reads 0 when no tracked book holds a small cap this quarter');
  });
});

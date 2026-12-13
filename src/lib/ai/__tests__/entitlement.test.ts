import { afterEach, describe, expect, it, vi } from 'vitest';
import * as entitlement from '@/lib/ai/entitlement';

/**
 * Lyra is a free app for friends (founder, 13 Dec 2026): every signed-in account is included, for
 * good. These tests replaced the ones that pinned the 14-day trial and its lapse to bring-your-own-key.
 */
describe('resolveHostedEntitlement - every signed-in account, no trial', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it('includes every signed-in account, however old, and with no creation time at all', () => {
    for (const user of [
      { email: 'new@example.com', created_at: '2026-12-12T00:00:00Z' },
      { email: 'old@example.com', created_at: '2024-01-01T00:00:00Z' },
      { email: 'unknown@example.com', created_at: null },
      { email: 'no-date@example.com' },
      { email: null },
    ]) {
      expect(entitlement.resolveHostedEntitlement(user)).toEqual({ included: true, granted: false });
    }
  });

  it('never lapses: an account is still included years after it signed up', () => {
    const user = { email: 'friend@example.com', created_at: '2026-07-01T00:00:00Z' };
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-15T00:00:01Z')); // just past the old 14 days
    expect(entitlement.resolveHostedEntitlement(user).included).toBe(true);
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    expect(entitlement.resolveHostedEntitlement(user).included).toBe(true);
  });

  it('marks the owner allowlist as granted, case-insensitive, without changing who is included', () => {
    vi.stubEnv('AI_INCLUDED_EMAILS', 'owner@example.com, Comp@Example.com');
    expect(entitlement.resolveHostedEntitlement({ email: 'OWNER@example.com' })).toEqual({ included: true, granted: true });
    expect(entitlement.resolveHostedEntitlement({ email: 'comp@example.com' })).toEqual({ included: true, granted: true });
    expect(entitlement.resolveHostedEntitlement({ email: 'friend@example.com' })).toEqual({ included: true, granted: false });
  });

  it('a profile row cannot make itself the owner: the resolver reads only the session and the env', () => {
    const selfGranted = { email: 'self@example.com', created_at: '2026-06-14T00:00:00Z', ai_included: true };
    expect(entitlement.resolveHostedEntitlement(selfGranted).granted).toBe(false);
  });
});

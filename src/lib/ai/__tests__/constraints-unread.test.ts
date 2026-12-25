/** The reader's saved cash and currency: "could not be read" and "none saved" are two different answers. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  user: { id: 'u1' } as { id: string } | null,
  signInError: null as unknown,
  rows: {} as Record<string, { data: unknown; error: unknown }>,
  goal: null as { data: unknown; error: unknown } | null,
  throws: false,
}));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => {
    if (db.throws) throw new Error('unreachable');
    return {
      auth: { getUser: async () => ({ data: { user: db.user }, error: db.signInError }) },
      from: (table: string) => ({ select: (columns: string) => ({ eq: () => ({ maybeSingle: async () => (columns === 'goal_target_amount' ? db.goal : null) ?? db.rows[table] ?? { data: null, error: null } }) }) }),
    };
  },
}));

import { buildConstraintsBlock, getUserConstraints } from '@/lib/ai/user-context';

const DOWN = { data: null, error: { message: 'down' } };
beforeEach(() => {
  db.user = { id: 'u1' };
  db.signInError = null;
  db.throws = false;
  db.goal = null;
  db.rows = { operator_profiles: { data: { cash_available: 5000 }, error: null }, profiles: { data: { base_currency: 'AUD' }, error: null } };
});

describe('getUserConstraints', () => {
  it('reads the saved cash and currency, and is not marked', async () => {
    const own = await getUserConstraints();
    expect(own).toMatchObject({ cashAvailable: 5000, baseCurrency: 'AUD' });
    expect(own?.unread).toBeUndefined();
  });

  it('is marked when the settings could not be read, or the connection threw', async () => {
    db.rows.operator_profiles = DOWN;
    expect(await getUserConstraints()).toEqual({ unread: true });
    db.throws = true;
    expect(await getUserConstraints()).toEqual({ unread: true });
  });

  it('is marked when only the currency could not be read, and keeps the rest', async () => {
    db.rows.profiles = DOWN;
    expect(await getUserConstraints()).toMatchObject({ unread: true, cashAvailable: 5000 });
  });

  it('says when only the dollar goal could not be read, and not when the database has no column for it', async () => {
    db.goal = DOWN;
    const own = await getUserConstraints();
    expect(own).toMatchObject({ goalUnread: true, cashAvailable: 5000 });
    expect(own?.unread).toBeUndefined();
    db.goal = { data: null, error: { code: '42703', message: 'no such column' } };
    expect((await getUserConstraints())?.goalUnread).toBeUndefined();
  });

  it('is not marked for a reader who saved no currency, one with no settings, or nobody', async () => {
    db.rows.profiles = { data: { base_currency: null }, error: null };
    const own = await getUserConstraints();
    expect(own?.baseCurrency).toBeNull();
    expect(own?.unread).toBeUndefined();
    db.rows.operator_profiles = { data: null, error: null };
    expect(await getUserConstraints()).toBeNull();
    db.user = null;
    db.signInError = { name: 'AuthSessionMissingError', status: 400 };
    expect(await getUserConstraints()).toBeNull();
  });

  it('is marked when the sign-in could not be checked', async () => {
    db.user = null;
    db.signInError = { name: 'AuthApiError', status: 429 };
    expect(await getUserConstraints()).toEqual({ unread: true });
  });
});

it('Ask is told the currency could not be read, never that it is not set', () => {
  const block = buildConstraintsBlock({ fromProfile: true, cashAvailable: 5000, baseCurrency: null, unread: true });
  expect(block).toContain('could not be read just now');
  expect(block).not.toContain('not set');
  expect(block).not.toContain('NOT GIVEN YET');
});

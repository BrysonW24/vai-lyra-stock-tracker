/** A sign-in check that could not be made is never read as "nobody is signed in". */
import { AuthApiError, AuthRetryableFetchError, AuthSessionMissingError, AuthUnknownError } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { checkSignIn } from '@/lib/auth/sign-in-check';

const none = (error: unknown) => async () => ({ data: { user: null }, error: error as { name?: string; status?: number } | null });

describe('a sign-in check', () => {
  it('gives the person when there is one', async () => {
    expect(await checkSignIn(async () => ({ data: { user: { id: 'u1' } }, error: null }))).toEqual({ state: 'in', user: { id: 'u1' } });
  });

  it.each([
    ['there is no error', null],
    ['there is no session', new AuthSessionMissingError()],
    ['the service refuses the session', new AuthApiError('bad jwt', 403, 'bad_jwt')],
    ['the person no longer exists', new AuthApiError('not found', 404, 'user_not_found')],
  ])('says nobody when %s', async (_what, error) => {
    expect(await checkSignIn(none(error))).toEqual({ state: 'nobody' });
  });

  it.each([
    ['the connection is lost', new AuthRetryableFetchError('Failed to fetch', 0)],
    ['the service is down', new AuthRetryableFetchError('Service unavailable', 503)],
    ['there were too many requests', new AuthApiError('slow down', 429, 'over_request_rate_limit')],
    ['the service failed', new AuthApiError('oops', 500, 'unexpected_failure')],
    ['the reply is not its own', new AuthUnknownError('Unexpected token <', null)],
  ])('says it does not know when %s', async (_what, error) => {
    expect(await checkSignIn(none(error))).toEqual({ state: 'unknown' });
  });

  it('says it does not know when the check throws', async () => {
    expect(await checkSignIn(async () => { throw new Error('unreachable'); })).toEqual({ state: 'unknown' });
  });
});

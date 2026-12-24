/**
 * What a sign-in check says. Three answers, never two: a check that could not be made is not "nobody is signed in".
 *
 * Only a clear answer means nobody: no session, or the sign-in service refusing it. Too many requests, a lost
 * connection, or a reply that is not the service's own is no answer, and the caller says it could not check.
 *
 * No imports, so the middleware, the routes and the pages all use this one rule.
 */
type CheckError = { name?: string; status?: number } | null | undefined;

export type SignInCheck<User> = { state: 'in'; user: User } | { state: 'nobody' } | { state: 'unknown' };

export function nobodySignedIn(error: CheckError): boolean {
  if (!error || error.name === 'AuthSessionMissingError') return true;
  const status = error.status ?? 0;
  return error.name === 'AuthApiError' && status >= 400 && status < 500 && status !== 429;
}

/** A usual check takes well under a second. The sign-in library sets no limit of its own. */
export const SIGN_IN_CHECK_MS = 5_000;

/** Never throws and never hangs: a check that throws, or takes too long, is a check with no answer. */
export async function checkSignIn<User>(ask: () => Promise<{ data: { user: User | null }; error?: CheckError }>): Promise<SignInCheck<User>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const limit = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), SIGN_IN_CHECK_MS);
    });
    const answer = await Promise.race([ask(), limit]);
    if (!answer) return { state: 'unknown' };
    const { data, error } = answer;
    if (data.user) return { state: 'in', user: data.user };
    return { state: nobodySignedIn(error) ? 'nobody' : 'unknown' };
  } catch {
    return { state: 'unknown' };
  } finally {
    clearTimeout(timer);
  }
}

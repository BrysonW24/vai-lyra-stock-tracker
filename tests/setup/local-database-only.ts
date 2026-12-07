/**
 * No test run may point at a hosted database: tests seed, delete and overwrite, and the only
 * database they may do that to is one on this machine. The SaaS rule, applied to every vitest run.
 * (Tests that stub an address with vi.stubEnv are unaffected: this reads what the run started with.)
 */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const ADDRESSES = ['SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'DATABASE_URL', 'SUPABASE_DB_URL', 'SUPABASE_POOLER_URL', 'UPSTASH_REDIS_REST_URL', 'KV_REST_API_URL'];

export function nonLocalAddresses(env: Record<string, string | undefined>): string[] {
  return ADDRESSES.filter((name) => {
    const value = env[name]?.trim();
    if (!value) return false;
    try {
      return !LOCAL_HOSTS.has(new URL(value).hostname);
    } catch {
      return true; // an address nobody can read is not one to trust
    }
  });
}

const remote = nonLocalAddresses(process.env);
// Names only: the values hold passwords.
if (remote.length) {
  throw new Error(`Tests refuse to run against a non-local address. Unset ${remote.join(', ')} (or point it at 127.0.0.1) and run again.`);
}

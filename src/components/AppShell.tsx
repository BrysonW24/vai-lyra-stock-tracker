import { cookies } from 'next/headers';
import { AppShellClient, type AppShellProps } from '@/components/AppShellClient';
import { parseShortNav, parseViewMode, SHORT_NAV_COOKIE, VIEW_MODE_COOKIE } from '@/lib/view-mode';
import { DirectCallsProvider } from '@/components/DirectCalls';
import { directCallsAllowed } from '@/lib/ai/recommend/levels';
import { getSessionUser } from '@/lib/supabase/server';

/**
 * The app shell every signed-in page renders.
 *
 * This server half exists for one reason: to read the visitor's Simple / Full choice from their
 * cookie so the right nav is in the first byte of HTML - no dense-then-simple flash.
 *
 * It lives HERE, not in the root layout, on purpose. Reading a cookie makes a route dynamic, and
 * the root layout wraps every route. v0.131.0 read it there, which quietly turned the public pages
 * (privacy, terms, support and the rest) from prerendered files served at the edge into a function
 * call on every request. Only pages that actually draw the shell need the cookie, so only they pay
 * for it. `npm run check:static-routes` (CI) fails the build if a public page stops being static.
 */
export async function AppShell({ viewMode, ...props }: AppShellProps) {
  const jar = await cookies();
  const resolved = viewMode ?? parseViewMode(jar.get(VIEW_MODE_COOKIE)?.value);
  const shortNav = props.shortNav ?? parseShortNav(jar.get(SHORT_NAV_COOKIE)?.value);
  // The user is read only where an operator is named, so other deployments pay nothing for it.
  const solo = !(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const user = process.env.FOUNDER_EMAILS && !solo ? await getSessionUser().catch(() => null) : null;
  return (
    <DirectCallsProvider value={directCallsAllowed({ email: user?.email, solo })}>
      <AppShellClient {...props} viewMode={resolved} shortNav={shortNav} />
    </DirectCallsProvider>
  );
}

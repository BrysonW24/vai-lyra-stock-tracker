import { NextResponse } from 'next/server';
import { getAiRuntimeStatus, openFirstEnabled } from '@/lib/ai/credentials';
import { providerBreakerStatus } from '@/lib/ai/gateway';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { resolveHostedEntitlement } from '@/lib/ai/entitlement';
import { componentMode } from '@/lib/ai/components';

export const dynamic = 'force-dynamic';

type Client = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

/** Whether the reader has any live row in a table of theirs. Left out when it could not be read: never a "no". */
async function hasAny(supabase: Client, table: 'portfolio_positions' | 'watchlist_items', userId: string): Promise<boolean | undefined> {
  try {
    const { count, error } = await supabase.from(table).select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('is_active', true);
    return error || count === null ? undefined : count > 0;
  } catch {
    return undefined;
  }
}

/**
 * AI runtime status. Hosted-key presence and breaker state are for SIGNED-IN eyes only -
 * an anonymous caller learning which server keys exist is free reconnaissance. Anonymous
 * callers get the two facts the pre-auth UI needs: whether a hosted mode exists to unlock, and
 * whether the free pool of open models is on (`freeAvailable`) - that one is no secret, it is
 * what lets anyone chat without a key.
 *
 * For a SIGNED-IN user, `hostedAvailable` is whether the deployment has a hosted key: every signed-in
 * account is included, with no trial and no lapse.
 *
 * Who would answer THIS caller is not reported here, because it depends on the provider they have
 * selected in the browser (the house may hold a key for one provider and not the other). The UI
 * works it out from these facts with whoAnswers() in src/lib/ai/who-answers.ts.
 *
 * `holds` and `watches` say only that a signed-in reader has a holding or a watched name, so Ask opens on
 * questions about what is there.
 */
export async function GET() {
  const status = getAiRuntimeStatus();
  const deploymentHasKey = status.hostedOpenAi || status.sharedGoogle;

  const freeAvailable = status.freePool === true;

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ hostedAvailable: deploymentHasKey, freeAvailable, authenticated: false });
  }

  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) {
    return NextResponse.json({ hostedAvailable: deploymentHasKey, freeAvailable, authenticated: false });
  }

  // Every signed-in account is included; `granted` only marks the owner's account (AI_INCLUDED_EMAILS).
  const { included, granted } = resolveHostedEntitlement(user);
  const [holds, watches] = await Promise.all([hasAny(supabase, 'portfolio_positions', user.id), hasAny(supabase, 'watchlist_items', user.id)]);

  return NextResponse.json({
    ...status,
    hostedAvailable: deploymentHasKey && included,
    freeAvailable,
    // Ask Lyra's mode in the switch file (src/lib/ai/ai-components.json): unless it is `paid`, the house
    // key never answers chat, so the open models lead whatever LYRA_OPEN_FIRST says.
    openFirst: openFirstEnabled() || componentMode('chat') !== 'paid',
    hostedKeyOnDeployment: deploymentHasKey,
    aiIncluded: included,
    granted,
    authenticated: true,
    holds,
    watches,
    breakers: providerBreakerStatus(),
  });
}

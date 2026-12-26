import { NextResponse } from 'next/server';
import { getAiRuntimeStatus, openFirstEnabled } from '@/lib/ai/credentials';
import { freeDaySpent } from '@/lib/ai/free-pool';
import { providerBreakerStatus } from '@/lib/ai/gateway';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { resolveHostedEntitlement } from '@/lib/ai/entitlement';
import { checkSignIn } from '@/lib/auth/sign-in-check';
import { componentMode } from '@/lib/ai/components';
import { getDashboardData } from '@/lib/data';
import { scoredNames } from '@/lib/solo-not-scored';

export const dynamic = 'force-dynamic';

type Client = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

/** Whether the reader watches any name. Left out when it could not be read: never a "no". */
async function watchesAny(supabase: Client, userId: string): Promise<boolean | undefined> {
  try {
    const { count, error } = await supabase.from('watchlist_items').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('is_active', true);
    return error || count === null ? undefined : count > 0;
  } catch {
    return undefined;
  }
}

const SCAN_WAIT_MS = 4_000;

interface FiguresLeft {
  /** The names the scan has figures for now. Left out when that could not be read in time: then no name is offered. */
  scanned?: string[];
  /** One of them the signed-in reader watches, and whether they hold any of them. */
  watched?: string;
  holds?: boolean;
}

/**
 * What can still be asked for once the free answers are spent. It is the read the figures themselves are answered from,
 * so Ask never offers a name it would then have nothing to show for, such as a small company.
 */
async function figuresLeft(signedIn: boolean): Promise<FiguresLeft> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => { timer = setTimeout(() => done(null), SCAN_WAIT_MS); });
  try {
    const data = await Promise.race([getDashboardData(), late]);
    if (!data || data.unavailable || data.mode === 'demo') return {};
    const scanned = scoredNames(data.signals);
    // The example book of an account that is only looking around is not the reader's own.
    if (!signedIn || data.mode !== 'supabase' || data.lookAround) return { scanned };
    const has = ({ symbol }: { symbol: string }) => scanned.includes(symbol.toUpperCase());
    const watched = data.watchlist.find(has)?.symbol;
    return { scanned, ...(watched ? { watched } : {}), holds: data.portfolio.some(has) };
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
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
 * `account` is the caller's own id, so a conversation kept on the page is never shown to another account.
 *
 * Who would answer THIS caller is not reported here, because it depends on the provider they have
 * selected in the browser (the house may hold a key for one provider and not the other). The UI
 * works it out from these facts with whoAnswers() in src/lib/ai/who-answers.ts.
 *
 * `freeUsedUp` is there only when the day's free answers, one count shared by everyone, are known to be spent and nobody
 * else would answer: Ask says so before anything is typed.
 *
 * `watches` says only that a signed-in reader has a watched name, so Ask opens on questions about what is there.
 */
export async function GET() {
  const status = getAiRuntimeStatus();
  const deploymentHasKey = status.hostedOpenAi || status.sharedGoogle;

  const freeAvailable = status.freePool === true;
  // Where the house key may answer chat, spent free answers are not the end of the day's answers.
  const spent = freeAvailable && componentMode('chat') !== 'paid' && (await freeDaySpent());
  const usedUp = async (signedIn = false) => (spent ? { freeUsedUp: true, ...(await figuresLeft(signedIn)) } : {});

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ hostedAvailable: deploymentHasKey, freeAvailable, ...(await usedUp()), authenticated: false });
  }

  const check = await checkSignIn(() => supabase.auth.getUser());
  // No answer is not "signed out": `authenticated` is left out, so Ask never tells an account holder to sign in.
  if (check.state === 'unknown') return NextResponse.json({ hostedAvailable: deploymentHasKey, freeAvailable, ...(await usedUp()) });
  if (check.state === 'nobody') {
    return NextResponse.json({ hostedAvailable: deploymentHasKey, freeAvailable, ...(await usedUp()), authenticated: false });
  }

  const { user } = check;
  // Every signed-in account is included; `granted` only marks the owner's account (AI_INCLUDED_EMAILS).
  const { included, granted } = resolveHostedEntitlement(user);
  const watches = await watchesAny(supabase, user.id);

  return NextResponse.json({
    ...status,
    hostedAvailable: deploymentHasKey && included,
    freeAvailable,
    // Ask Lyra's mode in the switch file (src/lib/ai/ai-components.json): unless it is `paid`, the house
    // key never answers chat, so the open models lead whatever LYRA_OPEN_FIRST says.
    openFirst: openFirstEnabled() || componentMode('chat') !== 'paid',
    hostedKeyOnDeployment: deploymentHasKey,
    aiIncluded: included,
    account: user.id,
    granted,
    authenticated: true,
    watches,
    ...(await usedUp(true)),
    breakers: providerBreakerStatus(),
  });
}

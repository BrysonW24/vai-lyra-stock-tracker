import { AppShell } from '@/components/AppShell';
import { DataUnavailable } from '@/components/DataUnavailable';
import { Notice } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { IdeaMessage, NoMessagesYet, PastMessages, PlainMessage } from '@/components/goal/GoalMessage';
import { LoopTry } from '@/components/loop/LoopTry';
import { CircleStore } from '@/lib/circle/store';
import { getDashboardData } from '@/lib/data';
import { getsGoalMessages } from '@/lib/goal-messages/owner';
import { closesReader, readKeptMessages, readPictures } from '@/lib/goal-messages/read';
import { becameOf } from '@/lib/goal-messages/since';
import { dayLabel } from '@/lib/local-day';
import { createSupabaseServerClient, createSupabaseServiceClient } from '@/lib/supabase/server';

export const metadata = { title: 'Goal message' };
export const dynamic = 'force-dynamic';

/**
 * The reader's own past goal messages and what became of each idea (goal-message-b-v3.html, frames 2 and 2b). It opens
 * the newest, or the one of `?day=`. Open only to the accounts the message goes to. It reads what is already kept:
 * nothing is saved, and nothing is sent.
 */
export default async function GoalMessagePage({ searchParams }: { searchParams?: Promise<{ day?: string }> }) {
  const [data, params, client] = await Promise.all([getDashboardData(), searchParams, createSupabaseServerClient().catch(() => null)]);
  const user = client ? ((await client.auth.getUser().catch(() => null))?.data.user ?? null) : null;
  const mine = client !== null && user !== null && data.mode === 'supabase' && data.lookAround !== true;
  // Null when it could not be told whose messages these are, which opens nothing.
  const open = mine ? await getsGoalMessages({ client: createSupabaseServiceClient(), ownerIds: () => new CircleStore().ownerIds() }, user.id).catch(() => null) : false;
  const kept = mine && open ? await readKeptMessages(client, user.id).catch(() => null) : null;
  const message = kept?.find(({ day }) => day === params?.day) ?? kept?.[0] ?? null;

  const closes = closesReader();
  const [pictures, past] = await Promise.all([
    client && message?.said.kind === 'idea' ? readPictures(client, message.said.idea, message.day, closes) : null,
    Promise.all(
      (kept ?? []).filter((other) => other !== message).map(async (other) => ({
        message: other,
        ...(other.said.kind === 'idea' ? { became: becameOf(await closes(other.said.idea.symbol), other.said.idea.closeOn) } : {}),
      })),
    ),
  ]);

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[16px] pb-28 text-ink lg:max-w-[1160px] xl:pb-6">
        <PageHeader title="Goal message" sub={message ? dayLabel(message.day) : undefined} backHref="/goal" />
        {!mine ? (
          <Notice headline="Sign in to see your goal messages." link={{ label: 'Sign in', href: '/auth/login' }} />
        ) : open === false ? (
          <Notice headline="This page is not open to your account yet." lines={['Your goal and everything on its page work as before.']} link={{ label: 'Your goal', href: '/goal' }} />
        ) : !kept ? (
          <DataUnavailable what="your goal messages" />
        ) : !message ? (
          <NoMessagesYet />
        ) : (
          <>
            {message.said.kind === 'idea' && pictures ? (
              <IdeaMessage idea={message.said.idea} pictures={pictures} action={(symbol) => <LoopTry symbol={symbol} />} />
            ) : message.said.kind !== 'idea' ? (
              <PlainMessage kind={message.said.kind} lines={message.said.lines} />
            ) : null}
            <PastMessages rows={past} />
          </>
        )}
      </div>
    </AppShell>
  );
}

'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { SentMessage } from '@/lib/messaging/centre';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { howItWorks } from '@/lib/how-it-works-links';
import { PageHeader } from '@/components/ScreenKitForms';
import { Action, EmptyState, ICON, ListCard, Notice, PlainRow, Tag } from '@/components/ScreenKit';
import { SettingsLoading } from '@/components/account/SettingsLoading';
import { ChannelLogo } from '@/components/notifications/ChannelLogo';

type Loaded = { status: 'ready'; signedIn: boolean; messages: SentMessage[] } | { status: 'unavailable' } | null;

async function read(accounts: boolean): Promise<Loaded> {
  if (!accounts) return { status: 'ready', signedIn: false, messages: [] };
  try {
    const response = await fetch('/api/messages', { cache: 'no-store' });
    const body = (await response.json()) as { ok?: boolean; demo?: boolean; messages?: SentMessage[] };
    if (response.status === 401 || body.demo) return { status: 'ready', signedIn: false, messages: [] };
    if (!response.ok || !body.ok || !body.messages) return { status: 'unavailable' };
    return { status: 'ready', signedIn: true, messages: body.messages };
  } catch {
    return { status: 'unavailable' };
  }
}

function groupByDay(rows: SentMessage[]) {
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const groups = new Map<string, SentMessage[]>();
  for (const row of rows) {
    const time = new Date(row.at);
    const label = time.toDateString() === now.toDateString() ? 'Today'
      : time.toDateString() === yesterday.toDateString() ? 'Yesterday'
      : time.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const group = groups.get(label) ?? [];
    group.push(row);
    groups.set(label, group);
  }
  return [...groups];
}

const channelNames: Record<string, string> = { telegram: 'Telegram', slack: 'Slack', whatsapp: 'WhatsApp' };

function outcomeLine(message: SentMessage): string {
  if (message.outcome === 'waiting') return 'Not sent yet - waiting for quiet hours or your hourly limit';
  const via = message.channels.map((channel) => channelNames[channel] ?? channel).join(', ');
  if (message.outcome === 'failed') return `Could not be delivered by ${via}`;
  return `Sent by ${via}${message.opened ? ' - opened' : ''}`;
}

/** The row's tag: the first word of the recorded reason, a rule, a schedule, or a test you asked for. */
/** The reason's first words as a tag. Anything else (centre.ts falls back to "a Lyra alert") gets none. */
function reasonTag(why: string): string | null {
  // Why it was sent, not how it went: "Scheduled" beside "Sent by Telegram" read as a status.
  if (why.startsWith('schedule')) return 'On a schedule';
  if (why.startsWith('rule')) return 'From a rule';
  if (why.startsWith('you asked')) return 'Test';
  return null;
}

/** One message: title, time, channel and how it went, with the reason as a tag. It opens to the message and why. */
function MessageRow({ message }: { message: SentMessage }) {
  const tag = reasonTag(message.why);
  return (
    <li className="border-b border-line last:border-b-0">
      <details className="group">
        <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 py-2 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="block break-words text-body font-semibold text-ink">{message.title}</span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3">
              <time dateTime={message.at}>{new Date(message.at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}</time>
              {message.channels.map((c) => (c === 'telegram' || c === 'slack' || c === 'whatsapp') && <ChannelLogo key={c} channel={c} size={16} />)}
              <span className={message.outcome === 'failed' ? 'text-negative' : ''}>{outcomeLine(message)}</span>
            </span>
          </span>
          {tag && <Tag>{tag}</Tag>}
          <ChevronDown aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3 transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-2 break-words pb-3 text-sub text-ink-2">
          <p className="whitespace-pre-line text-body text-ink">{message.body}</p>
          <p>Why: {message.why}.</p>
          {message.detail && <p>{message.detail}</p>}
        </div>
      </details>
    </li>
  );
}

export function MessageCentre() {
  const accounts = isSupabaseConfigured();
  const [loaded, setLoaded] = useState<Loaded>(null);
  const load = useCallback(async () => setLoaded(await read(accounts)), [accounts]);

  useEffect(() => {
    void load();
  }, [load]);

  const why = (
    <Link href={howItWorks('sent')} className="inline-flex min-h-11 items-center text-sub font-medium text-blue-info hover:underline">
      Why you get a message
    </Link>
  );

  return (
    <div className="mx-auto max-w-xl space-y-3">
      <PageHeader backHref="/account" title="Messages" />

      {loaded === null && <SettingsLoading rows={3} label="Loading your messages" />}

      {loaded?.status === 'unavailable' && (
        <div className="space-y-2">
          <Notice kind="trouble" headline="Messages: data unavailable" />
          <Action quiet onClick={() => void load()}>
            Try again
          </Action>
        </div>
      )}

      {loaded?.status === 'ready' && loaded.messages.length === 0 && (
        <section className="terminal-panel rounded-panel">
          <EmptyState
            line="No messages recorded yet"
            second={loaded.signedIn ? 'Your account alerts and summaries will appear here.' : accounts ? 'Sign in to see your account messages.' : 'This device has no account inbox.'}
            action={
              <Action quiet href={loaded.signedIn ? '/account/notifications' : accounts ? '/auth/login' : '/telegram'}>
                {loaded.signedIn ? 'Manage alerts' : accounts ? 'Sign in' : 'Explore Telegram'}
              </Action>
            }
          />
        </section>
      )}

      {loaded?.status === 'ready' &&
        groupByDay(loaded.messages).map(([day, messages]) => (
          <ListCard title={day} key={day}>
            {messages.map((message) => (
              <MessageRow key={message.id} message={message} />
            ))}
          </ListCard>
        ))}

      {loaded?.status === 'ready' && loaded.signedIn && (
        <>
          <ListCard label="Message settings">
            <PlainRow name="Change what Lyra sends" href="/account/notifications" chevron />
            <PlainRow name="Quiet hours" href="/account/schedule" chevron />
          </ListCard>
          <div className="px-1 text-xs text-ink-3">
            <p>Last 100 account messages.</p>
            <p>Direct Telegram deliveries stay in your chat.</p>
            <p>The morning guide and the evening briefing go straight to Telegram and are not listed here.</p>
          </div>
        </>
      )}

      {loaded?.status === 'ready' && <div className="px-1">{why}</div>}
    </div>
  );
}

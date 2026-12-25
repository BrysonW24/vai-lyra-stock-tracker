'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { doubtLine, type SentMessage } from '@/lib/messaging/centre';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { howItWorks } from '@/lib/how-it-works-links';
import { PageHeader } from '@/components/ScreenKitForms';
import { Action, EmptyState, ListCard, Notice, SourceLine, Tag, TextAction } from '@/components/ScreenKit';
import { SettingsLoading } from '@/components/account/SettingsLoading';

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

const via = (message: SentMessage) => message.channels.map((channel) => channelNames[channel] ?? channel).join(', ');

/** Refused, or sent with no clear answer. */
const notConfirmed = (message: SentMessage) => message.outcome === 'failed' || message.outcome === 'unconfirmed';

/** How it went, in full, for the opened row. */
function outcomeLine(message: SentMessage): string {
  if (message.outcome === 'waiting') return 'Not sent yet - waiting for quiet hours or your hourly limit';
  if (message.outcome === 'failed') return `Could not be delivered by ${via(message)}`;
  if (message.outcome === 'unconfirmed') return doubtLine(message.doubt, via(message));
  return `Sent by ${via(message)}${message.opened ? ' - opened' : ''}`;
}

/** After the time on the row, as drawn: the channel ("8:12 am, Telegram"), "held", or that it failed. */
function rowLine(message: SentMessage): string {
  if (message.outcome === 'waiting') return ', held';
  if (message.outcome === 'failed') return ` \u00b7 Could not be delivered by ${via(message)}`;
  // As drawn (account-messages-delivery.html); the opened row says what the doubt is.
  if (message.outcome === 'unconfirmed') return message.doubt === 'no_reason' ? ' \u00b7 No record that it arrived' : ` \u00b7 May not have arrived on ${via(message)}`;
  return `, ${via(message)}`;
}

/** Why it came, as a tag. Anything centre.ts does not know (it falls back to "a Lyra alert") gets none. */
function reasonTag(why: string): string | null {
  if (why.startsWith('schedule')) return 'Scheduled';
  if (why.startsWith('you asked')) return 'Test';
  if (!why.startsWith('rule')) return null;
  if (/a level you set/.test(why)) return 'Your level';
  if (/you hold|holding/.test(why)) return 'You hold it';
  if (/you watch/.test(why)) return 'You watch it';
  return 'Your alerts';
}

/**
 * One message as account-messages.html draws it: title, then time and channel, with the reason as a
 * tag. It opens to the message, why it came, how it went and the two settings that change it.
 */
function MessageRow({ message }: { message: SentMessage }) {
  const tag = reasonTag(message.why);
  return (
    <li className="border-b border-line last:border-b-0">
      <details>
        <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 py-2 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="block break-words text-body font-semibold text-ink">{message.title}</span>
            <span className="mt-0.5 block text-xs text-ink-3">
              <time dateTime={message.at}>{new Date(message.at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '')}</time>
              {rowLine(message)}
            </span>
          </span>
          {tag && <Tag kind="muted">{tag}</Tag>}
        </summary>
        <div className="space-y-2 break-words pb-3 text-sub text-ink-2">
          <p className="whitespace-pre-line text-body text-ink">{message.body}</p>
          <p>Why: {message.why}.</p>
          {message.detail && <p>{message.detail}</p>}
          {/* Said once in the down colour, here and not on the row (account-messages-delivery.html). */}
          <p className={notConfirmed(message) ? 'font-semibold text-negative' : undefined}>{outcomeLine(message)}.</p>
          {message.notSentAgain && <p>It was not sent again.</p>}
          <p className="flex flex-wrap gap-x-4">
            {notConfirmed(message) && message.channels.includes('telegram') && <TextAction href="/telegram" label="Reconnect Telegram" />}
            <TextAction href="/account/notifications" label="Change what Lyra sends" />
            <TextAction href="/account/schedule" label="Quiet hours" />
          </p>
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

  const why = howItWorks('sent');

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
        <>
          <section className="terminal-panel rounded-panel">
            <EmptyState line="No messages yet" />
          </section>
          {/* The one button, for everyone: Notifications is where alerts start, signed in or not. */}
          <Action wide href="/account/notifications">
            Turn on alerts
          </Action>
          <p className="text-center text-xs leading-relaxed text-ink-3">
            <Link href={why} className="inline-flex min-h-11 items-center text-blue-info underline underline-offset-2 hover:text-ink">
              Why you get a message
            </Link>
          </p>
        </>
      )}

      {loaded?.status === 'ready' &&
        groupByDay(loaded.messages).map(([day, messages]) => (
          <ListCard title={day} titleLook="label" key={day}>
            {messages.map((message) => (
              <MessageRow key={message.id} message={message} />
            ))}
          </ListCard>
        ))}

      {loaded?.status === 'ready' && loaded.messages.length > 0 && (
        <div className="text-center">
          <SourceLine words="Last 100 account messages." href={why} linkLabel="Why you get a message" />
        </div>
      )}
    </div>
  );
}

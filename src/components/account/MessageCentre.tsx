'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { SentMessage } from '@/lib/messaging/centre';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { PageHeader } from '@/components/ScreenKitForms';
import { ListCard } from '@/components/ScreenKit';
import { ChannelLogo } from '@/components/notifications/ChannelLogo';

const panel = 'terminal-panel space-y-2 rounded-panel p-3';
const button = 'inline-flex min-h-11 items-center justify-center rounded-cell border px-3 text-sm font-semibold';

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

export function MessageCentre() {
  const accounts = isSupabaseConfigured();
  const [loaded, setLoaded] = useState<Loaded>(null);
  const load = useCallback(async () => setLoaded(await read(accounts)), [accounts]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-3">
      <PageHeader title="Messages" />

      {loaded === null && <p className="text-sm text-ink-2">Loading...</p>}

      {loaded?.status === 'unavailable' && (
        <section className={panel}>
          <p className="text-sm font-semibold text-ink-title">Messages: data unavailable</p>
          <button type="button" onClick={() => void load()} className={`${button} border-line-strong text-ink-title`}>
            Try again
          </button>
        </section>
      )}

      {loaded?.status === 'ready' && loaded.messages.length === 0 && (
        <section className={panel}>
          <p className="py-3 text-center text-xl font-semibold text-ink-title">No messages recorded yet</p>
          <p className="text-sm text-ink-2">
            {loaded.signedIn ? 'Your account alerts and summaries will appear here.' : accounts ? 'Sign in to see your account messages.' : 'This device has no account inbox.'}
          </p>
          <p className="text-center">
            <Link className={`${button} border-line text-blue-info`} href={loaded.signedIn ? '/account/notifications' : accounts ? '/auth/login' : '/telegram'}>
              {loaded.signedIn ? 'Manage alerts' : accounts ? 'Sign in' : 'Explore Telegram'}
            </Link>
          </p>
        </section>
      )}

      {loaded?.status === 'ready' && groupByDay(loaded.messages).map(([day, messages]) => (
        <ListCard title={day} key={day}>
          <ul className="divide-y divide-line">
            {messages.map((message) => (
              <li key={message.id} className="py-1">
                <details>
                  <summary className="min-h-11 cursor-pointer list-none py-2">
                    <span className="block break-words text-body font-semibold text-ink">{message.title}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-2 text-sub text-ink-2">
                      <time dateTime={message.at}>{new Date(message.at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}</time>
                      {message.channels.map((c) => (c === 'telegram' || c === 'slack' || c === 'whatsapp') &&
                        <ChannelLogo key={c} channel={c} size={18} />)}
                      <span className={message.outcome === 'failed' ? 'text-negative' : ''}>{outcomeLine(message)}</span>
                      <span className="ml-auto text-blue-info">Read message</span>
                    </span>
                  </summary>
                  <div className="space-y-2 break-words pb-3 text-sub text-ink-2">
                    <p className="whitespace-pre-line text-body text-ink">{message.body}</p>
                    <p>Why: {message.why}.</p>
                    {message.detail && <p>{message.detail}</p>}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </ListCard>
      ))}

      {loaded?.status === 'ready' && loaded.signedIn && (
        <section className={panel}>
          <p className="text-sm text-ink-2">
            Last 100 account messages. Direct Telegram deliveries stay in your chat.
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Link href="/account/notifications" className={`${button} border-line text-ink-2`}>
              Change what Lyra sends
            </Link>
            <Link href="/account/schedule" className={`${button} border-line text-ink-2`}>
              Quiet hours
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}

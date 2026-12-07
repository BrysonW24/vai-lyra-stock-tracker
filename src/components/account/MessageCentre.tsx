'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { SentMessage } from '@/lib/messaging/centre';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { pageTitleClass } from '@/lib/ui';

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

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

function outcomeLine(message: SentMessage): string {
  if (message.outcome === 'waiting') return 'Not sent yet - waiting for quiet hours or your hourly limit';
  const via = message.channels.join(', ');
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
      <header>
        <h1 className={pageTitleClass}>Messages</h1>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">What Lyra sent you, newest first, and why you got it.</p>
      </header>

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
          <p className="text-sm font-semibold text-ink-title">No messages recorded yet</p>
          <p className="text-sm text-ink-2">
            {loaded.signedIn ? 'When Lyra sends you something, it is listed here with the reason.' : 'Without an account Lyra sends no messages.'}
          </p>
        </section>
      )}

      {loaded?.status === 'ready' && loaded.messages.length > 0 && (
        <ul className="space-y-2">
          {loaded.messages.map((message) => (
            <li key={message.id} className={panel}>
              <p className="text-[11px] text-ink-3">{when(message.at)}</p>
              <h2 className="break-words text-sm font-semibold text-ink-title">{message.title}</h2>
              <p className="break-words text-sm text-ink">Why: {message.why}.</p>
              {message.detail && <p className="break-words text-sm text-ink-2">{message.detail}</p>}
              <p className={`text-sm ${message.outcome === 'failed' ? 'text-negative' : 'text-ink-3'}`}>{outcomeLine(message)}</p>
              <details>
                <summary className="flex min-h-[32px] cursor-pointer items-center text-sm font-semibold text-accent">Read message</summary>
                <p className="whitespace-pre-line break-words text-sm leading-relaxed text-ink-2">{message.body}</p>
              </details>
            </li>
          ))}
        </ul>
      )}

      {loaded?.status === 'ready' && loaded.signedIn && (
        <section className={panel}>
          <p className="text-sm text-ink-2">
            This lists alerts and summaries sent through your account, up to the last 100. Messages that scheduled jobs send straight to Telegram are not
            recorded here yet.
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

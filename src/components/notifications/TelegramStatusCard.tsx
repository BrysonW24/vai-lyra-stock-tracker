'use client';

import { useEffect, useState } from 'react';
import { dateWords } from '@/lib/date-words';
import { ChannelLogo } from '@/components/notifications/ChannelLogo';
import { Notice, Tag, TextAction } from '@/components/ScreenKit';
import { SettingsLoading } from '@/components/account/SettingsLoading';
import { doubtLine, lastTelegramFailure, type SentMessage } from '@/lib/messaging/centre';
import {
  READ_SAVE_ERROR,
  saveMarketReads,
  TelegramConnect,
  TelegramConnectedControls,
  verifiedDestination,
  type NotificationApiState,
} from './DeliveryChannels';

/** For a visitor with no session: the Start path needs no account, and Alerts sends them to sign in anyway. */
export function TelegramSignInLine() {
  return (
    <div className="mt-4 text-sm leading-5 text-ink-2">
      <p>Have a Lyra account?</p>
      <a href="/auth/login" className="inline-flex min-h-11 items-center font-medium text-blue-info underline underline-offset-4">
        Sign in to get alerts on your names
      </a>
    </div>
  );
}

function when(at: string): string {
  const words = dateWords(new Date(at));
  return words ? `${words.weekday}, ${words.day} ${words.month}, ${words.clock}` : 'a time that was not recorded';
}

type Status = 'loading' | 'signedOut' | 'failed' | 'ready' | 'solo';

/**
 * The reader's own Telegram connection at the top of /telegram, from the same read and the same card as
 * Notifications: Connect (with its 10-minute link and its waiting and run-out states), or connected with
 * the read switch, message times, Reconnect and STOP. When the newest message to Telegram was refused, it
 * says so from the rows Messages already shows. Nothing about delivery is decided here.
 */
export function TelegramStatusCard() {
  const [status, setStatus] = useState<Status>('loading');
  const [account, setAccount] = useState<NotificationApiState>({});
  const [failure, setFailure] = useState<SentMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const connected = status === 'ready' && !!verifiedDestination(account, 'telegram');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/notifications', { cache: 'no-store', signal: controller.signal }).then(async (res) => {
      const data = await res.json() as NotificationApiState;
      if (controller.signal.aborted) return;
      if (data.demo) {
        setStatus('solo');
        return;
      }
      if (res.status === 401) {
        setStatus('signedOut');
        return;
      }
      if (!res.ok || !data.ok || !data.preferences) throw new Error();
      setAccount(data);
      setStatus('ready');
    }).catch(() => { if (!controller.signal.aborted) setStatus('failed'); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!connected) {
      setFailure(null);
      return;
    }
    const controller = new AbortController();
    fetch('/api/messages', { cache: 'no-store', signal: controller.signal }).then(async (res) => {
      const data = await res.json() as { ok?: boolean; messages?: SentMessage[] };
      if (!controller.signal.aborted && res.ok && data.ok) setFailure(lastTelegramFailure(data.messages ?? []));
    }).catch(() => {
      // Messages could not be read: the card says nothing about a send it cannot see.
    });
    return () => controller.abort();
  }, [connected]);

  async function changeReads(on: boolean) {
    setBusy(true);
    setError(null);
    if (await saveMarketReads(on)) setAccount((current) => ({ ...current, marketReads: { on } }));
    else setError(READ_SAVE_ERROR);
    setBusy(false);
  }

  if (status === 'solo') return null;
  if (status === 'loading') return <div className="mt-4"><SettingsLoading rows={2} label="Loading your Telegram connection" /></div>;
  if (status === 'signedOut') return <TelegramSignInLine />;
  if (status === 'failed') {
    return <div className="mt-4"><Notice kind="trouble" headline="Your notification settings could not be loaded." lines={['Reload the page to try again.']} /></div>;
  }
  if (!connected) return <div className="mt-4"><TelegramConnect account={account} onPaired={setAccount} /></div>;
  return (
    <section aria-label="Your Telegram connection" className="terminal-panel mt-4 space-y-3 rounded-panel p-4">
      <div className="flex items-center gap-3">
        <ChannelLogo channel="telegram" />
        <h2 className="min-w-0 flex-1 text-body font-semibold text-ink">Telegram is connected.</h2>
        {failure ? <Tag kind="caution">{failure.outcome === 'failed' ? 'Not delivered' : 'Not confirmed'}</Tag> : <Tag kind="good">On</Tag>}
      </div>
      {failure?.outcome === 'unconfirmed' && (
        <Notice
          kind="caution"
          headline={`${doubtLine(failure.doubt, 'Telegram')}.`}
          lines={[`${failure.title}, ${when(failure.at)}.`, 'Open Telegram to see if it is there.']}
        />
      )}
      {failure?.outcome === 'failed' && (
        <Notice
          kind="caution"
          headline="Your last message did not reach Telegram."
          lines={[`${failure.title}, ${when(failure.at)}: could not be delivered by Telegram.`, 'If you blocked Lyra or deleted the chat, reconnect to start again.']}
        />
      )}
      <TelegramConnectedControls account={account} onReads={changeReads} onPaired={setAccount} disabled={busy} />
      {error && <p role="alert" className="text-sub text-negative-soft">{error}</p>}
      {failure && <TextAction href="/account/messages" label="See it in Messages" />}
    </section>
  );
}

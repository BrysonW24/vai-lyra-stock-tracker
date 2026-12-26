'use client';

import { ChannelLogo } from '@/components/notifications/ChannelLogo';
import { useEffect, useId, useRef, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { Action, IconTile, PlainRow, Tag } from '@/components/ScreenKit';
import { OfferCard } from '@/components/ScreenKitCards';
import { SwitchRow } from '@/components/ScreenKitForms';
import { saveNotificationPreferences } from '@/lib/notifications/preferences';
import { useIsNativeShell } from '@/lib/native/platform';
import type { MovesUsed } from '@/lib/notifications/moves-used';
import type { NotificationPreferences } from '@/lib/notifications/types';
import { getExistingPushSubscription, getPushSupportStatus, subscribeToPush, type PushSupportStatus } from '@/lib/push/client';

export type Channel = 'telegram' | 'whatsapp' | 'slack';
export type NotificationApiState = {
  ok?: boolean;
  preferences?: NotificationPreferences;
  telegramConnect?: boolean;
  voiceFirstName?: string;
  briefingsOnly?: boolean;
  marketReads?: { on: boolean } | null;
  /** Moves that have come up already, by ticker. Null or absent when that could not be read. */
  movesUsed?: MovesUsed | null;
  snoozedUntil?: string | null;
  channels?: Array<{ channel_type: Channel; destination: string | null; is_active?: boolean; is_verified?: boolean | null; verified_at?: string | null }>;
  push?: { activeSubscriptions: number; vapidPublicKey: string; configured: boolean };
  demo?: boolean;
};

export function savedChannel(data: NotificationApiState, channel: Channel) {
  return data.channels?.find((row) => row.channel_type === channel && row.destination && row.is_active !== false);
}

export function verifiedDestination(data: NotificationApiState, channel: Channel) {
  const row = savedChannel(data, channel);
  return row && row.is_verified !== false ? row.destination : null;
}

export const focusButton = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-focus';

/** A channel that cannot be enabled still explains why to a keyboard or screen reader user. */
export function WaitingButton({ label, reason, name }: { label: string; reason: string; name?: string }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <button type="button" aria-disabled="true" aria-label={name} aria-describedby={id}
        className={`w-full min-h-11 rounded-control border border-line-strong bg-well px-3 text-body text-ink-2 ${focusButton}`}>
        {label}
      </button>
      <p id={id} className="text-xs text-ink-2">{reason}</p>
    </div>
  );
}

export function telegramOfferLine(account: NotificationApiState) {
  if (account.marketReads?.on) return 'A morning and evening read, and alerts on your names';
  return account.preferences?.dailyDigest ? 'Alerts on your names, and a summary each morning' : 'Alerts on your names';
}

/** Turn the morning and evening read on or off. True only when the server saved it. */
export async function saveMarketReads(on: boolean): Promise<boolean> {
  try {
    const res = await fetch('/api/preferences', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ marketReads: { on } }),
    });
    return res.ok && (await res.json()).ok === true;
  } catch {
    return false;
  }
}

export const READ_SAVE_ERROR = 'Could not change your read - please try again.';

/**
 * What a connected Telegram chat can change: the morning and evening read (when it can be sent), message
 * times, reconnecting, and how to stop. One component for the Telegram sheet in Notifications and the
 * card on /telegram, so the two never say it differently.
 */
export function TelegramConnectedControls({
  account, onReads, onPaired, disabled = false,
}: {
  account: NotificationApiState;
  onReads: (on: boolean) => void;
  onPaired: (data: NotificationApiState) => void;
  disabled?: boolean;
}) {
  return (
    <>
      {/* Message times always shows (ruled 24 Dec); the read switch only once reads can be sent to this account. */}
      <ul>
        {!account.briefingsOnly && account.marketReads && (
          <SwitchRow name="Morning and evening read" checked={account.marketReads.on} onChange={onReads} disabled={disabled} />
        )}
        <PlainRow name="Message times" href="/account/schedule" chevron />
      </ul>
      <TelegramConnect account={account} onPaired={onPaired} reconnect disabled={disabled} />
      <p className="text-xs text-ink-3">You can also reply STOP in Telegram to disconnect.</p>
    </>
  );
}

type PairLink = { url: string; until: number };

/** Pairing is scoped to this button. Poll ONLY for a newly verified chat. An unrelated edit
 * (for instance, an unsaved change to the voice) must survive the background reads. */
export function TelegramConnect({
  account, onPaired, reconnect = false, disabled = false, compact = false, inSheet = false,
}: {
  account: NotificationApiState;
  onPaired: (data: NotificationApiState) => void;
  reconnect?: boolean;
  disabled?: boolean;
  compact?: boolean;
  inSheet?: boolean;
}) {
  const [link, setLink] = useState<PairLink | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const popup = useRef<Window | null>(null);
  const paired = useRef(onPaired);
  const prior = verifiedDestination(account, 'telegram');
  const priorVerification = savedChannel(account, 'telegram')?.verified_at;
  const available = account.telegramConnect !== false;
  useEffect(() => { paired.current = onPaired; }, [onPaired]);
  useEffect(() => () => {
    popup.current?.close();
    popup.current = null;
  }, []);

  useEffect(() => {
    if (!link) return;
    const abort = new AbortController();
    let checking = false;
    async function poll() {
      if (checking || abort.signal.aborted) return;
      checking = true;
      try {
        const res = await fetch('/api/notifications', { cache: 'no-store', signal: abort.signal });
        if (!res.ok) return;
        const data = await res.json() as NotificationApiState;
        const next = verifiedDestination(data, 'telegram');
        const verifiedAt = savedChannel(data, 'telegram')?.verified_at;
        if (!abort.signal.aborted && data.ok && next && (next !== prior || (verifiedAt && verifiedAt !== priorVerification))) {
          setLink(null);
          paired.current(data);
        }
      } catch {
        // A transient outage leaves the same link usable until its expiry.
      } finally {
        checking = false;
      }
    }
    const timer = window.setInterval(poll, 3000);
    const expiry = window.setTimeout(() => {
      abort.abort();
      setLink(null);
      setError('That 10-minute link has run out.');
    }, Math.max(0, link.until - Date.now()));
    window.addEventListener('focus', poll);
    return () => {
      abort.abort();
      window.clearInterval(timer);
      window.clearTimeout(expiry);
      window.removeEventListener('focus', poll);
    };
  }, [link, prior, priorVerification]);

  async function connect() {
    if (disabled || busy || !available) return;
    setBusy(true);
    setError('');
    // Open synchronously on the tap, not after the request. Some browsers block even that.
    try {
      popup.current = window.open('about:blank', '_blank');
      if (popup.current) popup.current.opener = null;
    } catch {
      popup.current?.close();
      popup.current = null;
    }
    try {
      const res = await fetch('/api/notifications/telegram/pair', { method: 'POST' });
      const data = await res.json() as { ok?: boolean; url?: string; expiresAt?: string };
      if (res.status === 429) {
        setError('Too many attempts - try again in a few minutes.');
        return;
      }
      if (res.status === 503) {
        setError('Telegram is unavailable here.');
        return;
      }
      if (!res.ok || !data.ok || !data.url || !/^https:\/\/t\.me\/\w+\?start=[\w-]+$/.test(data.url)) throw new Error();
      const deadline = Date.now() + 600_000;
      const until = data.expiresAt ? Math.min(Date.parse(data.expiresAt), deadline) : deadline;
      if (!Number.isFinite(until) || until <= Date.now()) throw new Error();
      setLink({ url: data.url, until });
      try {
        popup.current?.location.replace(data.url);
        popup.current = null; // Telegram now owns this window.
      } catch {
        // Keep the manual link below if automatic navigation failed.
      }
    } catch {
      setError('Could not open Telegram - please try again.');
    } finally {
      popup.current?.close();
      popup.current = null;
      setBusy(false);
    }
  }

  const label = reconnect ? 'Reconnect Telegram' : inSheet ? 'Connect' : 'Connect Telegram';
  const line = telegramOfferLine(account);
  const content = link ? (
    <div className="text-sub text-ink-2">
      <a href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-blue-info underline">Open Telegram and press Start</a>
      <p>Only confirm if you started this connection.</p>
      <p>This link lasts 10 minutes.</p>
    </div>
  ) : !available ? (
    <WaitingButton label={label} reason="Telegram is unavailable here." />
  ) : inSheet ? (
    <button type="button" className="inline-flex min-h-11 min-w-11 items-center text-sub font-medium text-blue-info"
      disabled={disabled || busy} onClick={connect}>{busy ? 'Opening…' : label}</button>
  ) : (
    <Action wide quiet={reconnect} disabled={disabled || busy} onClick={connect}>{busy ? 'Opening Telegram…' : label}</Action>
  );
  if (compact || reconnect) {
    return <>{content}{error && <p role="alert" className="text-sub text-negative-soft">{error}</p>}</>;
  }
  if (!link && available && !busy && !disabled) {
    return (
      <OfferCard icon={<ChannelLogo channel="telegram" />} title="Get Lyra on Telegram" line={line}
        action={{ label, onClick: connect }}
        under={error ? <span role="alert" className="text-negative-soft">{error}</span> : 'The link lasts 10 minutes.'} />
    );
  }
  return (
    <section className="terminal-panel space-y-3 rounded-panel p-4">
      <div className="flex items-center gap-3">
        <ChannelLogo channel="telegram" />
        <h2 className="min-w-0 flex-1 text-body font-semibold text-ink">{link ? 'Finish in Telegram' : 'Get Lyra on Telegram'}</h2>
        {/* The page is still checking for the confirm tap, every 3 seconds and on focus. */}
        {link && <Tag kind="caution">Waiting</Tag>}
      </div>
      {content}
      {error && <p role="alert" className="text-sub text-negative-soft">{error}</p>}
    </section>
  );
}

export function usePhonePush(account: NotificationApiState, active: boolean) {
  const native = useIsNativeShell();
  const [support, setSupport] = useState<PushSupportStatus | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [changed, setChanged] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saved = !!account.preferences?.pushEnabled && !!account.push?.activeSubscriptions;
  useEffect(() => {
    if (!active) return;
    let live = true;
    const status = getPushSupportStatus();
    setSupport(status);
    // Permission can be granted without an active subscription on this device.
    if (saved && status.permission === 'granted') {
      getExistingPushSubscription().then((sub) => {
        if (live) setEnabled(!!sub);
      }).catch(() => { if (live) setError('Could not check this phone.'); });
    }
    return () => { live = false; };
  }, [active, saved]);

  const why = native ? 'Phone alerts are not available in the app yet.'
    : support?.permission === 'denied' ? 'Allow alerts in your phone settings.'
    : support && !support.standalone && /iPhone|iPad|iPod/.test(navigator.userAgent) ? 'Add Lyra to your Home Screen, then open it there.'
    : !support?.supported ? 'This browser cannot receive push notifications.'
    : !account.push?.configured || !account.push.vapidPublicKey ? 'Push is not set up on this server yet.'
    : null;

  async function change(on: boolean) {
    if (!active || !support || busy || (on && why)) return;
    setBusy(true);
    setError('');
    try {
      const sub = on ? await subscribeToPush(account.push?.vapidPublicKey) : await getExistingPushSubscription();
      // Never issue an unsubscribe without an endpoint: that would disable other devices.
      if (!sub?.endpoint) throw new Error();
      const res = await fetch(on ? '/api/push/subscribe' : '/api/push/unsubscribe', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(on ? { subscription: sub.toJSON(), platform: support.standalone ? 'pwa' : 'browser' } : { endpoint: sub.endpoint }),
      });
      const result = await res.json();
      if (!res.ok || !result.ok) throw new Error();
      setEnabled(on);
      setChanged(on || !!result.otherDevices);
      saveNotificationPreferences({ pushEnabled: on || !!result.otherDevices });
      if (!on && !(await sub.unsubscribe())) setError('Alerts stopped but your browser kept the subscription.');
    } catch {
      setError('Could not change alerts on this phone - please try again.');
    } finally {
      setSupport(getPushSupportStatus());
      setBusy(false);
    }
  }
  return { enabled, accountEnabled: changed ?? !!account.preferences?.pushEnabled, why: enabled ? null : why, busy, error, change };
}

export function PhoneRow({ phone, disabled = false }: { phone: ReturnType<typeof usePhonePush>; disabled?: boolean }) {
  if (phone.why) {
    return (
      <li className="flex items-start gap-[12px] border-b border-line py-3 last:border-b-0">
        <IconTile icon={Smartphone} row />
        <div className="min-w-0 flex-1">
          <h3 className="mb-1 text-body font-medium text-ink">This phone</h3>
          <WaitingButton label="Enable push" reason={phone.why} />
        </div>
      </li>
    );
  }
  return (
    <>
      <SwitchRow icon={Smartphone} name="This phone" checked={phone.enabled} disabled={phone.busy || disabled} onChange={phone.change} />
      {phone.error && <li role="alert" className="py-2 text-sub text-negative-soft">{phone.error}</li>}
    </>
  );
}

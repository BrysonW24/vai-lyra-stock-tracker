'use client';

import { AlertModeChoice } from '@/components/notifications/AlertModeChoice';
import { saveAlertPrefsOnDevice, type AlertPrefs } from '@/lib/alert-prefs';
import {
  accountAlertsChoice,
  accountAlertsPatch,
  onlyImportantPatch,
  type AccountAlertsPatch,
  type AlertsChoice,
} from '@/lib/alerts-control';
import { deviceTimezone } from '@/lib/timezone';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, BellRing, Check, ExternalLink, Save, Smartphone, X } from 'lucide-react';
import { DEFAULT_NOTIFICATION_PREFERENCES, type NotificationPreferences } from '@/lib/notifications/types';
import {
  getExistingPushSubscription,
  getPushSupportStatus,
  subscribeToPush,
  unsubscribeFromPush,
  type PushSupportStatus,
} from '@/lib/push/client';
import { loadNotifications, saveNotifications, loadProfile } from '@/lib/account';
import { saveNotificationPreferences } from '@/lib/notifications/preferences';
import { buildSlackTextForEvent } from '@/lib/notifications/slack-templates';
import { VOICE_PRESETS } from '@/lib/notifications/voice';
import type { NotificationEvent, VoiceId } from '@/lib/notifications/types';
import { Toggle } from '@/components/Toggle';
import { useIsNativeShell } from '@/lib/native/platform';
import { SlackLogo } from '@/components/SlackLogo';
import { TelegramLogo } from '@/components/TelegramLogo';
import { CONNECT_UNAVAILABLE } from '@/lib/notifications/chat-proof';
import { WhatsAppLogo } from '@/components/WhatsAppLogo';
import { STRONG_SCORE, WATCH_SCORE } from '@/lib/score-bands';

type Channel = 'telegram' | 'whatsapp' | 'slack';
/** The channels a person types an address for. Telegram connects by link only. */
type TypedChannel = Exclude<Channel, 'telegram'>;

const CHANNEL_NAME: Record<Channel, string> = { telegram: 'Telegram', whatsapp: 'WhatsApp', slack: 'Slack' };
const CHANNEL_EMPTY_ERROR: Record<TypedChannel, string> = {
  whatsapp: 'Enter your WhatsApp number.',
  slack: 'Paste your Slack incoming-webhook URL.',
};

interface NotificationApiState {
  ok?: boolean;
  preferences?: NotificationPreferences;
  /** False when this deployment cannot confirm a Telegram chat. */
  telegramConnect?: boolean;
  /** Null or absent while the morning and evening read is not being sent. */
  marketReads?: { on: boolean } | null;
  /** When a running snooze ends, if there is one. */
  snoozedUntil?: string | null;
  channels?: Array<{ channel_type: Channel; destination: string | null; is_active?: boolean; is_verified?: boolean | null }>;
  push?: {
    activeSubscriptions: number;
    vapidPublicKey: string;
    configured: boolean;
  };
  error?: string;
  demo?: boolean;
}

interface ChannelVerification {
  status: 'sent' | 'demo_logged' | 'failed';
  verified: boolean;
  message: string;
  error?: string;
}

interface SaveChannelResponse {
  ok?: boolean;
  error?: string;
  verification?: ChannelVerification;
}

const inputClass =
  'min-h-11 w-full rounded border border-line-strong bg-panel px-2.5 py-1.5 font-mono text-[13px] text-ink-title outline-none transition focus:border-line-hair focus:ring-2 focus:ring-blue-focus/60';

const secondaryButton =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded border border-line-strong bg-panel px-3 py-1.5 font-mono text-xs text-ink-title transition hover:border-line-hair focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-focus disabled:opacity-40';

const successButton =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded border border-positive/40 bg-positive-tint px-3 py-1.5 font-mono text-xs text-positive transition hover:bg-positive/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-focus disabled:opacity-40';

const dangerButton =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded border border-negative/40 bg-negative/10 px-3 py-1.5 font-mono text-xs text-negative transition hover:bg-negative/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-focus disabled:opacity-40';

type PillTone = 'on' | 'off' | 'warn';

/** The ways this page can reach a reader, in the order it sets them up. */
const CHANNEL_NAMES = ['push', 'Telegram', 'WhatsApp', 'Slack'] as const;
/**
 * What an account gets a signed-out reader, in one sentence that promises only what the page does:
 * every channel is off until its switch is turned on.
 */
export const ACCOUNT_GETS_YOU = `With an account you can turn on alerts by ${CHANNEL_NAMES.slice(0, -1).join(', ')} or ${CHANNEL_NAMES[CHANNEL_NAMES.length - 1]}; each one stays off until you do.`;

function StatusPill({ on, label, tone }: { on: boolean; label: string; tone?: PillTone }) {
  // `tone` wins when set; otherwise derive the classic on/off from the boolean. `warn` (amber) is
  // for "a subscription exists on the account but NOT on this device" - a green tick there reads as
  // "already done" and hides the one tap that matters.
  const resolved: PillTone = tone ?? (on ? 'on' : 'off');
  const cls =
    resolved === 'on'
      ? 'border-positive/40 bg-positive-tint text-positive'
      : resolved === 'warn'
        ? 'border-accent-border bg-accent-tint text-accent'
        : 'border-line-strong bg-panel text-ink-3';
  const icon = resolved === 'on' ? <Check size={11} /> : resolved === 'warn' ? <AlertTriangle size={11} /> : <X size={11} />;
  return (
    <span className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-xs ${cls}`}>
      {icon} {label}
    </span>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line py-2 first:border-t-0">
      <span className="text-[13px] font-medium text-ink">{label}</span>
      <Toggle checked={checked} onChange={onChange} label={label} largeTarget />
    </div>
  );
}

/** Shape of the /api/push/test response this panel renders. */
interface NotificationTestResult {
  ok?: boolean;
  eventId?: string;
  deliveredChannels?: string[];
  suppressedChannels?: string[];
  errors?: string[];
  routeReason?: string;
}

/**
 * Deterministic sample event the voice wizard previews - never sent. It is worded as the scanner words a
 * real one (workers/stock_scanner: alert_engine.signal_alert_decision for the reason, main._route_signal_alert
 * for the title, main._signal_dispatch_body for the body), so the preview shows what an alert really says.
 */
const VOICE_PREVIEW_EVENT: NotificationEvent = {
  id: 'preview',
  type: 'signal_alert',
  userId: 'preview',
  triggerReason: 'New strong setup.',
  title: 'NVDA strong setup',
  body: 'Score 78/100 (+6), RSI 42, MACD hist -0.12, vol 2.4x',
  evidenceRefs: ['signal:NVDA', 'ohlcv:NVDA:1h'],
  relatedEntityType: 'symbol',
  relatedEntityId: 'NVDA',
  relevanceScore: 85,
  dedupeKey: 'preview',
  idempotencyKey: 'preview',
  createdAt: '2026-01-01T00:00:00.000Z',
};

/** Shortcode -> emoji, preview only - the wire format keeps shortcodes for Slack. */
const PREVIEW_EMOJI: Record<string, string> = {
  ':dart:': '🎯',
  ':point_right:': '👉',
  ':red_circle:': '🔴',
  ':rotating_light:': '🚨',
};

function previewVoiceText(voice: VoiceId, name?: string): string {
  let text = buildSlackTextForEvent(VOICE_PREVIEW_EVENT, { voice, name });
  for (const [code, emoji] of Object.entries(PREVIEW_EMOJI)) text = text.split(code).join(emoji);
  return text.replace(/[*_>`]/g, '').replace(/<([^|>]+)\|([^>]+)>/g, '$2');
}

function channelDestination(channels: NotificationApiState['channels'], channel: Channel): string {
  return channels?.find((item) => item.channel_type === channel && item.destination)?.destination || '';
}

/** A saved chat channel counts as verified unless the row explicitly says is_verified === false. */
function channelVerified(channels: NotificationApiState['channels'], channel: Channel): boolean {
  const row = channels?.find((item) => item.channel_type === channel && item.destination);
  return Boolean(row && row.is_verified !== false);
}

export function PushNotificationSetup() {
  const nativeShell = useIsNativeShell();
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [scoreDraft, setScoreDraft] = useState<string | null>(null);
  const invalidScore = scoreDraft !== null && (!/^\d+$/.test(scoreDraft) || Number(scoreDraft) > 100);
  const [support, setSupport] = useState<PushSupportStatus>({ supported: false, permission: 'unsupported', standalone: false });
  const [activePushCount, setActivePushCount] = useState(0);
  const [vapidPublicKey, setVapidPublicKey] = useState('');
  const [pushConfigured, setPushConfigured] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [telegramConnect, setTelegramConnect] = useState(false);
  const [marketReads, setMarketReads] = useState<boolean | null>(null);
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [slackWebhook, setSlackWebhook] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [snoozedUntil, setSnoozedUntil] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Signed out, nothing here can be saved: say so first and switch the controls off.
  const [signedOut, setSignedOut] = useState(false);
  // The controls stay off until the first load has answered: on a slow link a tap before then sent
  // a request with nobody signed in and printed its raw error. They come on when the settings (or,
  // on Solo, the demo answer) arrive, and stay off when the load fails, so defaults are never saved
  // over settings that could not be read.
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [testResult, setTestResult] = useState<NotificationTestResult | null>(null);
  const [telegramVerified, setTelegramVerified] = useState(false);
  // "Connect Telegram": the deep link the pair API minted; while it is set and the channel is not yet
  // verified, the component re-reads /api/notifications every few seconds until the bot's webhook
  // has written the chat id (the person pressed Start) - no chat ID typed, no code pasted.
  const [connectUrl, setConnectUrl] = useState<string | null>(null);
  const connectStartedAt = useRef(0);
  const [whatsappVerified, setWhatsappVerified] = useState(false);
  const [slackVerified, setSlackVerified] = useState(false);
  const [firstName, setFirstName] = useState<string | undefined>(undefined);
  const [channelNotice, setChannelNotice] = useState<{ channel: Channel; verified: boolean; message: string } | null>(null);
  // Defaults describe a new account, not this reader's saved settings. Until an account
  // response (or Solo's demo response) arrives, every preference switch must look off.
  const showPreferences = ready && !signedOut && !loadFailed;

  const pushEnabled = prefs.pushEnabled && activePushCount > 0;
  // Device-aware push state: the badge must reflect THIS device, not just that some subscription
  // exists on the account. Green only when this device has actually granted permission; amber when
  // a subscription exists elsewhere but this device has not been enabled yet.
  const pushOnThisDevice = support.permission === 'granted' && activePushCount > 0;
  const pushTone: PillTone = pushOnThisDevice
    ? 'on'
    : support.permission === 'denied' || activePushCount > 0
      ? 'warn'
      : 'off';
  const pushPillLabel = pushOnThisDevice
    ? 'Push on'
    : support.permission === 'denied'
      ? 'Push blocked here'
      : activePushCount > 0
        ? 'Not on this device'
        : 'Push off';
  const permissionLabel = useMemo(() => {
    if (!support.supported) return 'Unsupported';
    if (support.permission === 'granted') return 'Allowed';
    if (support.permission === 'denied') return 'Blocked';
    return 'Not asked';
  }, [support]);

  async function loadState() {
    setSupport(getPushSupportStatus());
    const localChannels = loadNotifications();
    setWhatsappPhone(localChannels.whatsappPhone || '');
    setSlackWebhook(localChannels.slackWebhook || '');
    setFirstName(loadProfile().displayName.trim().split(/\s+/)[0] || undefined);

    try {
      const response = await fetch('/api/notifications', { cache: 'no-store' });
      const data = (await response.json()) as NotificationApiState;
      if (response.status === 401) {
        setSignedOut(true);
        return;
      }
      if (!response.ok || data.ok === false) {
        if (data.demo) setReady(true);
        else {
          setLoadFailed(true);
          setError(data.error || 'Could not load notification settings.');
        }
        return;
      }
      setReady(true);
      setSettingsLoaded(true);
      setSnoozedUntil(data.snoozedUntil ?? null);
      if (data.preferences) {
        setPrefs(data.preferences);
        saveNotificationPreferences(data.preferences);
      }
      setActivePushCount(data.push?.activeSubscriptions || 0);
      setVapidPublicKey(data.push?.vapidPublicKey || '');
      setPushConfigured(Boolean(data.push?.configured));
      setTelegramConnect(data.telegramConnect !== false);
      setMarketReads(data.marketReads ? data.marketReads.on : null);
      setWhatsappPhone(channelDestination(data.channels, 'whatsapp') || localChannels.whatsappPhone || '');
      setSlackWebhook(channelDestination(data.channels, 'slack') || localChannels.slackWebhook || '');
      setTelegramVerified(channelVerified(data.channels, 'telegram'));
      setWhatsappVerified(channelVerified(data.channels, 'whatsapp'));
      setSlackVerified(channelVerified(data.channels, 'slack'));
    } catch {
      setLoadFailed(true);
      setError('Could not reach notification settings.');
    }
  }

  useEffect(() => {
    void loadState();
  }, []);

  /** Saved on its own: the switch shows what was kept, so a failed save puts it back. */
  async function saveMarketReads(on: boolean) {
    setMarketReads(on);
    const res = await fetch('/api/preferences', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ marketReads: { on } }) }).catch(() => null);
    const saved = res?.ok && ((await res.json().catch(() => null)) as { ok?: boolean } | null)?.ok === true;
    if (!saved) {
      setMarketReads(!on);
      setError('That could not be saved - try again in a minute.');
    }
  }

  useEffect(() => {
    if (!connectUrl) return;
    if (telegramVerified) {
      setConnectUrl(null);
      setChannelNotice({ channel: 'telegram', verified: true, message: 'Telegram connected - your messages will arrive in that chat.' });
      return;
    }
    const timer = setInterval(() => {
      if (Date.now() - connectStartedAt.current > 10 * 60_000) {
        clearInterval(timer);
        setConnectUrl(null);
        return;
      }
      void loadState();
    }, 3_000);
    return () => clearInterval(timer);
  }, [connectUrl, telegramVerified]);

  async function connectTelegram() {
    setBusy('telegram');
    setError(null);
    setChannelNotice(null);
    setConnectUrl(null);
    try {
      const response = await fetch('/api/notifications/telegram/pair', { method: 'POST' });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; url?: string; error?: string };
      if (!response.ok || !data.ok || !data.url) throw new Error(data.error || 'Could not start the Telegram connection.');
      connectStartedAt.current = Date.now();
      setConnectUrl(data.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the Telegram connection.');
    } finally {
      setBusy(null);
    }
  }

  function updatePrefs(patch: Partial<NotificationPreferences>) {
    setPrefs((current) => {
      const next = { ...current, ...patch };
      saveNotificationPreferences(next);
      return next;
    });
  }

  async function savePrefs(nextPrefs = prefs) {
    // Muted is written by the Alerts control at once, and what this screen loads says "muted"
    // during a timed snooze too. Sending that back would store an indefinite mute, so Save never sends it.
    nextPrefs = { ...nextPrefs };
    delete (nextPrefs as Partial<typeof nextPrefs>).muteAll;
    setBusy('prefs');
    setError(null);
    try {
      const response = await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        // The mode is left out: what is loaded for a reader who never chose is the default, and sending
        // it back would choose it for them and start single-stock alerts.
        body: JSON.stringify({ preferences: { ...nextPrefs, alertMode: undefined, timezone: deviceTimezone() } }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'Could not save alert preferences.');
      setNotice('Preferences saved.');
      setTimeout(() => setNotice(null), 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save alert preferences.');
    } finally {
      setBusy(null);
    }
  }

  /**
   * The Alerts control and its switch write the account at once (src/lib/alerts-control.ts). No
   * mutedUntil is ever sent: a running snooze stays. On and Quiet hours send muteAll false, which
   * ends a mute with no end time; the switch sends only the mode, so it never unmutes.
   */
  async function writeAlerts(patch: AccountAlertsPatch) {
    setBusy('prefs');
    setError(null);
    try {
      const response = await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferences: { ...patch, timezone: deviceTimezone() } }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'Could not save your alerts.');
      // Read again, as a snooze may have started since this screen loaded.
      const account = await fetch('/api/notifications', { cache: 'no-store' })
        .then((res) => res.json() as Promise<NotificationApiState>)
        .catch(() => null);
      const answered = account !== null && account.snoozedUntil !== undefined;
      const until = answered ? (account.snoozedUntil ?? null) : snoozedUntil;
      setSnoozedUntil(until);
      // Muted, or a snooze: what this screen loads as muteAll. The switch is off while muted, so
      // after any other write the only mute left is a running snooze.
      const muted = patch.alertMode === 'muted';
      const quiet = 'quietHoursEnabled' in patch ? { quietHoursEnabled: patch.quietHoursEnabled } : {};
      updatePrefs({ alertMode: patch.alertMode, perStockPings: !muted, muteAll: muted || until !== null, ...quiet });
      // The device follows the account's snooze; with no answer it keeps its own.
      const device: Partial<AlertPrefs> = { mode: patch.alertMode, ...quiet };
      saveAlertPrefsOnDevice(answered ? { ...device, mutedUntil: until ? Date.parse(until) : null } : device);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your alerts.');
    } finally {
      setBusy(null);
    }
  }

  async function enablePush() {
    setBusy('push-enable');
    setError(null);
    try {
      const subscription = await subscribeToPush(vapidPublicKey);
      const response = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: subscription.toJSON(),
          platform: support.standalone ? 'pwa' : 'browser',
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'Could not save push subscription.');
      const next = { ...prefs, pushEnabled: true };
      updatePrefs({ pushEnabled: true });
      await savePrefs(next);
      await loadState();
      setNotice('Push notifications enabled.');
      setTimeout(() => setNotice(null), 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not enable push notifications.');
    } finally {
      setBusy(null);
      setSupport(getPushSupportStatus());
    }
  }

  async function disablePush() {
    setBusy('push-disable');
    setError(null);
    try {
      const existing = await getExistingPushSubscription();
      await unsubscribeFromPush();
      const response = await fetch('/api/push/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: existing?.endpoint }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'Could not disable push subscription.');
      const next = { ...prefs, pushEnabled: false };
      updatePrefs({ pushEnabled: false });
      await savePrefs(next);
      await loadState();
      setNotice('Push notifications disabled.');
      setTimeout(() => setNotice(null), 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not disable push notifications.');
    } finally {
      setBusy(null);
      setSupport(getPushSupportStatus());
    }
  }

  async function sendTest() {
    setBusy('test');
    setError(null);
    setTestResult(null);
    setNotice(null);
    try {
      const response = await fetch('/api/push/test', { method: 'POST' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.errors?.[0] || data.error || 'Could not send test notification.');
      setTestResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send test notification.');
    } finally {
      setBusy(null);
    }
  }

  async function saveChannel(channel: TypedChannel) {
    const destinations: Record<TypedChannel, string> = {
      whatsapp: whatsappPhone.trim(),
      slack: slackWebhook.trim(),
    };
    const destination = destinations[channel];
    if (!destination) {
      setError(CHANNEL_EMPTY_ERROR[channel]);
      return;
    }
    setBusy(channel);
    setError(null);
    setChannelNotice(null);

    const current = loadNotifications();
    saveNotifications({
      ...current,
      whatsappPhone: channel === 'whatsapp' ? destination : current.whatsappPhone,
      slackWebhook: channel === 'slack' ? destination : current.slackWebhook,
    });

    try {
      const response = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelType: channel, destination }),
      });
      const data = (await response.json().catch(() => ({}))) as SaveChannelResponse;
      if (!response.ok || data.ok === false) throw new Error(data.error || `Could not save ${channel}.`);

      // The destination is only "on" once the first send actually reached it. Surface the real
      // outcome instead of an unconditional "saved" - a wrong chat id / number stays unverified
      // and will not silently black-hole alerts.
      const verification = data.verification;
      const verified = verification?.verified ?? false;
      if (verified) {
        updatePrefs(
          channel === 'slack' ? { slackEnabled: true } : { whatsappEnabled: true },
        );
      }
      await loadState();
      setChannelNotice({
        channel,
        verified,
        message:
          verification?.message ??
          (verified ? `${CHANNEL_NAME[channel]} verified.` : `${CHANNEL_NAME[channel]} saved but not verified yet.`),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not save ${channel}.`);
    } finally {
      setBusy(null);
    }
  }

  // Buttons that wait on something say what, in words tied to them (row 583).
  const enableWhy = !support.supported
    ? 'This browser cannot receive push notifications.'
    : !vapidPublicKey
      ? 'Push is not set up on this server yet, so it cannot be turned on here.'
      : null;
  const testWhy = pushEnabled ? null : 'Turn on push on this device first, then send a test.';
  const telegramWhy = settingsLoaded && !telegramConnect;

  return (
    <div className="space-y-4">
      {signedOut && (
        <div role="status" className="rounded-cell border border-accent-border bg-accent-tint p-3">
          <p className="text-sm font-semibold text-ink">Sign in to set up notifications.</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">{ACCOUNT_GETS_YOU}</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">The settings below are switched off until you do. Nothing on this page is saved or sent while you are signed out.</p>
          <Link prefetch={false} href="/auth/login" className="mt-2 inline-flex min-h-11 items-center rounded-cell border border-line-strong bg-panel px-4 text-sm font-semibold text-ink-title transition hover:border-accent hover:text-accent">
            Sign in
          </Link>
        </div>
      )}
      {loadFailed && !signedOut && (
        <div role="alert" className="rounded-cell border border-negative/40 bg-negative/10 p-3">
          <p className="text-sm font-semibold text-ink">Your notification settings could not be loaded.</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">The settings below are switched off so nothing is saved over them. Reload the page to try again.</p>
        </div>
      )}
      {/* Dimmed only when the settings cannot be used at all; a load in progress is not dimmed, so the page does not flash. */}
      <fieldset disabled={!showPreferences} aria-label="Notification settings" className={`m-0 min-w-0 space-y-4 border-0 p-0 ${signedOut || loadFailed ? 'opacity-60' : ''}`}>
      {/* The pills are the reader's own state, so they show only once it has been read. */}
      {ready && (
      <div data-pills className="flex flex-wrap gap-1.5">
        <StatusPill on={pushTone === 'on'} tone={pushTone} label={pushPillLabel} />
        <StatusPill
          on={prefs.telegramEnabled && telegramVerified}
          label={`Telegram ${prefs.telegramEnabled && telegramVerified ? 'on' : 'off'}`}
        />
        <StatusPill
          on={prefs.whatsappEnabled && whatsappVerified}
          label={whatsappPhone && !whatsappVerified ? 'WhatsApp unverified' : `WhatsApp ${prefs.whatsappEnabled && whatsappVerified ? 'on' : 'off'}`}
        />
        <StatusPill
          on={prefs.slackEnabled && slackVerified}
          label={slackWebhook && !slackVerified ? 'Slack unverified' : `Slack ${prefs.slackEnabled && slackVerified ? 'on' : 'off'}`}
        />
      </div>
      )}

      {settingsLoaded && (
        <AlertModeChoice
          choice={accountAlertsChoice(prefs, snoozedUntil)}
          important={prefs.alertMode === 'quiet'}
          snoozedUntil={snoozedUntil}
          busy={busy !== null}
          onChoose={(choice: AlertsChoice) => void writeAlerts(accountAlertsPatch(choice, prefs))}
          onImportant={(on) => void writeAlerts(onlyImportantPatch(on))}
        />
      )}

      <section className="space-y-2 border-t border-line pt-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-ink-3">
              <Smartphone size={13} /> iPhone Push
            </p>
            <p className="mt-1 text-xs leading-snug text-ink-dim">
              Permission: {permissionLabel}. Active devices: {activePushCount}.
            </p>
          </div>
          <StatusPill
            on={support.standalone}
            label={support.standalone ? 'Home Screen' : nativeShell ? 'Lyra app' : 'Browser'}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {support.permission !== 'granted' ? (
            <button
              type="button"
              onClick={() => {
                if (!enableWhy) void enablePush();
              }}
              disabled={busy !== null}
              aria-disabled={enableWhy !== null}
              aria-describedby={enableWhy ? 'push-enable-why' : undefined}
              className={`${successButton} aria-disabled:opacity-40`}
            >
              <BellRing size={13} /> {busy === 'push-enable' ? 'Enabling...' : activePushCount > 0 ? 'Enable on this device' : 'Enable push'}
            </button>
          ) : (
            <button type="button" onClick={disablePush} disabled={busy !== null} className={dangerButton}>
              <X size={13} /> {busy === 'push-disable' ? 'Disabling...' : 'Disable push'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!testWhy) void sendTest();
            }}
            disabled={busy !== null}
            aria-disabled={testWhy !== null}
            aria-describedby={testWhy ? 'push-test-why' : undefined}
            className={`${secondaryButton} aria-disabled:opacity-40`}
          >
            <BellRing size={13} /> {busy === 'test' ? 'Sending...' : 'Send test'}
          </button>
        </div>
        {support.permission !== 'granted' && enableWhy && (
          <p id="push-enable-why" className="text-xs leading-snug text-ink-3">
            {enableWhy}
          </p>
        )}
        {testWhy && (
          <p id="push-test-why" className="text-xs leading-snug text-ink-3">
            {testWhy}
          </p>
        )}

        {testResult && (
          <div className="mt-2 rounded-md border border-line-strong bg-panel p-3 text-[12px]">
            {testResult.deliveredChannels?.includes('push') ? (
              <p className="font-semibold text-positive mb-1">✓ Test push sent</p>
            ) : (
              <p className="font-semibold text-accent mb-1">
                {testResult.suppressedChannels?.includes('push') ? 'Test logged but suppressed' : 'Push not delivered'}
              </p>
            )}
            
            {testResult.errors && testResult.errors.length > 0 && (
              <p className="text-negative mt-1 break-all font-mono text-xs">Error: {testResult.errors.join(', ')}</p>
            )}
            {testResult.routeReason && (
              <p className="text-ink-3 mt-1 text-xs">Reason: {testResult.routeReason}</p>
            )}
            
            <div className="mt-2 border-t border-line pt-2 font-mono text-xs text-ink-dim">
              <p>eventId: {testResult.eventId || 'none'}</p>
              <p>route: {testResult.routeReason === 'forced instant' ? 'force instant' : testResult.routeReason || 'default'}</p>
              <p>channels: {testResult.deliveredChannels?.length ? testResult.deliveredChannels.join(', ') : 'none'}</p>
              <p>delivery: {testResult.deliveredChannels?.includes('push') ? 'sent' : testResult.errors?.length ? 'failed' : testResult.suppressedChannels?.includes('push') ? 'suppressed' : 'logged'}</p>
            </div>
          </div>
        )}

        {settingsLoaded && !pushConfigured && (
          <p className="text-xs leading-snug text-accent">VAPID keys are not configured in this environment.</p>
        )}
        {!support.standalone && !nativeShell && (
          <p className="text-xs leading-snug text-ink-dim">
            On iPhone, open Lyra from the Home Screen before enabling push.
          </p>
        )}
        {nativeShell && (
          <p className="text-xs leading-snug text-ink-dim">
            In-app push is coming to the Lyra app - Telegram, Slack, and WhatsApp alerts work today.
          </p>
        )}
      </section>

      <section className="grid gap-2 border-t border-line pt-3 md:grid-cols-2">
        <div>
          <p className="mb-1 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-ink-3">
            <TelegramLogo size={12} /> Telegram
          </p>
          {/* One tap, no chat ID: the pair API mints a deep link, Telegram sends /start from the
              person's own chat and the webhook writes the channel. */}
          <button
            type="button"
            onClick={() => {
              if (telegramConnect) void connectTelegram();
            }}
            disabled={busy !== null || !settingsLoaded}
            aria-disabled={!telegramConnect}
            aria-describedby={telegramWhy ? 'telegram-connect-why' : undefined}
            className={`${secondaryButton} w-full justify-center gap-1.5 aria-disabled:opacity-40`}
          >
            <TelegramLogo size={14} /> {telegramVerified ? 'Reconnect Telegram' : 'Connect Telegram'}
          </button>
          {telegramWhy && <p id="telegram-connect-why" className="mt-1.5 text-xs leading-snug text-accent max-md:text-xs">{CONNECT_UNAVAILABLE}</p>}
          {connectUrl && !telegramVerified && (
            <a
              href={connectUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1.5 inline-flex min-h-11 items-center gap-1 font-mono text-xs text-blue-info hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-focus"
            >
              Open Telegram and press Start - this page updates by itself <ExternalLink size={11} />
            </a>
          )}
          {telegramVerified && marketReads !== null && <ToggleRow label="Morning and evening read" checked={marketReads} onChange={(on) => void saveMarketReads(on)} />}
        </div>

        <div>
          <label className="mb-1 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-ink-3" htmlFor="wa-phone">
            <WhatsAppLogo size={12} /> WhatsApp number
          </label>
          <div className="flex gap-2">
            <input id="wa-phone" inputMode="tel" className={inputClass} value={whatsappPhone} placeholder="+61 400 000 000" onChange={(event) => setWhatsappPhone(event.target.value)} />
            <button type="button" onClick={() => saveChannel('whatsapp')} disabled={busy !== null} className={secondaryButton} aria-label="Save WhatsApp number">
              <WhatsAppLogo size={14} />
            </button>
          </div>
        </div>

        <div>
          <label className="mb-1 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-ink-3" htmlFor="slack-webhook">
            <SlackLogo size={12} /> Slack webhook
          </label>
          <div className="flex gap-2">
            <input
              id="slack-webhook"
              type="password"
              autoComplete="off"
              className={inputClass}
              value={slackWebhook}
              placeholder="https://hooks.slack.com/services/..."
              onChange={(event) => setSlackWebhook(event.target.value.trim())}
            />
            <button type="button" onClick={() => saveChannel('slack')} disabled={busy !== null} className={secondaryButton} aria-label="Save Slack webhook">
              <SlackLogo size={13} />
            </button>
          </div>
          <a href="https://api.slack.com/messaging/webhooks" target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-11 items-center gap-1 text-xs text-blue-info hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-focus">
            Create a webhook <ExternalLink size={11} />
          </a>
        </div>

        {channelNotice && (
          <div
            className={`md:col-span-2 rounded border px-3 py-2 font-mono text-xs leading-snug ${
              channelNotice.verified
                ? 'border-positive/40 bg-positive-tint text-positive'
                : 'border-accent-border bg-accent-tint text-accent'
            }`}
          >
            {channelNotice.verified ? <Check size={11} className="mr-1 inline" /> : <X size={11} className="mr-1 inline" />}
            {channelNotice.message}
          </div>
        )}
        {!channelNotice && whatsappPhone && !whatsappVerified && (
          <p className="md:col-span-2 font-mono text-xs text-accent">
            WhatsApp needs verification - we have not confirmed a message can reach this number yet.
          </p>
        )}
        {!channelNotice && slackWebhook && !slackVerified && (
          <p className="md:col-span-2 font-mono text-xs text-accent">
            Slack needs verification - save the webhook so we can confirm a message reaches your channel.
          </p>
        )}
      </section>

      <section className="space-y-2 border-t border-line pt-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-3">Agent personality</p>
          <p className="mt-1 text-xs leading-snug text-ink-dim">
            How Lyra words its alerts to you. The numbers never change - only the framing. Pick one and check the preview.
          </p>
        </div>
        <div className="grid gap-2 md:grid-cols-2">
          {VOICE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => updatePrefs({ voice: preset.id })}
              className={`min-h-11 rounded-md border p-2.5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-focus ${
                prefs.voice === preset.id
                  ? 'border-positive/40 bg-positive-tint'
                  : 'border-line-strong bg-panel hover:border-line-hair'
              }`}
            >
              <span className={`block text-[12px] font-semibold ${prefs.voice === preset.id ? 'text-positive' : 'text-ink-title'}`}>
                {preset.name}
              </span>
              <span className="mt-0.5 block text-xs leading-snug text-ink-dim">{preset.tagline}</span>
            </button>
          ))}
        </div>
        <div className="rounded-md border border-line-strong bg-panel p-3">
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-ink-dim">Preview - a sample alert in this personality</p>
          <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-ink-title">
            {previewVoiceText(prefs.voice, firstName)}
          </pre>
        </div>
        <p className="text-xs leading-snug text-ink-dim">
          Personalities are pre-written templates - deterministic, instant, and they can never invent a number. An AI-written
          personality (BYOK, fabrication-guarded) is on the roadmap.
        </p>
      </section>

      <section className="space-y-3 border-t border-line pt-3">
        <div className="grid gap-3 md:grid-cols-[1fr_150px]">
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-ink-3" htmlFor="score-floor">
              Minimum signal score
            </label>
            <input
              id="score-floor"
              type="range"
              min="0"
              max="100"
              step="5"
              value={prefs.minRelevanceScore}
              onChange={(event) => {
                setScoreDraft(null);
                updatePrefs({ minRelevanceScore: Number(event.target.value) });
              }}
              className="min-h-11 w-full accent-blue-focus focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-focus"
              aria-describedby="score-floor-help"
            />
            <p id="score-floor-help" className="mt-1 text-xs leading-snug text-ink-3">
              What the score means: {WATCH_SCORE} and above is a setup that is forming, {STRONG_SCORE} and above is a strong one. Lower this to hear about more, raise it to hear about fewer.
            </p>
          </div>
          <div>
            <input
              type="text"
              inputMode="numeric"
              value={scoreDraft ?? String(prefs.minRelevanceScore)}
              onChange={(event) => {
                const draft = event.target.value;
                setScoreDraft(draft);
                if (/^\d+$/.test(draft) && Number(draft) <= 100) {
                  updatePrefs({ minRelevanceScore: Number(draft) });
                }
              }}
              className={inputClass}
              aria-label="Minimum signal score"
              aria-invalid={invalidScore || undefined}
              aria-describedby={invalidScore ? 'score-floor-error' : 'score-floor-help'}
            />
            {invalidScore && (
              <p id="score-floor-error" role="alert" className="mt-1 text-xs leading-snug text-negative">
                Enter a whole number from 0 to 100. Still using {prefs.minRelevanceScore}.
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-2 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-ink-3" htmlFor="quiet-start">
              Quiet start
            </label>
            <input id="quiet-start" type="time" value={prefs.quietStart} onChange={(event) => updatePrefs({ quietStart: event.target.value })} className={inputClass} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-ink-3" htmlFor="quiet-end">
              Quiet end
            </label>
            <input id="quiet-end" type="time" value={prefs.quietEnd} onChange={(event) => updatePrefs({ quietEnd: event.target.value })} className={inputClass} />
          </div>
        </div>
        
        <div className="flex">
          <button type="button" onClick={() => savePrefs()} disabled={busy !== null || invalidScore} className={secondaryButton}>
            <Save size={13} /> {busy === 'prefs' ? 'Saving...' : 'Save preferences'}
          </button>
        </div>

        <div className="space-y-4 my-4">
          {/* Portfolio Card */}
          <div className="rounded-md border border-line border-l-4 border-l-accent bg-panel/50 p-3">
            <h3 className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-accent mb-2">
              <span>💼</span> Portfolio-Driven Alerts
            </h3>
            <p className="text-xs text-ink-3 mb-3 leading-relaxed">
              Triggers for risk events, price movements, and news updates related to stocks in your active portfolio.
            </p>
            <div className="divide-y divide-line/50">
              <ToggleRow label="Portfolio movement alerts" checked={showPreferences && prefs.portfolioMovementAlerts} onChange={(checked) => updatePrefs({ portfolioMovementAlerts: checked })} />
            </div>
          </div>

          {/* Watchlist Card */}
          <div className="rounded-md border border-line border-l-4 border-l-blue-deep bg-panel/50 p-3">
            <h3 className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-blue-deep mb-2">
              <span>⭐</span> Watchlist-Driven Alerts
            </h3>
            <p className="text-xs text-ink-3 mb-3 leading-relaxed">
              Triggers when watched stocks touch key support levels, breach RSI thresholds, or experience significant price swings.
            </p>
            <div className="divide-y divide-line/50">
              <ToggleRow label="Watchlist trigger alerts" checked={showPreferences && prefs.watchlistMovementAlerts} onChange={(checked) => updatePrefs({ watchlistMovementAlerts: checked })} />
              <ToggleRow label="Your level alerts (when a price crosses a level you set)" checked={showPreferences && prefs.levelAlerts} onChange={(checked) => updatePrefs({ levelAlerts: checked })} />
            </div>
          </div>

          {/* Paper Bot Card */}
          <div className="rounded-md border border-line border-l-4 border-l-positive bg-panel/50 p-3">
            <h3 className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-positive mb-2">
              <span>🤖</span> Paper Bot-Driven Alerts
            </h3>
            <p className="text-xs text-ink-3 mb-3 leading-relaxed">
              Real-time notifications for filled simulated orders, stop-loss executions, and trade proposals requiring approval.
            </p>
            <div className="divide-y divide-line/50">
              <ToggleRow label="Paper bot trade alerts" checked={showPreferences && prefs.paperTradeAlerts} onChange={(checked) => updatePrefs({ paperTradeAlerts: checked })} />
              <ToggleRow label="Order approval alerts" checked={showPreferences && prefs.orderApprovalAlerts} onChange={(checked) => updatePrefs({ orderApprovalAlerts: checked })} />
            </div>
          </div>

          {/* General Preferences Card */}
          <div className="rounded-md border border-line border-l-4 border-l-ink-3 bg-panel/50 p-3">
            <h3 className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-ink-2 mb-2">
              <span>⚙️</span> Delivery & Digest Rules
            </h3>
            <p className="text-xs text-ink-3 mb-3 leading-relaxed">
              Configure delivery windows, digests, quiet hours, and global alert settings.
            </p>
            <div className="divide-y divide-line/50">
              <ToggleRow label="Instant alerts" checked={showPreferences && prefs.instantAlerts} onChange={(checked) => updatePrefs({ instantAlerts: checked })} />
              {/* Quiet hours on or off is the Alerts control's Quiet hours or On; its times are above. */}
              <ToggleRow label="Theme alerts" checked={showPreferences && prefs.themeAlerts} onChange={(checked) => updatePrefs({ themeAlerts: checked })} />
              <ToggleRow label="Macro alerts" checked={showPreferences && prefs.macroAlerts} onChange={(checked) => updatePrefs({ macroAlerts: checked })} />
              <ToggleRow label="Daily digest" checked={showPreferences && prefs.dailyDigest} onChange={(checked) => updatePrefs({ dailyDigest: checked })} />
              <ToggleRow label="Weekly report" checked={showPreferences && prefs.weeklyDigest} onChange={(checked) => updatePrefs({ weeklyDigest: checked })} />
            </div>
          </div>
        </div>

        <button type="button" onClick={() => savePrefs()} disabled={busy !== null || invalidScore} className={successButton}>
          <Save size={13} /> {busy === 'prefs' ? 'Saving...' : 'Save preferences'}
        </button>
      </section>
      </fieldset>

      {notice && <p className="font-mono text-xs text-positive">{notice}</p>}
      {error && <p className="font-mono text-xs text-negative">{error}</p>}
    </div>
  );
}

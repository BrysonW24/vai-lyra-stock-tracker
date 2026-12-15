'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Hash, MessageCircle, Send } from 'lucide-react';
import { communitySignupHref } from '@/lib/community';
import { Action, ICON, ListCard, Notice, PlainRow, TextAction } from '@/components/ScreenKit';
import { ChoiceList, compactFieldClass, Sheet, StaticChips, SwitchRow } from '@/components/ScreenKitForms';
import { loadNotifications, loadProfile, saveNotifications } from '@/lib/account';
import { saveAlertPrefsOnDevice, type AlertPrefs } from '@/lib/alert-prefs';
import { accountAlertsChoice, accountAlertsPatch, onlyImportantPatch, type AccountAlertsPatch } from '@/lib/alerts-control';
import { DEFAULT_WATCHLIST_ALERT_PCTS } from '@/lib/onboarding';
import { saveNotificationPreferences } from '@/lib/notifications/preferences';
import { buildSlackTextForEvent } from '@/lib/notifications/slack-templates';
import { DEFAULT_NOTIFICATION_PREFERENCES, type NotificationEvent, type NotificationPreferences, type VoiceId } from '@/lib/notifications/types';
import { VOICE_PRESETS, voicePreset } from '@/lib/notifications/voice';
import { STRONG_SCORE, WATCH_SCORE } from '@/lib/score-bands';
import { deviceTimezone } from '@/lib/timezone';
import { AlertModeChoice, ImportantAlerts } from './AlertModeChoice';
import { focusButton, PhoneRow, savedChannel, TelegramConnect, usePhonePush, verifiedDestination, WaitingButton, type Channel, type NotificationApiState } from './DeliveryChannels';

/** The ways this page can reach a reader, in the order it sets them up. */
const CHANNEL_NAMES = ['push', 'Telegram', 'WhatsApp', 'Slack'] as const;
/**
 * What an account gets a signed-out reader, in one sentence that promises only what the page does:
 * every channel is off until its switch is turned on.
 */
export const ACCOUNT_GETS_YOU = `With an account you can turn on alerts by ${CHANNEL_NAMES.slice(0, -1).join(', ')} or ${CHANNEL_NAMES[CHANNEL_NAMES.length - 1]}; each one stays off until you do.`;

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

type Panel = Channel | 'Voice' | 'More alerts' | 'Minimum score' | 'How alerts work';
const channels = { telegram: 'Telegram', whatsapp: 'WhatsApp', slack: 'Slack' };
const voices = { analyst: 'Precise and neutral', coach: 'Warm and direct', minimal: 'Just the numbers', narrator: 'Told as a story' };
const moreAlerts = [
  ['instantAlerts', 'Instant alerts'],
  ['orderApprovalAlerts', 'Order approval alerts'],
  ['themeAlerts', 'Theme alerts'],
  ['macroAlerts', 'Macro alerts'],
  ['dailyDigest', 'Daily digest'],
  ['weeklyDigest', 'Weekly report'],
] as const;
const moves = DEFAULT_WATCHLIST_ALERT_PCTS.filter((step) => step > 0).map((step) => `${step}%`);

function SheetRow({ title, value, second, onClick }: { title: string; value?: string; second?: string; onClick: () => void }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <button type="button" aria-haspopup="dialog" onClick={onClick}
        className={`flex min-h-11 w-full items-center gap-3 py-3 text-left text-body text-ink ${focusButton}`}>
        <span className="min-w-0 flex-1 font-medium">
          {title}
          {second && <span className="block text-xs font-normal text-ink-3">{second}</span>}
        </span>
        {value && <span className="text-sub tabular-nums text-ink-2">{value}</span>}
        <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
      </button>
    </li>
  );
}

function VoicePreview({ voice, firstName }: { voice: VoiceId; firstName?: string }) {
  return (
    <div className="rounded-control bg-well p-3 text-sub text-ink">
      <h3 className="font-semibold">Sample alert</h3>
      <p className="mt-1 whitespace-pre-wrap break-words">{previewVoiceText(voice, firstName)}</p>
    </div>
  );
}

function TestResult({ result }: { result: NotificationTestResult }) {
  const sent = result.deliveredChannels?.includes('push');
  const suppressed = result.suppressedChannels?.includes('push');
  return (
    <div className="terminal-panel break-words rounded-panel p-4 text-sub text-ink-2">
      <p role="status" className="font-semibold text-ink">{sent ? 'Test push sent' : suppressed ? 'Test logged but suppressed' : 'Push not delivered'}</p>
      <details>
        <summary className="min-h-11 cursor-pointer py-3 text-blue-info">Delivery details</summary>
        <p>{result.routeReason}</p>
        <p>{result.deliveredChannels?.join(', ') || 'No channels reached'}</p>
        <p>{result.errors?.join(', ')}</p>
        <p className="text-xs text-ink-3">{result.eventId}</p>
      </details>
    </div>
  );
}

export function SoloNotificationLimits() {
  return (
    <section className="terminal-panel space-y-3 rounded-panel p-4">
      <h2 className="text-body font-semibold text-ink">No notification delivery in Solo</h2>
      <p className="text-sub text-ink-2">Solo shows changes while Lyra is open.</p>
      <Action block href={communitySignupHref('solo-settings')}><span aria-hidden>Create a free account</span><span className="sr-only">Create a free Community account</span></Action>
    </section>
  );
}

export function PushNotificationSetup() {
  const [account, setAccount] = useState<NotificationApiState>({});
  // Pairing refreshes the channels. Keep the original form values separate so a save
  // never replays unchanged fields over settings changed from another device.
  const savedPrefs = useRef<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [status, setStatus] = useState<'loading' | 'signedOut' | 'failed' | 'ready' | 'solo'>('loading');
  const [panel, setPanel] = useState<Panel | null>(null);
  const [destination, setDestination] = useState('');
  const [scoreDraft, setScoreDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [snoozedUntil, setSnoozedUntil] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [firstName, setFirstName] = useState<string>();
  const [testResult, setTestResult] = useState<NotificationTestResult | null>(null);
  const ready = status === 'ready';
  const phone = usePhonePush(account, ready);
  const waiting = busy !== null || phone.busy;
  const connected = !!verifiedDestination(account, 'telegram');
  const choice = accountAlertsChoice(prefs, snoozedUntil);
  const invalidScore = scoreDraft !== null && (!/^\d+$/.test(scoreDraft) || Number(scoreDraft) > 100);
  const channel = panel === 'telegram' || panel === 'whatsapp' || panel === 'slack' ? panel : null;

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
      savedPrefs.current = data.preferences;
      setPrefs(data.preferences);
      saveNotificationPreferences(data.preferences);
      setFirstName(loadProfile().displayName.trim().split(/\s+/)[0] || undefined);
      setSnoozedUntil(data.snoozedUntil ?? null);
      setAccount(data);
      setStatus('ready');
    }).catch(() => { if (!controller.signal.aborted) setStatus('failed'); });
    return () => controller.abort();
  }, []);

  function open(next: Panel) {
    if (!ready || waiting) return;
    if (next === 'whatsapp' || next === 'slack') {
      setDestination(savedChannel(account, next)?.destination ?? '');
    }
    setError(null);
    setNotice(null);
    setPanel(next);
  }

  function close() {
    setPanel(null);
    setDestination('');
  }

  function updatePrefs(patch: Partial<NotificationPreferences>) {
    setPrefs((current) => ({ ...current, ...patch }));
    setNotice(null);
  }

  // Only send fields edited here. The other screens own per-name mutes, channel verification
  // and message times. Saving a form must never opt someone in or turn a snooze indefinite.
  async function savePrefs() {
    if (!ready || waiting || invalidScore) return;
    const fields = [
      'portfolioMovementAlerts', 'watchlistMovementAlerts', 'levelAlerts', 'paperTradeAlerts',
      'voice', 'minRelevanceScore', 'orderApprovalAlerts', 'instantAlerts', 'themeAlerts', 'macroAlerts',
      'dailyDigest', 'weeklyDigest',
    ] as const;
    const changed = fields.filter((field) => prefs[field] !== savedPrefs.current[field]);
    if (!changed.length) {
      setError(null);
      setNotice('No changes to save.');
      return;
    }
    const patch: Partial<NotificationPreferences> = Object.fromEntries(changed.map((field) => [field, prefs[field]]));
    setBusy('save');
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/notifications', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ preferences: patch }),
      });
      if (!res.ok || !(await res.json()).ok) throw new Error();
      savedPrefs.current = { ...savedPrefs.current, ...patch };
      saveNotificationPreferences(patch);
      setNotice('Preferences saved.');
    } catch {
      setError('Could not save your alerts - please try again.');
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
      if (!response.ok || !data.ok) throw new Error(data.error || 'Could not save your alerts.');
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
      const change = { alertMode: patch.alertMode, perStockPings: !muted, muteAll: muted || until !== null, ...quiet };
      updatePrefs(change);
      saveNotificationPreferences(change);
      // The device follows the account's snooze; with no answer it keeps its own.
      const device: Partial<AlertPrefs> = { mode: patch.alertMode, ...quiet };
      saveAlertPrefsOnDevice(answered ? { ...device, mutedUntil: until ? Date.parse(until) : null } : device);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your alerts.');
    } finally {
      setBusy(null);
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
      if (!response.ok || !data.ok) throw new Error(data.errors?.[0] || data.error || 'Could not send test notification.');
      setTestResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send test notification.');
    } finally {
      setBusy(null);
    }
  }

  async function saveMarketReads(on: boolean) {
    setBusy('reads');
    setError(null);
    try {
      const res = await fetch('/api/preferences', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ marketReads: { on } }),
      });
      if (!res.ok || !(await res.json()).ok) throw new Error();
      setAccount((current) => ({ ...current, marketReads: { on } }));
    } catch {
      setError('Could not change your read - please try again.');
    } finally {
      setBusy(null);
    }
  }

  function paired(data: NotificationApiState) {
    setAccount(data);
    saveNotificationPreferences({ telegramEnabled: true });
    setNotice('Telegram connected.');
    if (panel === 'telegram') close();
  }

  async function changeChannel(kind: Channel, remove: boolean) {
    if (!ready || waiting) return;
    const address = destination.trim();
    if (!remove && !address) {
      setError(kind === 'whatsapp' ? 'Enter your WhatsApp number.' : 'Paste your Slack webhook.');
      return;
    }
    setBusy(kind);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/notifications', {
        method: remove ? 'DELETE' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelType: kind, ...(!remove && { destination: address }) }),
      });
      const result = await res.json();
      if (!res.ok || !result.ok) throw new Error();
      const verified = !remove && result.verification?.verified === true;
      const rest = account.channels?.filter((row) => row.channel_type !== kind) ?? [];
      const updated = remove ? rest : [...rest, { channel_type: kind, destination: address, is_verified: verified }];
      setAccount((current) => ({ ...current, channels: updated }));
      if (kind !== 'telegram') {
        // Keep no copy of a Slack webhook on this device.
        const local = loadNotifications();
        saveNotifications({ ...local, slackWebhook: '', ...(kind === 'whatsapp' && { whatsappPhone: remove ? '' : address }) });
      }
      saveNotificationPreferences({ [`${kind}Enabled`]: verified });
      if (!remove && !verified) {
        setError(result.verification?.message || 'Saved, but delivery is still unverified.');
        return;
      }
      setNotice(`${channels[kind]} ${remove ? 'disconnected' : 'verified'}.`);
      close();
    } catch {
      setError(`Could not ${remove ? 'disconnect' : 'verify'} ${channels[kind]} - please try again.`);
    } finally {
      setBusy(null);
    }
  }

  if (status === 'solo') return <SoloNotificationLimits />;
  const feedback = error ? <Notice kind="trouble" headline={error} /> : notice ? <Notice kind="good" headline={notice} /> : null;
  const channelState = (kind: Channel) => verifiedDestination(account, kind) ? 'On' : savedChannel(account, kind) ? 'Unverified' : undefined;
  const scoreHelp = (
    <p id="score-floor-help" className="text-sub text-ink-2">
      {WATCH_SCORE} and above is a setup that is forming, {STRONG_SCORE} and above is a strong one.
    </p>
  );
  const scoreLabel = 'Minimum signal score';

  return (
    <div className="space-y-3">
      {status === 'signedOut' && (
        <div role="status" className="terminal-panel space-y-2 rounded-panel p-4">
          <h2 className="text-body font-semibold text-ink">Sign in to set up notifications.</h2>
          <p className="text-sub text-ink-2">{ACCOUNT_GETS_YOU}</p>
          <Action wide href="/auth/login">Sign in</Action>
        </div>
      )}
      {status === 'failed' && <Notice kind="trouble" headline="Your notification settings could not be loaded." lines={['Reload the page to try again.']} />}
      {ready && !connected && <TelegramConnect account={account} onPaired={paired} disabled={waiting} />}
      {(status === 'signedOut' || (ready && !connected)) && (
        <a href="/telegram#alerts" className="inline-flex min-h-11 items-center text-sub font-medium text-blue-info underline underline-offset-4">
          New to Telegram? See the setup guide
        </a>
      )}
      {ready && (
        <AlertModeChoice choice={choice} snoozedUntil={snoozedUntil} busy={waiting}
          onChoose={(next) => void writeAlerts(accountAlertsPatch(next, prefs))} />
      )}
      <fieldset disabled={!ready || waiting} aria-label="Notification settings" aria-busy={status === 'loading'}
        className={`min-w-0 space-y-3 ${!ready && status !== 'loading' ? 'opacity-60' : ''}`}>
        <ListCard title="Send to" titleLook="label">
          {connected && <SwitchRow icon={Send} name="Telegram" second="On" action={{ label: 'Manage', onClick: () => open('telegram') }} />}
          {ready ? <PhoneRow phone={phone} /> : <SwitchRow icon={Send} name="Telegram" action={{ label: 'Connect', onClick: () => open('telegram') }} />}
          <SwitchRow icon={MessageCircle} name="WhatsApp" second={channelState('whatsapp')}
            action={{ label: savedChannel(account, 'whatsapp') ? 'Edit number' : 'Add number', onClick: () => open('whatsapp') }} />
          <SwitchRow icon={Hash} name="Slack" second={channelState('slack')}
            action={{ label: savedChannel(account, 'slack') ? 'Edit webhook' : 'Add webhook', onClick: () => open('slack') }} />
        </ListCard>
        <ListCard title="Tell me about" titleLook="label">
          <SwitchRow name="My holdings" second="Moves since you bought" checked={ready && prefs.portfolioMovementAlerts}
            onChange={(portfolioMovementAlerts) => updatePrefs({ portfolioMovementAlerts })} />
          {ready && prefs.portfolioMovementAlerts && (
            <li className="border-b border-line py-2">
              <StaticChips items={moves} label="Holding moves up or down" />
            </li>
          )}
          <SwitchRow name="My watchlist" checked={ready && prefs.watchlistMovementAlerts}
            onChange={(watchlistMovementAlerts) => updatePrefs({ watchlistMovementAlerts })} />
          <SwitchRow name="Price levels I set" checked={ready && prefs.levelAlerts} onChange={(levelAlerts) => updatePrefs({ levelAlerts })} />
          <SwitchRow name="Paper bot" checked={ready && prefs.paperTradeAlerts} onChange={(paperTradeAlerts) => updatePrefs({ paperTradeAlerts })} />
          <SheetRow title="More alerts" onClick={() => open('More alerts')} />
        </ListCard>
        <ListCard label="Alert details">
          <SheetRow title="Minimum score" value={ready ? invalidScore ? 'Check score' : String(prefs.minRelevanceScore) : undefined}
            second={`${WATCH_SCORE} forming, ${STRONG_SCORE} strong`} onClick={() => open('Minimum score')} />
          <SheetRow title="Voice" value={ready ? voicePreset(prefs.voice).name : undefined} onClick={() => open('Voice')} />
          {ready && <PlainRow name="Quiet hours" value={`${prefs.quietStart} to ${prefs.quietEnd}`} href="/account/schedule" chevron />}
        </ListCard>
        {invalidScore && !panel && <p role="alert" className="text-sub text-negative-soft">Check your minimum score before saving.</p>}
        <Action wide quiet={!connected && account.telegramConnect !== false} className={focusButton} disabled={!ready || waiting || invalidScore} onClick={savePrefs}>
          {busy === 'save' ? 'Saving…' : <><span aria-hidden>Save</span><span className="sr-only">Save preferences</span></>}
        </Action>
        {!panel && feedback}
        {phone.enabled ? (
          <Action wide quiet className={focusButton} disabled={waiting} onClick={sendTest}>{busy === 'test' ? 'Sending…' : 'Send a test'}</Action>
        ) : <WaitingButton label="Send a test" reason="Turn on push on this device first, then send a test." />}
        {testResult && <TestResult result={testResult} />}
        <p className="text-center text-xs text-ink-3">
          Each channel stays off until you turn it on.{' '}
          <button type="button" className={`min-h-11 text-blue-info underline ${focusButton}`} onClick={() => open('How alerts work')}>How alerts work</button>
        </p>
      </fieldset>
      {status === 'signedOut' && (
        <details className="terminal-panel rounded-panel px-4">
          <summary className="min-h-11 cursor-pointer py-3 text-sub text-blue-info">Preview a sample alert</summary>
          <VoicePreview voice="analyst" />
          <div className="py-3">{scoreHelp}</div>
        </details>
      )}
      <Sheet open={!!panel} title={channel ? channels[channel] : panel ?? ''} onClose={close}>
        <div className="space-y-3">
          {panel === 'More alerts' && (
            <ul>
              <ImportantAlerts important={prefs.alertMode === 'quiet'} muted={choice === 'muted'} busy={waiting}
                onImportant={(on) => void writeAlerts(onlyImportantPatch(on))} />
              {moreAlerts.map(([key, title]) => <SwitchRow key={key} name={title} disabled={waiting} checked={prefs[key]} onChange={(on) => updatePrefs({ [key]: on })} />)}
            </ul>
          )}
          {panel === 'Minimum score' && (
            <>
              {scoreHelp}
              <p className="text-sub text-ink-2">Lower the minimum to hear about more setups.</p>
              <div className="flex items-center gap-3">
                <input id="score-floor" type="range" aria-label={scoreLabel} aria-describedby="score-floor-help" min={0} max={100} step={5}
                  value={prefs.minRelevanceScore} className={`min-h-11 min-w-0 flex-1 accent-blue ${focusButton}`}
                  onChange={(event) => { setScoreDraft(null); updatePrefs({ minRelevanceScore: Number(event.target.value) }); }} />
                <div className="w-20 shrink-0">
                  <input type="text" inputMode="numeric" className={compactFieldClass} aria-label={scoreLabel}
                    aria-invalid={invalidScore || undefined} aria-describedby={invalidScore ? 'score-floor-error' : 'score-floor-help'}
                    value={scoreDraft ?? String(prefs.minRelevanceScore)} onChange={(event) => {
                      const draft = event.target.value;
                      setScoreDraft(draft);
                      if (/^\d+$/.test(draft) && Number(draft) <= 100) updatePrefs({ minRelevanceScore: Number(draft) });
                    }} />
                </div>
              </div>
              {invalidScore && <p id="score-floor-error" role="alert" className="text-sub text-negative-soft">Enter a whole number from 0 to 100. Still using {prefs.minRelevanceScore}.</p>}
            </>
          )}
          {panel === 'Voice' && (
            <>
              <ChoiceList<VoiceId> label="Voice" value={prefs.voice}
                choices={VOICE_PRESETS.map(({ id, name }) => ({ value: id, label: name, second: voices[id] }))}
                onChange={(voice) => updatePrefs({ voice })} />
              <VoicePreview voice={prefs.voice} firstName={firstName} />
              <p className="text-xs text-ink-3">The numbers stay the same whichever voice you choose.</p>
            </>
          )}
          {panel === 'How alerts work' && (
            <>
              {scoreHelp}
              <p className="text-sub text-ink-2">Holdings use the price you paid.</p>
              <p className="text-sub text-ink-2">Watchlist moves start from the price when you added the name.</p>
              <p className="text-sub text-ink-2">Set a price level on your Watchlist to hear when it crosses.</p>
              <p className="text-sub text-ink-2">On iPhone, open Lyra from the Home Screen before enabling push.</p>
              <TextAction href="/account/schedule" label="Message times" />
            </>
          )}
          {channel === 'telegram' && (
            <>
              <p className="text-sub text-ink-2">Telegram is connected.</p>
              {account.marketReads && (
                <ul>
                  <SwitchRow name="Morning and evening read" checked={account.marketReads.on} onChange={saveMarketReads} disabled={waiting} />
                  <PlainRow name="Message times" href="/account/schedule" chevron />
                </ul>
              )}
              <TelegramConnect account={account} onPaired={paired} reconnect disabled={waiting} />
              <p className="text-xs text-ink-3">You can also reply STOP in Telegram to disconnect.</p>
            </>
          )}
          {channel && channel !== 'telegram' && (
            <>
              <label className="block text-body font-medium text-ink">
                {channel === 'slack' ? 'Slack webhook' : 'WhatsApp number'}
                <input className={`mt-2 ${compactFieldClass}`} autoComplete="off" type={channel === 'slack' ? 'password' : 'tel'}
                  value={destination} placeholder={channel === 'slack' ? 'https://hooks.slack.com/services/…' : '+61 400 000 000'}
                  onChange={(event) => setDestination(event.target.value)} />
              </label>
              {channel === 'slack' && <a className="inline-flex min-h-11 items-center text-sub text-blue-info underline" href="https://api.slack.com/messaging/webhooks" target="_blank" rel="noopener noreferrer">Create a webhook</a>}
              <p className="text-sub text-ink-2">Lyra sends one message to check the connection.</p>
              <Action block disabled={waiting} onClick={() => changeChannel(channel, false)}>Save and verify</Action>
            </>
          )}
          {channel && savedChannel(account, channel) && (
            <Action quiet wide disabled={waiting} onClick={() => changeChannel(channel, true)}>Disconnect {channels[channel]}</Action>
          )}
          {feedback}
          {!channel && <Action wide quiet disabled={waiting || (panel === 'Minimum score' && invalidScore)} onClick={close}>Done</Action>}
        </div>
      </Sheet>
    </div>
  );
}

'use client';

import { TelegramTimes } from './TelegramTimes';
import { ChannelLogo } from '@/components/notifications/ChannelLogo';
import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Smartphone } from 'lucide-react';
import { communitySignupHref } from '@/lib/community';
import { Action, ICON, ListCard, Notice, PlainRow, TextAction } from '@/components/ScreenKit';
import { OfferCard } from '@/components/ScreenKitCards';
import { TelegramLogo } from '@/components/TelegramLogo';
import { ChoiceList, compactFieldClass, Sheet, StaticChips, SwitchRow } from '@/components/ScreenKitForms';
import { loadNotifications, saveNotifications } from '@/lib/account';
import { saveAlertPrefsOnDevice, type AlertPrefs } from '@/lib/alert-prefs';
import { accountAlertsChoice, accountAlertsPatch, onlyImportantPatch, type AccountAlertsPatch } from '@/lib/alerts-control';
import { DEFAULT_WATCHLIST_ALERT_PCTS } from '@/lib/onboarding';
import { saveNotificationPreferences } from '@/lib/notifications/preferences';
import { VoicePreview } from './VoicePreview';
import { DEFAULT_NOTIFICATION_PREFERENCES, type NotificationPreferences, type VoiceId } from '@/lib/notifications/types';
import { VOICE_PRESETS, voicePreset } from '@/lib/notifications/voice';
import { STRONG_SCORE, WATCH_SCORE } from '@/lib/score-bands';
import { deviceTimezone } from '@/lib/timezone';
import { AlertModeChoice, ImportantAlerts } from './AlertModeChoice';
import { alertStatus } from '@/lib/alert-status';
import { SettingsLoading } from '@/components/account/SettingsLoading';
import { focusButton, PhoneRow, READ_SAVE_ERROR, saveMarketReads, savedChannel, TelegramConnect, TelegramConnectedControls, usePhonePush, verifiedDestination, WaitingButton, type Channel, type NotificationApiState } from './DeliveryChannels';
import { WATCHLIST_ALERTS_SENT } from '@/lib/notifications/watchlist-sending';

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

type Panel = Channel | 'Voice' | 'More alerts' | 'Minimum score' | 'How alerts work';
const channels = { telegram: 'Telegram', whatsapp: 'WhatsApp', slack: 'Slack' };
const voices = { analyst: 'Precise and neutral', coach: 'Warm and direct', minimal: 'Just the numbers', narrator: 'Told as a story' };
const moreAlerts = [
  ['instantAlerts', 'Instant alerts'],
  // Nothing sends an order alert: a practice draft lives only in the tab that made it.
  ['orderApprovalAlerts', 'Order approval alerts', 'Not sent yet'],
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
      <h2 className="text-body font-semibold text-ink">Solo shows changes while Lyra is open.</h2>
      <Action quiet block href={communitySignupHref('solo-settings')}><span aria-hidden>Create a free account</span><span className="sr-only">Create a free Community account</span></Action>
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
      setSnoozedUntil(data.snoozedUntil ?? null);
      setAccount(data);
      setStatus('ready');
    }).catch(() => { if (!controller.signal.aborted) setStatus('failed'); });
    return () => controller.abort();
  }, []);

  function open(next: Panel) {
    // How alerts work is words only, so it opens for anyone.
    if (waiting || !(ready || next === 'How alerts work')) return;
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
        body: JSON.stringify({ preferences: { ...patch, timezone: account.briefingsOnly ? 'Australia/Sydney' : deviceTimezone() } }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.error || 'Could not save your alerts.');
      // Read again, as a snooze may have started since this screen loaded.
      const refreshed = await fetch('/api/notifications', { cache: 'no-store' })
        .then((res) => res.json() as Promise<NotificationApiState>)
        .catch(() => null);
      const answered = refreshed !== null && refreshed.snoozedUntil !== undefined;
      const until = answered ? (refreshed.snoozedUntil ?? null) : snoozedUntil;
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

  async function changeMarketReads(on: boolean) {
    setBusy('reads');
    setError(null);
    if (await saveMarketReads(on)) setAccount((current) => ({ ...current, marketReads: { on } }));
    else setError(READ_SAVE_ERROR);
    setBusy(null);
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
      {/* Signed out, the form below is switched off: the page says why first, with the way in. */}
      {status === 'signedOut' && (
        <div role="status" className="terminal-panel space-y-2 rounded-panel p-4">
          <h2 className="text-body font-semibold text-ink">Sign in to set up notifications.</h2>
          <p className="text-sub text-ink-2">{ACCOUNT_GETS_YOU}</p>
          {/* A visitor looking around lands here with no session: creating an account is the row, as
              look-around-v3.html draws it, with Sign in beside it for a reader who has one. */}
          <ul><PlainRow name="Create an account" href="/auth/signup" chevron /></ul>
          <TextAction href="/auth/login" label="Sign in" />
        </div>
      )}
      {status === 'failed' && <Notice kind="trouble" headline="Your notification settings could not be loaded." lines={['Reload the page to try again.']} />}
      {ready && !connected && <TelegramConnect account={account} onPaired={paired} disabled={waiting} />}
      {status === 'signedOut' && (
        <OfferCard
          icon={<TelegramLogo size={36} />}
          title="Get Lyra on Telegram"
          line="Alerts on your names, and a summary each morning"
          action={{ label: 'Connect Telegram', href: '/telegram#alerts' }}
        />
      )}
      {ready && account.briefingsOnly && (
        <TelegramTimes />
      )}
      {ready && (
        <AlertModeChoice choice={choice} snoozedUntil={snoozedUntil} busy={waiting} levels={prefs.levelAlerts !== false && prefs.instantAlerts !== false} status={alertStatus({
          briefsOnly: account.briefingsOnly === true,
          muted: choice === 'muted',
          snoozed: snoozedUntil !== null,
          stockAlertsOff: prefs.instantAlerts === false,
          modeChosen: choice !== null,
          quietHoursEnabled: prefs.quietHoursEnabled,
          quietStart: prefs.quietStart,
          quietEnd: prefs.quietEnd,
        })}
          onChoose={(next) => void writeAlerts(accountAlertsPatch(next, prefs))} />
      )}
      {status === 'loading' ? <SettingsLoading rows={5} label="Loading your notification settings" /> : (
      <fieldset disabled={!ready || waiting} aria-label="Notification settings"
        className={`min-w-0 space-y-3 ${!ready ? 'opacity-60' : ''}`}>
        <ListCard title="Send to" titleLook="label">
          {connected && <SwitchRow mark={<ChannelLogo channel="telegram" />} name="Telegram" second="On" action={{ label: 'Manage', onClick: () => open('telegram') }} />}
          {!account.briefingsOnly && <>
          {/* Signed out, the row is drawn as it is for an account, switched off with the rest of the form. */}
          {ready ? <PhoneRow phone={phone} /> : <SwitchRow icon={Smartphone} name="This phone" checked={false} onChange={() => {}} />}
          <SwitchRow mark={<ChannelLogo channel="whatsapp" />} name="WhatsApp" second={channelState('whatsapp')}
            action={{ label: savedChannel(account, 'whatsapp') ? 'Edit number' : 'Add number', onClick: () => open('whatsapp') }} />
          <SwitchRow mark={<ChannelLogo channel="slack" />} name="Slack" second={channelState('slack')}
            action={{ label: savedChannel(account, 'slack') ? 'Edit webhook' : 'Add webhook', onClick: () => open('slack') }} />
          </>}
        </ListCard>
        {!account.briefingsOnly && <>
        <ListCard title="Tell me about" titleLook="label">
          <SwitchRow name="My holdings" second="Moves since you bought" checked={ready && prefs.portfolioMovementAlerts}
            onChange={(portfolioMovementAlerts) => updatePrefs({ portfolioMovementAlerts })} />
          {ready && prefs.portfolioMovementAlerts && (
            <li className="border-b border-line py-2">
              <StaticChips items={moves} label="Holding moves up or down" />
            </li>
          )}
          <SwitchRow name="My watchlist" second={WATCHLIST_ALERTS_SENT ? undefined : 'Moves and score rules, not sent yet'} checked={ready && prefs.watchlistMovementAlerts}
            onChange={(watchlistMovementAlerts) => updatePrefs({ watchlistMovementAlerts })} />
          <SwitchRow name="Price levels I set" checked={ready && prefs.levelAlerts} onChange={(levelAlerts) => updatePrefs({ levelAlerts })} />
          <SwitchRow name="Paper bot" checked={ready && prefs.paperTradeAlerts} onChange={(paperTradeAlerts) => updatePrefs({ paperTradeAlerts })} />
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
        </>}
        {account.briefingsOnly && !panel && feedback}
      </fieldset>
      )}
      {/* Outside the form, so a signed-out reader can open it. */}
      {status !== 'loading' && !account.briefingsOnly && (
        <p className="text-center text-xs text-ink-3">
          Each channel stays off until you turn it on.{' '}
          <button type="button" aria-haspopup="dialog" disabled={waiting} className={`min-h-11 text-blue-info underline ${focusButton}`} onClick={() => open('How alerts work')}>How alerts work</button>
        </p>
      )}
      <Sheet open={!!panel} title={channel ? channels[channel] : panel ?? ''} onClose={close}>
        <div className="space-y-3">
          {panel === 'More alerts' && (
            <ul>
              <ImportantAlerts important={prefs.alertMode === 'quiet'} muted={choice === 'muted'} busy={waiting}
                onImportant={(on) => void writeAlerts(onlyImportantPatch(on))} />
              {moreAlerts.map(([key, title, second]) => <SwitchRow key={key} name={title} second={second} disabled={waiting} checked={prefs[key]} onChange={(on) => updatePrefs({ [key]: on })} />)}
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
              <ChoiceList<VoiceId> mark="tile" label="Voice" value={prefs.voice}
                choices={VOICE_PRESETS.map(({ id, name }) => ({ value: id, label: name, second: voices[id] }))}
                onChange={(voice) => updatePrefs({ voice })} />
              <VoicePreview voice={prefs.voice} firstName={account.voiceFirstName} />
              <p className="text-xs text-ink-3">The numbers never change, only the wording.</p>
              <details className="text-xs text-ink-3">
                <summary className="inline-flex min-h-11 min-w-11 cursor-pointer list-none items-center text-blue-info underline underline-offset-2 [&::-webkit-details-marker]:hidden">More</summary>
                <p>Voice changes the introduction on Telegram and Slack, while WhatsApp uses fixed wording.</p>
              </details>
            </>
          )}
          {panel === 'How alerts work' && (
            <>
              {scoreHelp}
              <p className="text-sub text-ink-2">Holdings use the price you paid.</p>
              <p className="text-sub text-ink-2">{WATCHLIST_ALERTS_SENT ? 'Watchlist moves start from the price when you added the name.' : 'Watchlist moves are not sent yet.'}</p>
              <p className="text-sub text-ink-2">Set a price level on your Watchlist to hear when it crosses.</p>
              <p className="text-sub text-ink-2">On iPhone, open Lyra from the Home Screen before enabling push.</p>
              <TextAction href="/account/schedule" label="Message times" />
              {ready ? (
                <ul><SheetRow title="More alerts" onClick={() => open('More alerts')} /></ul>
              ) : (
                <details>
                  <summary className="min-h-11 cursor-pointer py-3 text-sub text-blue-info">Preview a sample alert</summary>
                  <VoicePreview voice="analyst" />
                </details>
              )}
            </>
          )}
          {channel === 'telegram' && (
            <>
              <p className="text-sub text-ink-2">Telegram is connected.</p>
              <TelegramConnectedControls account={account} onReads={changeMarketReads} onPaired={paired} disabled={waiting} />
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

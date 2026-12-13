'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BrainCircuit, Check, ClipboardPaste, KeyRound, Lock, Send, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import {
  CURRENCIES,
  DEFAULT_AI,
  DEFAULT_LOCK,
  DEFAULT_PROFILE,
  REGIONS,
  type AiSettings,
  type AccountProfile,
  type LockSettings,
  clearAllLocalData,
  CLEAR_LOCAL_LABEL,
  hashPin,
  loadAi,
  loadAgent,
  loadLock,
  loadProfile,
  saveAi,
  saveAgent,
  saveLock,
  saveProfile,
  withoutAiKey,
} from '@/lib/account';
import { DELETE_ACCOUNT_PROMPT } from '@/lib/account-delete-prompt';
import { KeepActivitySwitch } from '@/components/account/KeepActivitySwitch';
import { SOLO_TRADE_SENT } from '@/lib/solo-trade-words';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { syncAccountProfile } from '@/lib/sync-onboarding';
import { loadInterest, saveInterest, registerInterest } from '@/lib/interest';
import { ClearLocalDataSheet, DownloadCopyButton } from '@/components/account/ClearLocalDataSheet';
import { NotificationsSetup } from '@/components/NotificationsSetup';
import { SoloUpgradeCta } from '@/components/SoloUpgradeCta';
import { communitySignupHref } from '@/lib/community';
import { aiHostingCopy } from '@/lib/ai/hosted-copy';
import { whoAnswers, type AiStatusFacts } from '@/lib/ai/who-answers';
import { pageTitleClass } from '@/lib/ui';
import { FIELD_INVALID_CLASS, FieldError, fieldErrorProps } from '@/components/forms/FieldError';
import { NAME_MAX, emailProblem, nameProblem } from '@/components/forms/checks';

function Panel({ icon: Icon, title, subtitle, children }: { icon: typeof UserRound; title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <section className="terminal-panel overflow-hidden rounded-panel">
      <div className="flex items-start gap-2.5 border-b border-line px-3 py-2">
        <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md border border-line-strong bg-panel text-accent">
          <Icon size={14} />
        </span>
        <div className="min-w-0">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-ink-title">{title}</p>
          <p className="mt-0.5 text-[11px] leading-snug text-ink-3">{subtitle}</p>
        </div>
      </div>
      <div className="p-3">{children}</div>
    </section>
  );
}

// One consistent sans face across every field so the form reads calm, not typewriter-bouncy. Genuinely
// tabular data (tables, code, tickers) keeps font-mono elsewhere; prose inputs like name/email do not.
const inputClass =
  'w-full rounded-cell border border-line-strong bg-panel px-2.5 py-1.5 text-[13px] text-ink-title outline-none transition focus:border-line-hair focus:ring-1 focus:ring-blue-focus/40';
// The Solo profile boxes are a full 44px target on a phone, like the trade plan's boxes.
const profileInputClass = `${inputClass} max-sm:min-h-[44px]`;
const labelClass = 'mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-ink-3';
const buttonPrimary =
  'inline-flex items-center justify-center gap-1.5 rounded-cell border border-positive/40 bg-positive-tint px-3 py-1.5 text-[11px] font-medium text-positive transition hover:bg-positive/15 disabled:opacity-40';

/**
 * Per-provider display + key sourcing. `hosted` uses the server-side OpenAI beta key when present;
 * user-entered keys still override it. `free`/`byo` remain available for testers who want control.
 */
const PROVIDER_META: Record<
  AiSettings['provider'],
  { label: string; modelPlaceholder: string; group: 'hosted' | 'free' | 'byo'; keyUrl: string; keyHost: string; keyPlaceholder: string }
> = {
  google: { label: 'Google Gemini', modelPlaceholder: 'gemini-3.1-flash-lite', group: 'free', keyUrl: 'https://aistudio.google.com/apikey', keyHost: 'Google AI Studio', keyPlaceholder: 'AIza…' },
  openrouter: { label: 'Llama (OpenRouter)', modelPlaceholder: 'meta-llama/llama-3.1-70b-instruct', group: 'free', keyUrl: 'https://openrouter.ai/keys', keyHost: 'openrouter.ai', keyPlaceholder: 'sk-or-…' },
  anthropic: { label: 'Anthropic (Claude)', modelPlaceholder: 'claude-haiku-4-5', group: 'byo', keyUrl: 'https://console.anthropic.com/settings/keys', keyHost: 'console.anthropic.com', keyPlaceholder: 'sk-ant-…' },
  openai: { label: 'OpenAI (hosted)', modelPlaceholder: 'gpt-5.5', group: 'hosted', keyUrl: 'https://platform.openai.com/api-keys', keyHost: 'platform.openai.com', keyPlaceholder: 'optional sk-…' },
  xai: { label: 'xAI (Grok)', modelPlaceholder: 'grok-2-latest', group: 'byo', keyUrl: 'https://console.x.ai', keyHost: 'console.x.ai', keyPlaceholder: 'xai-…' },
};

function SavedTick({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <span className="inline-flex items-center gap-1 font-mono text-xs text-positive">
      <Check size={13} /> Saved
    </span>
  );
}

export type SettingsSection = 'account' | 'ai' | 'notifications';

const SECTION_HEADERS: Record<SettingsSection, { title: string; subtitle: string }> = {
  account: {
    title: 'Account',
    subtitle: 'Your profile, a device lock, and your data. Saved on this device, and synced to your account when you sign in. Lyra is research software, not a broker, and never holds your money or trades.',
  },
  ai: {
    title: 'AI Settings',
    subtitle: 'Choose the model that powers Lyra explanations - the hosted beta by default, or bring your own key.',
  },
  notifications: {
    title: 'Notifications',
    subtitle: 'Where Lyra sends your alerts - push, Telegram, WhatsApp or Slack - and how they are worded.',
  },
};

export function AccountSettings({ section }: { section: SettingsSection }) {
  const soloMode = !isSupabaseConfigured();
  // A deployment can have accounts (Supabase) but NO hosted AI key (BYOK-only). Drive AI copy off
  // the real hosted signal, not off Supabase presence. Assume today's behaviour until
  // /api/ai/status resolves (no flicker for the common cases), then correct.
  const [hostedAvailable, setHostedAvailable] = useState<boolean | null>(null);
  const [trialDaysLeft, setTrialDaysLeft] = useState(0);
  // The free pool of open models: when it is on, AI needs no key and the copy says so first.
  const [freeAvailable, setFreeAvailable] = useState(false);
  // What /api/ai/status reported, kept whole: whether the free pool is what answers THIS reader
  // depends on the provider they have selected below (the house may hold a key for one and not the
  // other), so it is worked out on each render rather than once.
  const [aiStatus, setAiStatus] = useState<AiStatusFacts | null>(null);
  // True once /api/ai/status has answered or failed. Until then the lines about who answers say nothing,
  // so a first guess ("no hosted model") is never drawn and then taken back (row 482).
  const [statusSettled, setStatusSettled] = useState(false);
  const [ai, setAi] = useState<AiSettings>(DEFAULT_AI);
  // The free pool answers this reader when they have no key of their own and no house key comes
  // first for the provider they have selected.
  const freeAnswers = !ai.apiKey?.trim() && whoAnswers(aiStatus, ai.provider) === 'free';
  const effectiveHosted = hostedAvailable ?? !soloMode;
  const aiHosting = aiHostingCopy(effectiveHosted, freeAnswers);
  const sectionHeader =
    section === 'ai'
      ? { title: 'AI Settings', subtitle: aiHosting.headerSubtitle }
      : section === 'account' && soloMode
        ? {
            title: 'Solo settings',
            subtitle:
              'Your device profile, local lock, and browser-held data. There is no account or cloud sync in Solo.',
          }
        : section === 'notifications' && soloMode
          ? {
              title: 'Notification limits',
              subtitle:
                'Solo shows signal changes only while Lyra is open. Background delivery belongs to Community.',
            }
      : SECTION_HEADERS[section];
  const [profile, setProfile] = useState<AccountProfile>(DEFAULT_PROFILE);
  const [lock, setLock] = useState<LockSettings>(DEFAULT_LOCK);

  const [profileSaved, setProfileSaved] = useState(false);
  const [aiSaved, setAiSaved] = useState(false);
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);
  const [profileProblems, setProfileProblems] = useState<{ name?: string | null; email?: string | null }>({});
  const [aiSaveError, setAiSaveError] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [lockNote, setLockNote] = useState<string | null>(null);
  const [botInterest, setBotInterest] = useState(false);
  const [agentActions, setAgentActions] = useState(false);
  const [serverDeleteBusy, setServerDeleteBusy] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState<string | null>(null);
  const [privacyNote, setPrivacyNote] = useState<string | null>(null);
  const deleteOpenerRef = useRef<HTMLButtonElement>(null);
  const deleteInputRef = useRef<HTMLInputElement>(null);
  const deleteOpen = deleteConfirmation !== null;
  useEffect(() => {
    if (deleteOpen) deleteInputRef.current?.focus();
  }, [deleteOpen]);
  const [clearOpen, setClearOpen] = useState(false);
  const closeClear = useCallback(() => setClearOpen(false), []);
  // Export and delete act on an account; a reader with no session has none to export or delete.
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const canChangeAiSettings = soloMode || signedIn === true;
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setSignedIn(false);
      return;
    }
    let live = true;
    supabase.auth.getSession().then(({ data }) => {
      if (live) setSignedIn(Boolean(data.session));
    }).catch(() => {
      if (live) setSignedIn(false);
    });
    return () => {
      live = false;
    };
  }, []);
  const emojiInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setProfile(loadProfile());
    setAi(loadAi());
    setLock(loadLock());
    setBotInterest(loadInterest().tradingBot);
    setAgentActions(loadAgent().actionsEnabled);
  }, []);

  // Ask the server whether a hosted AI key actually exists (same signal the chat uses). This is
  // the ONLY honest source: Supabase can be configured while no hosted key is - a BYOK-only build.
  useEffect(() => {
    let alive = true;
    fetch('/api/ai/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive) return;
        setStatusSettled(true);
        if (!d) return;
        if (typeof d.hostedAvailable === 'boolean') setHostedAvailable(d.hostedAvailable);
        if (typeof d.trialDaysLeft === 'number') setTrialDaysLeft(d.trialDaysLeft);
        if (typeof d.freeAvailable === 'boolean') setFreeAvailable(d.freeAvailable);
        setAiStatus(d as AiStatusFacts);
      })
      .catch(() => {
        if (alive) setStatusSettled(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  function toggleBotInterest(checked: boolean) {
    setBotInterest(checked);
    saveInterest({ tradingBot: checked });
    if (checked && !soloMode) {
      void registerInterest(
        'Trading bot (paper trading)',
        loadProfile().email,
      );
    }
  }

  function toggleAgentActions(checked: boolean) {
    setAgentActions(checked);
    saveAgent({ actionsEnabled: checked });
  }

  // Deep link from other UI elements (e.g. Account dropdown or chat onboarding).
  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.hash) return;
    const hash = window.location.hash.substring(1);
    requestAnimationFrame(() => {
      document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);

  // Take the last emoji (grapheme) the user typed/inserted so the icon is always one glyph,
  // even for multi-codepoint emoji (flags, skin tones, ZWJ sequences).
  function pickEmoji(raw: string) {
    const value = raw.trim();
    if (!value) {
      setProfile({ ...profile, avatarEmoji: '' });
      return;
    }
    let last = value;
    try {
      const Seg = (Intl as unknown as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
      if (Seg) {
        const parts = Array.from(new Seg(undefined, { granularity: 'grapheme' }).segment(value), (s) => s.segment);
        last = parts[parts.length - 1] ?? value;
      } else {
        const arr = Array.from(value);
        last = arr[arr.length - 1] ?? value;
      }
    } catch {
      last = value;
    }
    setProfile({ ...profile, avatarEmoji: last });
  }

  function commitProfile() {
    setProfileSaveError(null);
    // Nothing is saved, and no tick shows, while a box holds something that cannot be right.
    const found = { name: nameProblem(profile.displayName), email: emailProblem(profile.email) };
    setProfileProblems(found);
    if (found.name || found.email) {
      setProfileSaved(false);
      document.getElementById(found.name ? 'acct-name' : 'acct-email')?.focus();
      return;
    }
    if (!saveProfile(profile)) {
      setProfileSaveError('Could not save on this device. Check browser storage permissions and try again.');
      return;
    }
    // Also sync to backend if Supabase is configured (non-blocking, resilient to errors).
    if (isSupabaseConfigured()) {
      syncAccountProfile({
        displayName: profile.displayName,
        email: profile.email,
        baseCurrency: profile.baseCurrency,
        timezone: profile.region,
      }).catch(() => {
        // Silently fail - localStorage save already happened.
      });
    }
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 1800);
  }

  function commitAi(next: AiSettings) {
    setAiSaveError(null);
    if (!saveAi(next)) {
      setAiSaveError('Could not save the AI settings on this device. The key was not stored.');
      return;
    }
    setAi(next);
    setAiSaved(true);
    setTimeout(() => setAiSaved(false), 1800);
  }

  async function pasteAiKey() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setAi((prev) => ({ ...prev, apiKey: text.trim() }));
    } catch {
      /* clipboard unavailable - the user can long-press the field to paste instead */
    }
  }

  async function enablePin() {
    setPinError(null);
    if (!/^\d{4,6}$/.test(pin)) {
      setPinError('PIN must be 4-6 digits.');
      return;
    }
    if (pin !== pinConfirm) {
      setPinError('PINs do not match.');
      return;
    }
    const pinHash = await hashPin(pin);
    const next: LockSettings = { enabled: true, pinHash };
    if (!saveLock(next)) {
      setPinError('Could not save the PIN on this device. Check browser storage permissions.');
      return;
    }
    setLock(next);
    setPin('');
    setPinConfirm('');
    setLockNote('Local lock enabled. You will be asked for this PIN when Lyra opens on this device.');
    setTimeout(() => setLockNote(null), 4000);
  }

  function disablePin() {
    const next: LockSettings = { enabled: false, pinHash: null };
    if (!saveLock(next)) {
      setPinError('Could not update the local lock. Check browser storage permissions.');
      return;
    }
    setLock(next);
    setPin('');
    setPinConfirm('');
    setPinError(null);
    setLockNote('Local lock removed.');
    setTimeout(() => setLockNote(null), 3000);
  }

  function wipeEverything() {
    setClearOpen(false);
    clearAllLocalData();
    setProfile(DEFAULT_PROFILE);
    setAi(DEFAULT_AI);
    setLock(DEFAULT_LOCK);
    setLockNote('All local data cleared.');
    setTimeout(() => setLockNote(null), 3000);
  }

  // Server-side erase: deletes the signed-in user's account and every user-keyed row via
  // DELETE /api/account (lib/person-data: every store, then the account). Honest backing for the
  // privacy promise, distinct from the local-only wipe above.
  async function deleteServerAccount() {
    if (deleteConfirmation !== 'DELETE' || serverDeleteBusy) return;
    setServerDeleteBusy(true);
    setPrivacyNote(null);
    try {
      const res = await fetch('/api/account', { method: 'DELETE' });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && data.ok) {
        clearAllLocalData();
        setDeleteConfirmation(null);
        setPrivacyNote('Your account and what it held were deleted. Signing you out...');
        setTimeout(() => { window.location.href = '/'; }, 1600);
        return;
      }
      setPrivacyNote(data.error || 'Could not delete server data. Please try again.');
    } catch {
      setPrivacyNote('Could not reach the server. Please try again.');
    }
    setServerDeleteBusy(false);
  }

  return (
    <div className="space-y-2.5">
      <div className="terminal-panel rounded-panel px-3 py-2.5">
        <h1 className={pageTitleClass}>{sectionHeader.title}</h1>
        {(section !== 'ai' || (statusSettled && canChangeAiSettings)) && (
          <p className="mt-0.5 text-[11px] leading-snug text-ink-3">{sectionHeader.subtitle}</p>
        )}
      </div>

      <div className={section === 'account' ? 'grid gap-2.5 lg:grid-cols-2' : 'space-y-2.5'}>
        {section === 'account' && (
        <Panel icon={UserRound} title="Profile" subtitle="Light details used to personalise the dashboard.">
          <div className="space-y-2.5">
            <div>
              <label className={labelClass}>Your icon</label>
              <div className="mt-0.5 flex items-center gap-2.5">
                {/* The circle IS the picker: a <label> wraps a real (transparent) input so a tap
                    natively focuses it and opens the device keyboard - no text box to type into.
                    A <label> is the most reliable keyboard trigger on iOS. */}
                <label className="relative grid h-12 w-12 shrink-0 cursor-pointer place-items-center rounded-full border border-line-strong bg-panel text-2xl">
                  <span aria-hidden>{profile.avatarEmoji || '🦎'}</span>
                  <input
                    ref={emojiInputRef}
                    value={profile.avatarEmoji}
                    onChange={(event) => pickEmoji(event.target.value)}
                    aria-label="Pick an emoji from your keyboard"
                    className="absolute inset-0 h-full w-full cursor-pointer rounded-full bg-transparent text-transparent caret-transparent opacity-0"
                  />
                </label>
                <p className="text-[10px] leading-snug text-ink-3">Select the circle to pick any emoji from your keyboard.</p>
              </div>
            </div>
            <div>
              <label className={labelClass} htmlFor="acct-name">Display name</label>
              <input
                id="acct-name"
                className={profileProblems.name ? `${profileInputClass} ${FIELD_INVALID_CLASS}` : profileInputClass}
                value={profile.displayName}
                placeholder="e.g. Sam"
                maxLength={NAME_MAX}
                onChange={(event) => {
                  setProfile({ ...profile, displayName: event.target.value });
                  setProfileProblems((current) => ({ ...current, name: null }));
                }}
                {...fieldErrorProps('acct-name-error', profileProblems.name)}
              />
              <FieldError id="acct-name-error" message={profileProblems.name} />
            </div>
            <div>
              <label className={labelClass} htmlFor="acct-email">Email (optional)</label>
              <input
                id="acct-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                className={profileProblems.email ? `${profileInputClass} ${FIELD_INVALID_CLASS}` : profileInputClass}
                value={profile.email}
                placeholder="you@example.com"
                onChange={(event) => {
                  setProfile({ ...profile, email: event.target.value });
                  setProfileProblems((current) => ({ ...current, email: null }));
                }}
                {...fieldErrorProps('acct-email-error', profileProblems.email)}
              />
              <FieldError id="acct-email-error" message={profileProblems.email} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass} htmlFor="acct-currency">Base currency</label>
                <select
                  id="acct-currency"
                  className={inputClass}
                  value={profile.baseCurrency}
                  onChange={(event) => setProfile({ ...profile, baseCurrency: event.target.value })}
                >
                  {CURRENCIES.map((code) => (
                    <option key={code} value={code} className="bg-panel">{code}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass} htmlFor="acct-region">Region</label>
                <select
                  id="acct-region"
                  className={inputClass}
                  value={profile.region}
                  onChange={(event) => setProfile({ ...profile, region: event.target.value })}
                >
                  {REGIONS.map((name) => (
                    <option key={name} value={name} className="bg-panel">{name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button type="button" className={buttonPrimary} onClick={commitProfile}>Save profile</button>
              <SavedTick show={profileSaved} />
            </div>
            {profileSaveError && <p role="alert" className="text-xs text-negative-soft">{profileSaveError}</p>}
          </div>
        </Panel>
        )}

        {section === 'account' && (
        <Panel icon={Lock} title="Device lock" subtitle={
            soloMode
              ? 'A light lock for this browser only. Not account-level security.'
              : 'A light lock for this browser only. It is not how you sign in, and it is not account-level security.'
          }>
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-cell border border-line-strong bg-panel px-3 py-2 text-xs">
              <ShieldCheck size={14} className={lock.enabled ? 'text-positive' : 'text-ink-3'} />
              <span className={lock.enabled ? 'text-positive' : 'text-ink-3'}>
                {lock.enabled ? 'PIN lock is ON for this device' : 'PIN lock is off'}
              </span>
            </div>

            {lock.enabled ? (
              <button type="button" onClick={disablePin} className="inline-flex items-center gap-1.5 rounded-cell border border-negative/40 bg-negative/10 px-3 py-2 text-xs font-medium text-negative transition hover:bg-negative/15">
                Turn off PIN lock
              </button>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass} htmlFor="acct-pin">Set PIN</label>
                    <input
                      id="acct-pin"
                      inputMode="numeric"
                      autoComplete="off"
                      type="password"
                      maxLength={6}
                      className={inputClass}
                      value={pin}
                      placeholder="4-6 digits"
                      onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="acct-pin-confirm">Confirm PIN</label>
                    <input
                      id="acct-pin-confirm"
                      inputMode="numeric"
                      autoComplete="off"
                      type="password"
                      maxLength={6}
                      className={inputClass}
                      value={pinConfirm}
                      placeholder="Repeat"
                      onChange={(event) => setPinConfirm(event.target.value.replace(/\D/g, ''))}
                    />
                  </div>
                </div>
                <button type="button" className={buttonPrimary} onClick={enablePin}>
                  <KeyRound size={13} /> Enable PIN lock
                </button>
              </>
            )}

            {pinError && <p className="text-xs text-negative">{pinError}</p>}
            <p className="text-[11px] leading-relaxed text-ink-dim">
              The PIN is stored as a one-way hash in this browser only. If you forget it, you can reset from the lock screen - that clears local data, it does not recover the PIN.
            </p>
          </div>
        </Panel>
        )}

        {section === 'ai' && !canChangeAiSettings && (
          <Panel icon={BrainCircuit} title="AI assistance" subtitle="">
            {signedIn === null ? (
              <p role="status" className="text-sm text-ink-2">Checking your sign-in…</p>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-ink-2">Sign in to change AI settings on this site.</p>
                <a href="/auth/login" className={`${buttonPrimary} min-h-11`}>Sign in</a>
              </div>
            )}
          </Panel>
        )}

        {section === 'ai' && canChangeAiSettings && (
        <div id="ai-settings" className="scroll-mt-4">
          <Panel
            icon={BrainCircuit}
            title="AI assistance"
            subtitle={statusSettled ? aiHosting.panelSubtitle : ''}
          >
            <div className="space-y-2.5">
              {trialDaysLeft > 0 && !freeAnswers && (
                <div className="rounded-cell border border-positive/30 bg-positive-tint p-2.5 text-[11px] leading-relaxed text-positive">
                  {freeAvailable
                    ? `The hosted model is included for ${trialDaysLeft} more ${trialDaysLeft === 1 ? 'day' : 'days'}. After that Lyra answers with its free open-source model, or add your own provider key below - your watchlist, portfolio and alerts are unaffected either way.`
                    : `AI is included free for ${trialDaysLeft} more ${trialDaysLeft === 1 ? 'day' : 'days'}. After that, add your own provider key below to keep AI on - your watchlist, portfolio and alerts are unaffected either way.`}
                </div>
              )}
              {statusSettled && (
                <p className="text-[11px] leading-relaxed text-ink-2" data-testid="ai-plain-line">
                  Lyra explains in plain English.{' '}
                  {freeAnswers ? 'A key of your own is optional.' : effectiveHosted ? 'No key needed.' : 'Add your own key below to turn it on.'}
                </p>
              )}
              <details className="rounded-cell border border-line bg-chrome p-2.5" open={!effectiveHosted || undefined}>
                <summary className="cursor-pointer text-[12px] font-semibold text-ink-title">Advanced: choose a different AI or use your own key</summary>
                <div className="mt-2.5 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelClass} htmlFor="acct-provider">Model</label>
                  <select
                    id="acct-provider"
                    className={`${inputClass} !text-[11px]`}
                    value={ai.provider}
                    onChange={(event) => {
                      const provider = event.target.value as AiSettings['provider'];
                      const sameProvider = provider === ai.provider;
                      commitAi({
                        ...ai,
                        provider,
                        mode: PROVIDER_META[provider].group,
                        apiKey: sameProvider ? ai.apiKey : '',
                        model: sameProvider ? ai.model : '',
                      });
                    }}
                  >
                    <optgroup label={aiHosting.openaiOptgroupLabel}>
                      <option value="openai" className="bg-panel">
                        {aiHosting.openaiOptionLabel}
                      </option>
                    </optgroup>
                    <optgroup label="Free / open">
                      <option value="google" className="bg-panel">Google Gemini (free)</option>
                      <option value="openrouter" className="bg-panel">Llama 3.1 (open-source)</option>
                    </optgroup>
                    <optgroup label="Your own key">
                      <option value="anthropic" className="bg-panel">Claude</option>
                      <option value="xai" className="bg-panel">Grok (xAI)</option>
                    </optgroup>
                  </select>
                </div>
                <div>
                  <label className={labelClass} htmlFor="acct-model">Version <span className="text-ink-dim">(optional)</span></label>
                  <input
                    id="acct-model"
                    type="text"
                    autoComplete="off"
                    className={inputClass}
                    value={ai.model}
                    placeholder={PROVIDER_META[ai.provider].modelPlaceholder}
                    onChange={(event) => setAi({ ...ai, model: event.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className={labelClass} htmlFor="acct-key">
                  {PROVIDER_META[ai.provider].group === 'hosted'
                    ? 'Optional API key'
                    : PROVIDER_META[ai.provider].group === 'free'
                      ? 'Free API key'
                      : 'API key'}
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="acct-key"
                    type="password"
                    autoComplete="off"
                    className={`${inputClass} min-w-0 flex-1`}
                    value={ai.apiKey}
                    placeholder={PROVIDER_META[ai.provider].keyPlaceholder}
                    onChange={(event) => setAi({ ...ai, apiKey: event.target.value })}
                  />
                  <button
                    type="button"
                    onClick={pasteAiKey}
                    className="inline-flex shrink-0 items-center gap-1 rounded-cell border border-blue-focus/40 bg-blue-tint px-2.5 text-[11px] font-semibold text-blue-info transition hover:bg-blue-deep/25"
                  >
                    <ClipboardPaste size={13} /> Paste
                  </button>
                  {ai.apiKey && (
                    <button
                      type="button"
                      onClick={() => commitAi(withoutAiKey(ai))}
                      className="inline-flex shrink-0 items-center gap-1 rounded-cell border border-negative/35 bg-negative/10 px-2.5 text-[11px] font-semibold text-negative-soft transition hover:bg-negative/15"
                    >
                      <Trash2 size={13} /> Remove key
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <button type="button" className={buttonPrimary} onClick={() => commitAi(ai)}>Save AI settings</button>
                <div className="flex items-center gap-2.5">
                  <SavedTick show={aiSaved} />
                  <a
                    href={PROVIDER_META[ai.provider].keyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[10px] font-semibold text-blue-info transition hover:text-ink"
                  >
                    {PROVIDER_META[ai.provider].group === 'hosted' ? 'Use your own key from' : 'Get a key from'} {PROVIDER_META[ai.provider].keyHost} →
                  </a>
                </div>
              </div>
              {aiSaveError && <p role="alert" className="text-xs text-negative-soft">{aiSaveError}</p>}

              <p className="text-[9.5px] leading-snug text-ink-dim">
                {PROVIDER_META[ai.provider].group === 'hosted'
                  ? aiHosting.openaiKeyNote
                  : PROVIDER_META[ai.provider].group === 'free'
                    ? `Free open model - grab a free key from ${PROVIDER_META[ai.provider].keyHost} (no card needed). It stays in this browser, only ever sent to the provider.`
                    : `Your key stays in this browser and is only used for ${PROVIDER_META[ai.provider].label} requests - never committed or stored by Lyra.`}
              </p>

              <label className="flex cursor-pointer items-start gap-2 rounded-cell border border-line bg-chrome p-2.5">
                <input
                  type="checkbox"
                  checked={botInterest}
                  onChange={(event) => toggleBotInterest(event.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-blue-focus"
                />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5">
                    <span className="text-[12px] font-semibold text-ink-title">Trading bot (paper)</span>
                    <span className="rounded-full border border-pending/30 bg-blue-tint px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.1em] text-pending">Coming soon</span>
                  </span>
                  <span className="mt-0.5 block text-[10px] leading-snug text-ink-3">
                    {soloMode
                      ? 'Remember this preference on this device. Solo does not submit it or enrol an account in a beta.'
                      : 'Let Lyra paper-trade your portfolio behind an approval gate - never live. Tick to register interest and join the beta.'}
                  </span>
                </span>
              </label>
                </div>
              </details>

              <label className="flex cursor-pointer items-start gap-2 rounded-cell border border-line bg-chrome p-2.5">
                <input
                  type="checkbox"
                  checked={agentActions}
                  onChange={(event) => toggleAgentActions(event.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-blue-focus"
                />
                <span className="min-w-0">
                  <span className="text-[12px] font-semibold text-ink-title">AI actions (confirm-to-act)</span>
                  <span className="mt-0.5 block text-[10px] leading-snug text-ink-3">
                    When on, Lyra can <span className="text-ink-2">propose</span> reversible actions in chat - like adding a stock to your watchlist, portfolio, or trade log - and you confirm each one. Lyra never changes your data on its own, never trades, and every action can be undone.
                  </span>
                </span>
              </label>
            </div>
          </Panel>
        </div>
        )}

        {section === 'notifications' && (
        <div id="notifications" className="scroll-mt-4">
          <Panel
            icon={Send}
            title="Notifications"
            subtitle={
              isSupabaseConfigured()
                ? 'Get signal alerts on Telegram or WhatsApp. Stored to your account only.'
                : 'Solo shows signal changes while Lyra is open; it does not send background notifications.'
            }
          >
            {isSupabaseConfigured() ? (
              <NotificationsSetup />
            ) : (
              <div className="rounded-cell border border-line-strong bg-panel p-4">
                <p className="text-sm font-semibold text-ink">
                  No notification delivery in Solo
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-2">
                  Solo has no account or server-side destination, so it cannot
                  deliver push, Telegram, WhatsApp, or scheduled digests. Your
                  watchlist and signal changes remain available when you open
                  Lyra.{' '}
                  {/* Real link even when the richer SoloUpgradeCta card is dark (its env flag is
                      off by default) - the upgrade journey must never dead-end as plain text
                      (2026-07-27 audit V12 fix). */}
                  <a
                    href={communitySignupHref('solo-settings')}
                    className="font-medium text-blue-info underline decoration-blue/40 underline-offset-2 transition hover:text-ink"
                  >
                    Create a free Community account
                  </a>{' '}
                  for account-backed delivery across devices.
                </p>
                <SoloUpgradeCta />
              </div>
            )}
          </Panel>
        </div>
        )}

        {section === 'account' && (
        <>
        <Panel icon={ShieldCheck} title="Data &amp; privacy" subtitle="See what Lyra keeps and download a copy.">
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-ink-2">
              {soloMode
                ? `Solo keeps your profile, preferences, board layout, watchlist, portfolio, trade log and any AI key in this browser. It has no account or cloud copy. ${SOLO_TRADE_SENT} Your book is sent to an AI model only when you ask about it with your own key, or with Include my book switched on in Ask Lyra, and it is never stored.`
                : 'On this device, Lyra keeps your profile, preferences, board layout and any AI key in local storage. When you are signed in, your profile, settings, watchlist and paper-trade history are also saved to your private Lyra account so they follow you across devices - never sold.'}
            </p>
            {(soloMode || signedIn) && <KeepActivitySwitch />}
            <div className="flex flex-wrap gap-2">
              {soloMode && <DownloadCopyButton />}
              {isSupabaseConfigured() && signedIn && (
                <a
                  href="/api/account/export"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-cell border border-line-strong bg-panel px-3 py-2 text-xs font-medium text-blue-info transition hover:bg-blue-tint"
                >
                  <ClipboardPaste size={13} /> Export my data
                </a>
              )}
            </div>
          </div>
        </Panel>
        {/* Row 436: the red clear is its own panel, not one button along from "Download a copy". */}
        <Panel icon={Trash2} title="Clear this device" subtitle="Remove everything Lyra keeps in this browser.">
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-ink-2">
              {soloMode
                ? 'This browser is the only place your Solo book lives. Download a copy first if you may want it back.'
                : 'Your private Lyra account is not touched. Only what this browser keeps is removed.'}
            </p>
            <button
              type="button"
              onClick={() => setClearOpen(true)}
              className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-cell border border-negative/40 bg-negative/10 px-3 py-2 text-xs font-medium text-negative transition hover:bg-negative/15"
            >
              <Trash2 size={13} /> {CLEAR_LOCAL_LABEL}
            </button>
            {clearOpen && <ClearLocalDataSheet onlyCopy={soloMode} onCancel={closeClear} onClear={wipeEverything} />}
          </div>
        </Panel>
        {isSupabaseConfigured() && signedIn && (
          <Panel icon={Trash2} title="Danger zone" subtitle="Permanently delete your Lyra account and its data.">
            <button
              type="button"
              ref={deleteOpenerRef}
              aria-expanded={deleteOpen}
              disabled={serverDeleteBusy}
              onClick={() => {
                if (deleteOpen) deleteInputRef.current?.focus();
                else setDeleteConfirmation('');
              }}
              className="inline-flex min-h-11 items-center rounded-cell border border-negative/40 bg-negative/10 px-3 py-2 text-xs font-medium text-negative transition hover:bg-negative/15 disabled:opacity-40"
            >
              Review account deletion
            </button>
            {deleteOpen && (
              <form
                className="mt-3 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void deleteServerAccount();
                }}
              >
                <p id="account-delete-effects" className="text-sm leading-relaxed text-ink-2">{DELETE_ACCOUNT_PROMPT}</p>
                <label className="block max-w-xs space-y-1">
                  <span className="block text-sm font-medium text-ink">Type DELETE to confirm</span>
                  <input
                    ref={deleteInputRef}
                    value={deleteConfirmation}
                    onChange={(event) => setDeleteConfirmation(event.target.value)}
                    aria-describedby="account-delete-effects"
                    autoComplete="off"
                    spellCheck={false}
                    disabled={serverDeleteBusy}
                    className="min-h-11 w-full rounded-cell border border-line-strong bg-panel px-3 text-sm text-ink"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={serverDeleteBusy}
                    onClick={() => {
                      setDeleteConfirmation(null);
                      setPrivacyNote(null);
                      deleteOpenerRef.current?.focus();
                    }}
                    className="min-h-11 rounded-cell border border-line-strong bg-panel px-3 text-xs font-medium text-ink disabled:opacity-40"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={deleteConfirmation !== 'DELETE' || serverDeleteBusy}
                    className="min-h-11 rounded-cell border border-negative/40 bg-negative/10 px-3 text-xs font-medium text-negative transition hover:bg-negative/15 disabled:opacity-40"
                  >
                    {serverDeleteBusy ? 'Deleting…' : 'Delete my account data'}
                  </button>
                </div>
              </form>
            )}
            {privacyNote && <p role="status" className="mt-2 text-sm leading-snug text-ink-2">{privacyNote}</p>}
          </Panel>
        )}
        </>
        )}
      </div>

      {lockNote && (
        <div className="terminal-panel rounded-panel border-positive/40 px-4 py-2 text-xs text-positive">{lockNote}</div>
      )}
    </div>
  );
}

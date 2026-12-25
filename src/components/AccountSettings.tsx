'use client';

import { Action, ListCard, Notice, SourceLine } from '@/components/ScreenKit';
import { ActRow } from '@/components/account/ActRow';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import {
  CURRENCIES,
  DEFAULT_PROFILE,
  REGIONS,
  type AccountProfile,
  clearAllLocalData,
  CLEAR_LOCAL_LABEL,
  loadProfile,
  saveProfile,
} from '@/lib/account';
import { DELETE_ACCOUNT_ASK, DELETE_ACCOUNT_LEAVES, DELETE_ACCOUNT_LOSS } from '@/lib/account-delete-prompt';
import { DATA_HANDLING_HREF, DATA_HANDLING_LABEL, PRIVATE_TO_YOU } from '@/components/account/DataHandling';
import { KeepActivitySwitch } from '@/components/account/KeepActivitySwitch';
import { AdvancedSettings } from '@/components/account/AdvancedSettings';
import { AiSettings } from '@/components/account/AiSettings';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { syncAccountProfile } from '@/lib/sync-onboarding';
import { ClearLocalDataSheet } from '@/components/account/ClearLocalDataSheet';
import { DataOutlines, DataTiles } from '@/components/account/DataTiles';
import { NotificationsSetup } from '@/components/NotificationsSetup';
import { PageHeader, Sheet, TextField } from '@/components/ScreenKitForms';
import { SoloNotificationLimits } from '@/components/notifications/PushNotificationSetup';
import { compactFieldClass, fieldLabelClass } from '@/components/ScreenKitForms';
import { FIELD_INVALID_CLASS, FieldError, fieldErrorProps } from '@/components/forms/FieldError';
import { NAME_MAX, emailProblem, nameProblem } from '@/components/forms/checks';
import { SKELETON } from '@/components/phone/Figure';
import { currencySign } from '@/lib/format';

// One consistent sans face across every field so the form reads calm, not typewriter-bouncy. Genuinely
// tabular data (tables, code, tickers) keeps font-mono elsewhere; prose inputs like name/email do not.
const inputClass =
  compactFieldClass;
// The Solo profile boxes are a full 44px target on a phone, like the trade plan's boxes.
const profileInputClass = `${inputClass} max-sm:min-h-[44px]`;
const labelClass = fieldLabelClass;

function SavedTick({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <span className="inline-flex items-center gap-1 font-mono text-xs text-positive">
      <Check size={13} /> Saved
    </span>
  );
}

/** Profile while this device's copy is being read: the form's own shape, so nothing it says is taken back. */
function ProfileOutline() {
  return (
    <section aria-label="Profile" aria-busy="true" className="terminal-panel grid gap-[12px] rounded-panel p-4">
      <p role="status" className="sr-only">Loading your profile</p>
      <div aria-hidden className="flex items-center gap-[12px] max-[429px]:pb-[44px]">
        <span className={`h-[56px] w-[56px] shrink-0 ${SKELETON} !rounded-full`} />
        <span data-skeleton className={`h-[40px] w-1/2 ${SKELETON}`} />
      </div>
      {[0, 1, 2].map((field) => <span key={field} aria-hidden data-skeleton className={`block h-[64px] ${SKELETON}`} />)}
    </section>
  );
}

export type SettingsSection = 'profile' | 'data' | 'advanced' | 'ai' | 'notifications';

const SECTION_HEADERS: Record<Exclude<SettingsSection, 'notifications' | 'ai'>, { title: string; subtitle: string }> = {
  profile: {
    title: 'Profile',
    subtitle: '',
  },
  data: {
    title: 'Data and privacy',
    // account-data.html: the title alone.
    subtitle: '',
  },
  advanced: {
    title: 'Advanced',
    subtitle: 'A lock for this browser, and the less used settings.',
  },
};

export function AccountSettings({ section, scanCount }: { section: SettingsSection; /** null: the names could not be read. */ scanCount?: number | null }) {
  if (section === 'advanced') return <AdvancedSettings scanCount={scanCount} />;
  if (section === 'ai') return <AiSettings />;
  if (section !== 'notifications') return <PersonalSettings section={section} />;
  const solo = !isSupabaseConfigured();
  return (
    <div id="notifications" className="mx-auto max-w-xl space-y-3">
      <PageHeader backHref="/account" title="Notifications" />
      {solo ? <SoloNotificationLimits /> : <NotificationsSetup />}
    </div>
  );
}

function PersonalSettings({ section }: { section: Exclude<SettingsSection, 'notifications' | 'ai'> }) {
  const soloMode = !isSupabaseConfigured();
  const sectionHeader =
    section === 'profile' && soloMode
        ? { title: 'Profile', subtitle: '' }
      : SECTION_HEADERS[section];
  const [profile, setProfile] = useState<AccountProfile>(DEFAULT_PROFILE);
  const [profileRead, setProfileRead] = useState(false);

  const [profileSaved, setProfileSaved] = useState(false);
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);
  // The device kept the change and the account did not: said in its own words, never as Saved.
  const [accountMissed, setAccountMissed] = useState(false);
  // While the account is being asked: the button says so and takes no second press.
  const [savingProfile, setSavingProfile] = useState(false);
  const profileInFlight = useRef(false);
  const [profileProblems, setProfileProblems] = useState<{ name?: string | null; email?: string | null }>({});
  const [lockNote, setLockNote] = useState<string | null>(null);
  const [serverDeleteBusy, setServerDeleteBusy] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState<string | null>(null);
  const [privacyNote, setPrivacyNote] = useState<string | null>(null);
  const deleteOpenerRef = useRef<HTMLButtonElement>(null);
  const deleteFormRef = useRef<HTMLFormElement>(null);
  const deleteOpen = deleteConfirmation !== null;
  // The sheet opens on the box to type in, not on its Close button.
  useEffect(() => {
    if (deleteOpen) deleteFormRef.current?.querySelector('input')?.focus();
  }, [deleteOpen]);
  /**
   * Closing forgets what was typed and hands focus back to the row that opened the sheet. A delete that
   * is under way cannot be walked away from: the sheet stays (Close, the scrim, Escape and Cancel all do
   * nothing) until the server has answered.
   */
  const closeDelete = useCallback(() => {
    if (serverDeleteBusy) return;
    setDeleteConfirmation(null);
    setPrivacyNote(null);
    deleteOpenerRef.current?.focus();
  }, [serverDeleteBusy]);
  const [clearOpen, setClearOpen] = useState(false);
  const closeClear = useCallback(() => setClearOpen(false), []);
  /** The activity switch did not save: said at the top of Data and privacy, and nothing was changed. */
  const [keepUnsaved, setKeepUnsaved] = useState(false);
  // Export and delete act on an account; a reader with no session has none to export or delete.
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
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
  // What the reader changed in this box. A save sends only these, so editing a name never rewrites the
  // saved currency (the device's own default is AUD, whatever the account holds).
  const touched = useRef(new Set<'displayName' | 'email' | 'baseCurrency'>());
  // The currency saved on the account: read from the same place the Account list reads. 'unreadable' means
  // it could not be read, and then none is sent.
  const [savedCurrency, setSavedCurrency] = useState<'reading' | 'unreadable' | 'none' | string>('none');
  useEffect(() => {
    if (signedIn !== true) return;
    let live = true;
    setSavedCurrency('reading');
    fetch('/api/account', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { account?: { profile?: { base_currency?: string | null; display_name?: string | null } | null } } | null) => {
        if (!live) return;
        if (!body?.account) return setSavedCurrency('unreadable');
        const name = body.account.profile?.display_name;
        if (name && !touched.current.has('displayName')) setProfile((now) => ({ ...now, displayName: now.displayName || name }));
        const code = body.account.profile?.base_currency;
        if (code && /^[A-Z]{3}$/.test(code)) {
          setSavedCurrency(code);
          if (!touched.current.has('baseCurrency')) setProfile((now) => ({ ...now, baseCurrency: code }));
        } else {
          setSavedCurrency('none');
        }
      })
      .catch(() => live && setSavedCurrency('unreadable'));
    return () => {
      live = false;
    };
  }, [signedIn]);

  useEffect(() => {
    setProfile(loadProfile());
    setProfileRead(true);
  }, []);

  // Deep link from other UI elements (the Account dropdown). One scroll, once: the target may not be drawn
  // until the sign-in has been read, so it tries again then, and never pulls the reader back afterwards.
  const deepLinked = useRef(false);
  useEffect(() => {
    if (deepLinked.current || typeof window === 'undefined' || !window.location.hash) return;
    const target = document.getElementById(window.location.hash.substring(1));
    if (!target) return;
    deepLinked.current = true;
    if (target instanceof HTMLDetailsElement) target.open = true;
    requestAnimationFrame(() => target.scrollIntoView?.({ behavior: 'smooth', block: 'start' }));
  }, [section, signedIn]);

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

  // What the box shows. Signed in, it is the account's own currency (or none, until the reader picks one);
  // the device's copy never stands in for it. In Solo the device's copy is all there is.
  const deviceOnly = !isSupabaseConfigured() || signedIn === false;
  // An AUD stored with no pick behind it may be the old default, so it shows as not set: picking AUD is then a
  // real pick. Nothing is written until they pick; saving without touching it leaves the stored value as it is.
  const unmarkedAud = deviceOnly && profile.baseCurrency === 'AUD' && !profile.baseCurrencyChosen;
  const shownCurrency = unmarkedAud ? '' : deviceOnly || touched.current.has('baseCurrency') || /^[A-Z]{3}$/.test(savedCurrency) ? profile.baseCurrency : '';

  // Until the account has answered, "Not set" would be a claim nobody has checked.
  const currencyWord = savedCurrency === 'unreadable' ? 'Could not be read' : (isSupabaseConfigured() && signedIn === null) || savedCurrency === 'reading' ? 'Reading...' : 'Not set';

  async function commitProfile() {
    if (profileInFlight.current) return;
    setProfileSaveError(null);
    setAccountMissed(false);
    // Nothing is saved, and no tick shows, while a box holds something that cannot be right.
    const found = { name: nameProblem(profile.displayName), email: emailProblem(profile.email) };
    setProfileProblems(found);
    if (found.name || found.email) {
      setProfileSaved(false);
      document.getElementById(found.name ? 'acct-name' : 'acct-email')?.focus();
      return;
    }
    if (!saveProfile(profile)) {
      setProfileSaved(false);
      // The notice's headline says it was not saved; this is what to do about it.
      setProfileSaveError('Check browser storage permissions and try again.');
      return;
    }
    // A reader with no sign-in has no account to ask: the device's copy is the whole save, and it is done.
    if (isSupabaseConfigured() && signedIn !== false) {
      profileInFlight.current = true;
      setSavingProfile(true);
      // Only what the reader changed goes to the account. The region is a label for this device, never a timezone.
      const taken = await syncAccountProfile({
        ...(touched.current.has('displayName') ? { displayName: profile.displayName } : {}),
        ...(touched.current.has('email') ? { email: profile.email } : {}),
        ...(touched.current.has('baseCurrency') && savedCurrency !== 'unreadable' ? { baseCurrency: profile.baseCurrency } : {}),
      });
      profileInFlight.current = false;
      setSavingProfile(false);
      // A signed-in reader is told Saved only once the account has taken it.
      if (!taken && signedIn === true) {
        setProfileSaved(false);
        setAccountMissed(true);
        return;
      }
    }
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 1800);
  }

  function wipeEverything() {
    setClearOpen(false);
    clearAllLocalData();
    setProfile(DEFAULT_PROFILE);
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
    // Data and privacy, AI and the Profile form take the Account hub's centred column.
    <div className={section === 'data' || section === 'profile' ? `mx-auto max-w-xl space-y-2.5 ${section === 'data' ? 'xl:max-w-[960px]' : ''}` : 'space-y-2.5'}>
      <PageHeader backHref="/account" title={sectionHeader.title}
        sub={sectionHeader.subtitle} />

      <div className="space-y-2.5">
        {section === 'profile' && !profileRead && <ProfileOutline />}
        {section === 'profile' && profileRead && (
        // account-profile-v3.html: one card that opens on the reader as Lyra shows them, following the fields
        // under it as they type, then the one primary button and the line that says where it is saved.
        <>
        {/* A save that failed, as drawn: the red notice first, Try again, and a foot line that says nothing changed. */}
        {profileSaveError && <Notice kind="trouble" headline="Not saved" lines={[profileSaveError]} />}
        {accountMissed && <Notice kind="trouble" headline="Not saved to your account" lines={['Your change is kept on this device.', 'Try again to save it to your account.']} />}
        <section aria-label="Profile" className="terminal-panel rounded-panel p-4">
          <div className="space-y-2.5">
            <div>
              {/* The 56px icon, the name large with the currency and region under it, then Change icon. On a phone Change
                  icon sits under the name, not beside it, so the name has the row to itself. */}
              <div className="grid grid-cols-[56px_minmax(0,1fr)] items-center gap-x-[12px] min-[430px]:grid-cols-[56px_minmax(0,1fr)_auto]">
                {/* The circle IS the picker: a <label> wraps a real (transparent) input so a tap
                    natively focuses it and opens the device keyboard - no text box to type into.
                    A <label> is the most reliable keyboard trigger on iOS. */}
                <label className="relative grid h-[56px] w-[56px] shrink-0 cursor-pointer place-items-center rounded-full border border-line-strong bg-well text-[28px]">
                  <span aria-hidden>{profile.avatarEmoji || '🦎'}</span>
                  <input
                    id="acct-emoji"
                    ref={emojiInputRef}
                    value={profile.avatarEmoji}
                    onChange={(event) => pickEmoji(event.target.value)}
                    aria-label="Pick an emoji from your keyboard"
                    className="absolute inset-0 h-full w-full cursor-pointer rounded-full bg-transparent text-transparent caret-transparent opacity-0"
                  />
                </label>
                {/* A name too long for the row is cut and never wraps, so typing one cannot move the fields; the box below holds all of it. */}
                <div data-testid="profile-shown" className="min-w-0">
                  <p className="truncate text-title font-bold tracking-[-0.01em] text-ink">{profile.displayName.trim() || 'Your name'}</p>
                  <p className="text-sub text-ink-3">{[shownCurrency ? currencySign(shownCurrency) : '', profile.region].filter(Boolean).join(' · ')}</p>
                </div>
                <label htmlFor="acct-emoji" className="inline-flex min-h-11 cursor-pointer justify-self-start max-[429px]:col-start-2 items-center whitespace-nowrap text-sub font-medium text-blue-info">Change icon</label>
              </div>
            </div>
            <div>
              <label className={labelClass} htmlFor="acct-name">Name</label>
              <input
                id="acct-name"
                className={profileProblems.name ? `${profileInputClass} ${FIELD_INVALID_CLASS}` : profileInputClass}
                value={profile.displayName}
                placeholder="e.g. Sam"
                maxLength={NAME_MAX}
                onChange={(event) => {
                  touched.current.add('displayName');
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
                  touched.current.add('email');
                  setProfile({ ...profile, email: event.target.value });
                  setProfileProblems((current) => ({ ...current, email: null }));
                }}
                {...fieldErrorProps('acct-email-error', profileProblems.email)}
              />
              <FieldError id="acct-email-error" message={profileProblems.email} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass} htmlFor="acct-currency">Currency</label>
                <select
                  id="acct-currency"
                  className={inputClass}
                  value={shownCurrency}
                  disabled={savedCurrency === 'unreadable'}
                  onChange={(event) => {
                    if (!event.target.value) return;
                    touched.current.add('baseCurrency');
                    setProfile({ ...profile, baseCurrency: event.target.value, baseCurrencyChosen: true });
                  }}
                >
                  {shownCurrency === '' ? <option value="" disabled className="bg-panel">{currencyWord}</option> : null}
                  {[...(CURRENCIES as readonly string[]), ...(/^[A-Z]{3}$/.test(savedCurrency) && !(CURRENCIES as readonly string[]).includes(savedCurrency) ? [savedCurrency] : [])].map((code) => (
                    <option key={code} value={code} className="bg-panel">{code}</option>
                  ))}
                </select>
                {savedCurrency === 'unreadable' ? <p className="mt-1 text-xs text-ink-3" role="status">Your saved currency could not be read, so it is left as it is.</p> : null}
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
          </div>
        </section>
        <div className="grid gap-1">
          <Action block disabled={savingProfile} onClick={() => void commitProfile()}>{savingProfile ? 'Saving...' : profileSaveError || accountMissed ? 'Try again' : 'Save'}</Action>
          <SavedTick show={profileSaved} />
        </div>
        {/* Until the sign-in check answers, nothing is said about where it is saved: the line would change under the reader. */}
        {(deviceOnly || signedIn !== null) && (
          <SourceLine words={profileSaveError ? 'Nothing was changed.' : accountMissed ? 'Kept on this device only.' : signedIn === true ? 'Saved to your account.' : 'Saved on this device.'} />
        )}
        </>
        )}


        {section === 'data' && !soloMode && signedIn === null && <DataOutlines />}
        {section === 'data' && (soloMode || signedIn !== null) && (
        // account-data-v3.html: three picture tiles, what is kept, what can be removed, one foot line. On a
        // laptop the tiles go across and the two cards sit side by side.
        <>
        {keepUnsaved && <Notice kind="trouble" headline="Not saved" lines={[soloMode ? 'This browser did not keep the change.' : 'Check your connection and try again.']} />}
        <DataTiles copy={soloMode ? 'device' : signedIn ? 'account' : null} />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 xl:grid-cols-2 xl:items-start xl:gap-[16px]">
        {(soloMode || signedIn) && (
          <div className="grid gap-2.5">
            <KeepActivitySwitch onUnsaved={setKeepUnsaved} />
          </div>
        )}
        {/* Row 436: the clear is in its own card, away from "Download a copy". Its warning is in the sheet it opens. */}
        <ListCard title="Remove">
          <ActRow
            name={CLEAR_LOCAL_LABEL}
            second={
              soloMode
                ? 'Removes everything Lyra keeps here'
                : signedIn
                  ? 'Your account is not touched'
                  : 'Only what this browser keeps is removed'
            }
            chevron
            onClick={() => setClearOpen(true)}
          />
          {isSupabaseConfigured() && signedIn && (
            <ActRow name="Delete my account" chevron buttonRef={deleteOpenerRef} disabled={serverDeleteBusy} onClick={() => setDeleteConfirmation('')} />
          )}
        </ListCard>
        </div>
        {privacyNote && !deleteOpen && <p role="status" className="px-1 text-sm leading-snug text-ink-2">{privacyNote}</p>}
        {clearOpen && <ClearLocalDataSheet onlyCopy={soloMode} onCancel={closeClear} onClear={wipeEverything} />}
        <Sheet open={deleteOpen} title="Delete my account" onClose={closeDelete}>
          <form
            ref={deleteFormRef}
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void deleteServerAccount();
            }}
          >
            {/* While the delete runs the box and both buttons are switched off: nothing typed then can count. */}
            <fieldset disabled={serverDeleteBusy} className="min-w-0 space-y-3">
            <Notice kind="trouble" headline={DELETE_ACCOUNT_LOSS} />
            {/* What goes and what deleting leaves behind, whole, one sentence to a line. */}
            <p className="text-sub text-ink-2">
              {[DELETE_ACCOUNT_ASK, ...DELETE_ACCOUNT_LEAVES].map((line) => (
                <span key={line} className="block">
                  {line}
                </span>
              ))}
            </p>
            <TextField
              label="Type DELETE to confirm"
              placeholder="DELETE"
              value={deleteConfirmation ?? ''}
              onChange={setDeleteConfirmation}
              input={{ autoComplete: 'off', autoCapitalize: 'characters' }}
            />
            {privacyNote && <p role="status" className="text-sm leading-snug text-ink-2">{privacyNote}</p>}
            <div className="grid gap-2">
              <Action quiet wide type="submit" disabled={deleteConfirmation !== 'DELETE' || serverDeleteBusy}>
                {serverDeleteBusy ? 'Deleting…' : 'Delete my account data'}
              </Action>
              <Action quiet wide onClick={closeDelete} disabled={serverDeleteBusy}>
                Cancel
              </Action>
            </div>
            </fieldset>
          </form>
        </Sheet>
        {/* Lyra-comms, 24 Dec: signed in, the foot says "Private to you." and makes no "never sold" promise. */}
        <SourceLine words={keepUnsaved ? 'Nothing was changed.' : signedIn ? PRIVATE_TO_YOU : 'Kept on this device only.'} href={DATA_HANDLING_HREF} linkLabel={DATA_HANDLING_LABEL} />
        </>
        )}
      </div>

      {lockNote && (
        <div className="terminal-panel rounded-panel border-positive/40 px-4 py-2 text-xs text-positive">{lockNote}</div>
      )}
    </div>
  );
}

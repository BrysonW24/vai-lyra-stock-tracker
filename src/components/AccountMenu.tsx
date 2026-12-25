'use client';
import { ViewModeToggle } from '@/components/simple/ViewModeToggle';
import { TAP } from '@/lib/tap';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { Action, IconTile } from '@/components/ScreenKit';
import { Sheet } from '@/components/ScreenKitForms';
import { usePathname, useRouter } from 'next/navigation';
import { Activity, BellRing, BrainCircuit, ChevronRight, Compass, LogOut, Play, Rss, Settings, Sparkles, Target, User, Wand2 } from 'lucide-react';
import { loadProfile } from '@/lib/account';
import { readAccountSnooze, snoozeEndLabel, useAlertPrefs } from '@/lib/alert-prefs';
import { ALERTS_CHOICES, alertsChoice, alertsChoicePatch } from '@/lib/alerts-control';
import { OPEN_ACCOUNT_MENU_EVENT } from '@/components/AlertStatusBadge';
import { forgetCardChats } from '@/components/chat/card-answers';
import { OPEN_TOUR_EVENT, TOUR_REPLAY_KEY } from '@/components/ProductTour';
import { CHANGE_SETUP_HREF } from '@/lib/onboarding-beat';
import { signOutOfThisDevice } from '@/lib/auth/sign-out';
import { forgetAccount } from '@/lib/feedback/own';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { APP_VERSION, APP_VERSION_DATE, formatVersionDate } from '@/lib/version';

/**
 * Header account button: the user's emoji avatar + a dropdown (alerts, name, settings, sign out).
 * The Alerts control lives here - colour-coded - so it is actually discovered, instead of
 * competing with the Live Wire bell in the top bar. It is the Notifications page's control, in the
 * same three words and state (src/lib/alerts-control.ts); the snooze stays here as well.
 */
/**
 * `unseenRelease`: this version's notes have not been opened. A phone has no megaphone in the bar
 * (no room), so its dot sits on this button there, and on the "What's new" row at every width.
 */
export function AccountMenu({ unseenRelease = false, daily = false }: { unseenRelease?: boolean; daily?: boolean } = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState('🦎');
  const ref = useRef<HTMLDivElement | null>(null);
  // Whether a real session exists. The demo tour on a configured deploy has none ('out'), so the
  // menu then claims no sign-in and drops the account controls. 'unknown' (before the read lands, or
  // with no client) keeps the account controls but states nothing, so a signed-in reader never sees
  // them flicker and nobody is told "Not signed in" before it is known.
  const [session, setSession] = useState<'unknown' | 'in' | 'out'>('unknown');

  const soloMode = !isSupabaseConfigured();
  const demoTour = !soloMode && session === 'out';
  const { prefs, update, tempMuted, muteFor } = useAlertPrefs();

  useEffect(() => {
    if (open && isSupabaseConfigured() && session !== 'out') void readAccountSnooze();
  }, [open, session]);

  useEffect(() => {
    const supabase = isSupabaseConfigured() ? createSupabaseBrowserClient() : null;
    if (!supabase) return;
    let live = true;
    supabase.auth
      .getSession()
      .then(({ data }) => live && setSession(data.session ? 'in' : 'out'))
      .catch(() => live && setSession('out'));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const read = () => {
      const profile = loadProfile();
      setName(profile.displayName);
      setAvatar(profile.avatarEmoji || '🦎');
    };
    read();
    // Reflect edits made on the settings page (incl. other tabs).
    window.addEventListener('storage', read);
    return () => window.removeEventListener('storage', read);
  }, []);

  // Open the menu when the header alert badge is tapped (jumps to the mode controls).
  useEffect(() => {
    const openMenu = () => setOpen(true);
    window.addEventListener(OPEN_ACCOUNT_MENU_EVENT, openMenu);
    return () => window.removeEventListener(OPEN_ACCOUNT_MENU_EVENT, openMenu);
  }, []);

  useEffect(() => {
    if (!open || demoTour) return;
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, demoTour]);

  function signOut() {
    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      signOutOfThisDevice(supabase.auth);
      forgetAccount();
      forgetCardChats();
      router.push('/welcome');
      router.refresh();
    }
    setOpen(false);
  }

  function takeTour() {
    setOpen(false);
    if (pathname === '/') {
      ref.current?.querySelector('button')?.focus();
      window.dispatchEvent(new Event(OPEN_TOUR_EVENT));
      return;
    }
    try {
      window.localStorage.setItem(TOUR_REPLAY_KEY, 'true');
    } catch {
      // The app still takes the reader Home if this device blocks storage.
    }
    router.push('/');
  }

  const releaseDescription = useId();
  const label = name.trim() || (soloMode ? 'This device' : 'Your account');
  const status = soloMode ? 'Solo · this device' : session === 'in' ? 'Signed in' : '';

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup={demoTour ? 'dialog' : 'menu'}
        aria-expanded={open}
        aria-label="Account menu"
        aria-describedby={unseenRelease ? releaseDescription : undefined}
        className={`relative grid h-11 w-11 place-items-center rounded-full border border-line-strong bg-panel text-lg leading-none transition hover:border-accent/60 sm:h-9 sm:w-9 ${daily ? 'lg:h-11 lg:w-11' : ''} ${TAP}`}
      >
        <User aria-hidden size={20} strokeWidth={1.75} className={daily ? 'text-ink-2 sm:max-lg:hidden' : 'text-ink-2 sm:hidden'} />
        <span aria-hidden className={daily ? 'hidden sm:max-lg:inline' : 'hidden sm:inline'}>{avatar}</span>
        {unseenRelease && (
          <span data-testid="unseen-release-dot" className={`absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-accent ring-2 ring-panel sm:hidden ${daily ? 'lg:block' : ''}`}>
            <span id={releaseDescription} className="sr-only">New release notes are available in What’s new.</span>
          </span>
        )}
      </button>

      {open && demoTour && createPortal(
        <GuestMenu daily={daily} onClose={() => setOpen(false)} onTour={takeTour} unseenRelease={unseenRelease} />,
        document.body,
      )}
      {open && !demoTour && (
        <div role="menu" className="absolute right-0 top-11 z-40 max-h-[82vh] w-64 overflow-y-auto rounded-cell border border-line-strong bg-panel-deep shadow-2xl">
          <div className="flex items-center gap-2.5 border-b border-line px-3 py-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line-strong bg-panel text-lg" aria-hidden>
              {avatar}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{label}</p>
              {status && <p className="text-xs text-ink-3">{status}</p>}
            </div>
          </div>

          {daily && (
            <div className="hidden border-b border-line px-3 py-2.5 lg:block">
              <ViewModeToggle mode="simple" hint={false} />
            </div>
          )}

          {/* The Alerts control - colour-coded, lives here so it is actually discovered */}
          {!soloMode && (
          <div className="border-b border-line px-3 py-2.5">
            <p id="menu-alerts-label" className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-3">Alerts</p>
            {/* Sized to their words, so "Quiet hours" stays on one line in the 256px menu. */}
            <div role="group" aria-labelledby="menu-alerts-label" className="mt-1.5 flex gap-1">
              {ALERTS_CHOICES.map((c) => {
                // What is sent, also during a snooze: the line below says the snooze is running.
                // Nothing is chosen for an account that never chose.
                const active = alertsChoice(prefs) === c.value;
                return (
                  <button
                    key={c.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => update(alertsChoicePatch(c.value, prefs))}
                    className={`flex flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded border px-1.5 py-1.5 text-xs transition min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 ${
                      active ? c.tone : 'border-line-strong bg-panel text-ink-2 hover:border-line-hair'
                    }`}
                  >
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: c.dot }} />
                    {c.label}
                  </button>
                );
              })}
            </div>

            {tempMuted && (
              <p className="mt-2 text-sm leading-snug text-ink-2">
                <span className="block">Snoozed until {snoozeEndLabel(prefs.mutedUntil!)}.</span>
                <span className="block">Your choice here keeps the snooze.</span>
              </p>
            )}

            <div className="mt-2 flex flex-wrap gap-1">
              {([['15m', 15 * 60000], ['1h', 60 * 60000], ['4h', 240 * 60000]] as const).map(([lbl, ms]) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => muteFor(ms)}
                  className="inline-flex min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 items-center rounded border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-xs text-ink-2 transition hover:text-ink"
                >
                  Mute {lbl}
                </button>
              ))}
              {tempMuted && (
                <button
                  type="button"
                  onClick={() => update({ mutedUntil: null })}
                  className="inline-flex min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 items-center rounded border border-positive/50 bg-positive-tint px-1.5 py-0.5 font-mono text-xs text-positive"
                >
                  Unmute
                </button>
              )}
            </div>

            {/* Custom and its quiet-hours editor went with it: Quiet hours is a choice above, and
                its times are set on Notifications (Lyra-comms N1). */}
          </div>
          )}

          <Link
            href="/account"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 px-3 py-2.5 text-sm text-ink-2 transition hover:bg-panel hover:text-ink min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11"
          >
            <Settings size={15} className="text-ink-3" /> {soloMode ? 'Settings' : 'Account'}
          </Link>
          <Link
            href="/account/notifications"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 border-t border-line px-3 py-2.5 text-sm text-ink-2 transition hover:bg-panel hover:text-ink min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11"
          >
            <BellRing size={15} className="text-ink-3" /> Notifications
          </Link>
          {/* Row 520, A8: below 768px the Live Wire bell is not in the bar, so the menu carries it. */}
          <Link
            href="/wire"
            role="menuitem"
            onClick={() => setOpen(false)}
            className={`flex items-center gap-2 border-t border-line px-3 py-2.5 text-sm text-ink-2 transition hover:bg-panel hover:text-ink min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 ${daily ? 'md:max-lg:hidden' : 'md:hidden'}`}
          >
            <Rss size={15} className="text-ink-3" /> Latest news
          </Link>
          <Link
            href="/account/ai"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 border-t border-line px-3 py-2.5 text-sm text-ink-2 transition hover:bg-panel hover:text-ink min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11"
          >
            <BrainCircuit size={15} className="text-ink-3" /> AI
          </Link>
          <Link
            href="/usage"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex min-h-11 items-center gap-2 border-t border-line px-3 py-2.5 text-sm text-ink-2 transition hover:bg-panel hover:text-ink"
          >
            <Activity size={15} className="text-ink-3" /> Your activity
          </Link>
          <button
            type="button"
            role="menuitem"
            data-testid="take-the-tour"
            onClick={takeTour}
            className="flex min-h-11 w-full items-center gap-2 border-t border-line px-3 py-2.5 text-left text-sm text-ink-2 transition hover:bg-panel hover:text-ink"
          >
            <Compass size={15} className="text-ink-3" /> Take the tour
          </button>
          <Link
            href={CHANGE_SETUP_HREF}
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex min-h-11 items-center gap-2 border-t border-line px-3 py-2.5 text-sm text-ink-2 transition hover:bg-panel hover:text-ink"
          >
            <Wand2 size={15} className="text-ink-3" /> Change my setup
          </Link>
          {!soloMode && (
            <button
              type="button"
              role="menuitem"
              onClick={signOut}
              className="flex w-full items-center gap-2 border-t border-line px-3 py-2.5 text-left text-sm text-negative-soft transition hover:bg-negative/10 min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11"
            >
              <LogOut size={15} /> Sign out
            </button>
          )}
          <Link
            href="/whats-new"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center justify-between gap-2 border-t border-line px-3 py-2.5 text-xs text-ink-dim transition hover:bg-panel hover:text-ink-2 min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 max-sm:text-ink-2"
          >
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              What&apos;s new
              {unseenRelease && <span data-testid="unseen-release-row-dot" className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />}
            </span>
            <span className="text-right font-mono">
              v{APP_VERSION} <span className="opacity-60">· {formatVersionDate(APP_VERSION_DATE)}</span>
            </span>
          </Link>
        </div>
      )}
    </div>
  );
}

/** The accountless tour gets one way to replay and both account doors. Account holds the
 * other settings. Keep Activity reachable while it has no row in the account hub. */
function GuestMenu({ daily, onClose, onTour, unseenRelease }: {
  daily: boolean;
  onClose: () => void;
  onTour: () => void;
  unseenRelease: boolean;
}) {
  const row = 'flex min-h-[56px] w-full items-center gap-[12px] border-b border-line py-[6px] text-left text-body font-medium text-ink last:border-0';
  const pages = [
    { label: 'Change my setup', icon: Target, href: CHANGE_SETUP_HREF, group: 'research' },
    { label: 'Account', icon: User, href: '/account', group: 'desk' },
    { label: 'Your activity', icon: Activity, href: '/usage', group: 'discover' },
    { label: "What's new", icon: Sparkles, href: '/whats-new', group: 'learn' },
  ] as const;
  return (
    <Sheet open title="Not signed in" onClose={onClose}>
      {daily && <div className="hidden lg:block"><ViewModeToggle mode="simple" hint={false} /></div>}
      <div role="menu" aria-label="Account menu">
        <button type="button" className={row} role="menuitem" data-testid="take-the-tour" onClick={onTour}>
          <IconTile icon={Play} group="learn" row />
          <span className="flex-1">Take the tour</span>
          <ChevronRight size={16} aria-hidden className="text-ink-3" />
        </button>
        {pages.map(({ label, icon, href, group }) => (
          <Link href={href} key={href} role="menuitem" className={row} onClick={onClose}>
            <IconTile icon={icon} group={group} row />
            <span className="flex-1">{label}</span>
            {unseenRelease && href === '/whats-new' && (
              <span data-testid="unseen-release-row-dot" className="h-2 w-2 rounded-full bg-accent" aria-hidden />
            )}
            <ChevronRight size={16} aria-hidden className="text-ink-3" />
          </Link>
        ))}
      </div>
      <div className="mt-[12px] grid gap-[8px]">
        <Action block href="/auth/signup">Create account</Action>
        <Action block quiet href="/auth/login">Sign in</Action>
      </div>
    </Sheet>
  );
}

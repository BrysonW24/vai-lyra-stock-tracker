'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, ChevronRight, Clock, Eye, History, Mail, ShieldCheck, SlidersHorizontal, Sparkles, Sun, User, type LucideIcon } from 'lucide-react';
import { GitHubMark } from '@/components/GitHubMark';
import { forgetCardChats } from '@/components/chat/card-answers';
import { loadsAhead } from '@/components/kitLink';
import { LogoTile } from '@/components/LogoTile';
import { AI_COMPANIES, type AiCompany } from '@/lib/ai/companies';
import { SKELETON } from '@/components/phone/Figure';
import { Action, ICON, ListCard, Notice, PlainRow, SourceLine, Tag } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { loadAi, loadProfile } from '@/lib/account';
import { loadAlertPrefs } from '@/lib/alert-prefs';
import { loadDeviceProfile } from '@/lib/preferences/device';
import type { Schedule } from '@/lib/preferences/schedule';
import { getStoredTheme } from '@/lib/theme';
import { signOutOfThisDevice } from '@/lib/auth/sign-out';
import { forgetAccount } from '@/lib/feedback/own';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type { ViewMode } from '@/lib/view-mode';

/**
 * "7:00, 18:00": the morning and evening times as the render writes them. A slot with no time or no
 * days is left out, as the times screen says nothing is scheduled for it.
 */
export function messageTimes(schedule: Times): string {
  return sentAt(schedule)
    .map((time) => time.replace(/^0(?=\d:)/, ''))
    .join(', ');
}

type Times = Pick<Schedule, 'morning' | 'evening' | 'morningDays' | 'days'>;

/** The times something is due, morning first. */
function sentAt({ morning, evening, morningDays, days }: Times): string[] {
  const slots: Array<[string | null, number[]]> = [
    [morning, morningDays],
    [evening, days],
  ];
  return slots.flatMap(([time, slotDays]) => (time && slotDays.length > 0 ? [time] : []));
}

/** How far through the day a "HH:MM" falls, in per cent. */
const across = (time: string) => ((Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))) / 1440) * 100;

type Day = { sent: string[]; quiet: { from: string; to: string } | null };

/** The day from midnight to midnight: quiet hours in grey, and a mark at each time something is sent. */
function DayStrip({ sent, quiet }: Day) {
  const from = quiet ? across(quiet.from) : 0;
  const to = quiet ? across(quiet.to) : 0;
  // Quiet hours that run past midnight are both ends of the day.
  const spans = from <= to ? [[from, to]] : [[0, to], [from, 100]];
  return (
    <span aria-hidden data-day-strip className="relative my-[4px] block h-[8px] min-w-0 flex-1 rounded-full bg-well">
      <span className="absolute inset-0 overflow-hidden rounded-full">
        {spans.map(([start, end]) => (end > start ? <span key={start} data-quiet className="absolute inset-y-0 bg-ink-3" style={{ left: `${start}%`, width: `${end - start}%` }} /> : null))}
      </span>
      {sent.map((time) => (
        <span key={time} data-sent className="absolute -inset-y-[4px] -ml-px w-[2px] bg-ink" style={{ left: `${across(time)}%` }} />
      ))}
    </span>
  );
}

/** One of the four settings: its name, what it is set to, and a small picture or a few words under that. */
function SettingTile({ name, href, icon: Icon, value, under, waiting = false }: { name: string; href: string; icon: LucideIcon; value?: ReactNode; under?: ReactNode; /** Not known yet: an outline holds its place. */ waiting?: boolean }) {
  return (
    <li className="flex min-w-0">
      <Link href={href} prefetch={loadsAhead(href)} className="grid min-h-[84px] w-full min-w-0 content-start gap-[6px] rounded-control border border-line p-[8px] transition hover:bg-well">
        <span className="flex min-w-0 items-center gap-[8px] text-small text-ink-3">
          <Icon aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0" />
          <span className="min-w-0">{name}</span>
        </span>
        {waiting ? <span data-skeleton aria-hidden className={`block h-[20px] w-3/4 ${SKELETON}`} /> : value ? <span className="block text-sub font-semibold text-ink">{value}</span> : null}
        {under && !waiting ? <span className="flex min-w-0 items-center gap-[8px] text-small text-ink-3">{under}</span> : null}
      </Link>
    </li>
  );
}

const NOT_SET = <span className="font-normal text-ink-3">Not set</span>;

/**
 * What the account button opens (account-hub-v3.html): who you are, which opens Profile, then the four
 * settings changed most as tiles, then the rest as a list. A tile says what it is set to only when this
 * device or the page already holds it: opening Account asks for the session and, for an account whose name
 * this device does not have, the name. Notifications and an account's own times are read on their screens.
 */
export function AccountHub({ yourFeedback = false, viewMode }: { /** Feedback becomes a GitHub issue here, so there is a list of the reader's own. */ yourFeedback?: boolean; /** The view the page's cookie holds. */ viewMode?: ViewMode } = {}) {
  const router = useRouter();
  const soloMode = !isSupabaseConfigured();
  // What this device holds: null until it is read, so a default is never shown as the reader's own.
  const [device, setDevice] = useState<{ name: string; avatar: string; theme: string; keyFrom: AiCompany | null; day: Day; times: string } | null>(null);
  // 'unknown' until the read lands, so nobody is told "Not signed in" before it is known.
  const [session, setSession] = useState<'unknown' | 'in' | 'out' | 'unchecked'>('unknown');
  // Counts each Try again, so the sign-in check runs once more.
  const [tries, setTries] = useState(0);
  // The account's own name, asked for only when this device has none.
  const [accountName, setAccountName] = useState<{ state: 'reading' | 'read' | 'failed'; name: string }>({ state: 'reading', name: '' });

  useEffect(() => {
    const read = () => {
      const saved = loadProfile();
      const ai = loadAi();
      const { schedule } = loadDeviceProfile();
      const quiet = loadAlertPrefs();
      setDevice({
        name: saved.displayName.trim(),
        avatar: saved.avatarEmoji || '🦎',
        theme: getStoredTheme() === 'dark' ? 'Dark' : 'Light',
        keyFrom: ai.mode === 'byo' && ai.apiKey.trim() && ai.provider in AI_COMPANIES ? ai.provider : null,
        times: messageTimes(schedule),
        day: { sent: sentAt(schedule), quiet: quiet.quietHoursEnabled ? { from: quiet.quietStart, to: quiet.quietEnd } : null },
      });
    };
    read();
    window.addEventListener('storage', read);
    return () => window.removeEventListener('storage', read);
  }, []);

  useEffect(() => {
    const supabase = isSupabaseConfigured() ? createSupabaseBrowserClient() : null;
    if (!supabase) return;
    let live = true;
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!live) return;
        // A check that came back with an error has not answered: that is never read as signed out.
        if (error) return void setSession('unchecked');
        setSession(data.session ? 'in' : 'out');
        if (!data.session || loadProfile().displayName.trim()) return;
        const landed = (state: 'read' | 'failed', name = '') => live && setAccountName({ state, name });
        void fetch('/api/account', { cache: 'no-store' })
          .then((response) => (response.ok ? response.json() : null))
          .then((body: { account?: { profile?: { display_name?: string | null } | null } } | null) => {
            if (!body?.account) return landed('failed');
            landed('read', body.account.profile?.display_name?.trim() ?? '');
          })
          .catch(() => landed('failed'));
      })
      .catch(() => live && setSession('unchecked'));
    return () => {
      live = false;
    };
  }, [tries]);

  function signOut() {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    signOutOfThisDevice(supabase.auth);
    forgetAccount();
    forgetCardChats();
    router.push('/welcome');
    router.refresh();
  }

  const demoTour = !soloMode && session === 'out';
  const unchecked = !soloMode && session === 'unchecked';
  const knowsSession = soloMode || session !== 'unknown';
  const savedName = device?.name || (session === 'in' ? accountName.name : '');
  const nameFailed = session === 'in' && !device?.name && accountName.state === 'failed';
  const knowsWho = device !== null && knowsSession && (session !== 'in' || Boolean(device.name) || accountName.state !== 'reading');
  const name = savedName || (soloMode ? 'This device' : demoTour ? 'Demo tour' : 'Your account');
  // Solo's line reads "This device": under the reader's name, or on its own when no name is saved.
  const status = soloMode ? (savedName ? 'This device' : '') : demoTour ? 'Not signed in' : unchecked ? '' : 'Signed in';

  return (
    <div className="mx-auto max-w-xl space-y-[12px] xl:max-w-[1160px]">
      <PageHeader title="Account" />
      {unchecked ? (
        <>
          <Notice kind="caution" headline="Your sign-in could not be checked just now." lines={['Nothing has changed.', 'Every row still opens.']} />
          <Action quiet wide onClick={() => { setSession('unknown'); setTries((n) => n + 1); }}>
            Try again
          </Action>
        </>
      ) : null}
      {nameFailed ? <Notice kind="caution" headline="Your account could not be read just now." lines={['Nothing has changed.', 'Every row still opens.']} /> : null}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-[12px] xl:grid-cols-2 xl:items-start">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-[12px]">
          <section aria-label="You" className="terminal-panel rounded-panel px-[16px]">
            <Link href="/account/profile" prefetch={loadsAhead('/account/profile')} className="flex min-h-[72px] items-center gap-[12px] py-[8px] transition hover:bg-panel">
              {knowsWho ? (
                <>
                  <span aria-hidden className="grid h-[56px] w-[56px] shrink-0 place-items-center rounded-full bg-well text-[34px] leading-none text-ink-3">
                    {demoTour || nameFailed || unchecked ? <User size={28} strokeWidth={ICON.stroke} /> : device?.avatar}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-body font-semibold text-ink">{name}</span>
                    {status ? <span className="block text-small text-ink-3">{status}</span> : null}
                  </span>
                </>
              ) : (
                <>
                  <span data-skeleton aria-hidden className={`h-[56px] w-[56px] shrink-0 ${SKELETON}`} />
                  <span className="min-w-0 flex-1">
                    <span data-skeleton aria-hidden className={`block h-[20px] w-1/2 ${SKELETON}`} />
                  </span>
                </>
              )}
              <span className="shrink-0 text-sub text-ink-2">Profile</span>
              <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
            </Link>
          </section>
          {demoTour ? (
            <>
              <Action wide href="/auth/signup">
                Create a free account
              </Action>
              <Action quiet wide href="/auth/login">
                Sign in
              </Action>
            </>
          ) : null}
          <section aria-label="Your settings" className="terminal-panel rounded-panel">
            <h2 className="px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink">Your settings</h2>
            <ul className="grid grid-cols-2 gap-[8px] px-[16px] pb-[16px] pt-[8px]">
              <SettingTile name="Notifications" href="/account/notifications" icon={Bell} waiting={!knowsSession} value={soloMode ? 'Off' : demoTour ? NOT_SET : undefined} under="Where Lyra reaches you" />
              <SettingTile
                name="Message times"
                href="/account/schedule"
                icon={Clock}
                waiting={!knowsSession || !device}
                value={soloMode ? device?.times || 'No times picked' : demoTour ? NOT_SET : unchecked ? 'Could not be read' : <Tag kind="caution">Not sending yet</Tag>}
                under={soloMode && device?.times ? <DayStrip {...device.day} /> : undefined}
              />
              <SettingTile name="AI" href="/account/ai" icon={Sparkles} waiting={!device} value={device?.keyFrom ? 'Your key' : undefined} under={device?.keyFrom ? <><LogoTile company={device.keyFrom} size="small" /><span className="min-w-0">{AI_COMPANIES[device.keyFrom].name}</span></> : 'Explains only'} />
              <SettingTile
                name="Appearance"
                href="/account/appearance"
                icon={Sun}
                waiting={!device}
                value={device?.theme}
                under={
                  <>
                    {/* The theme in use, then the other one: the two colours change places with it. */}
                    <span aria-hidden className="flex shrink-0 gap-[4px]">
                      <span className="h-[10px] w-[10px] rounded-full border border-line-strong bg-panel" />
                      <span className="h-[10px] w-[10px] rounded-full bg-ink opacity-25" />
                    </span>
                    {viewMode ? <span className="min-w-0">{viewMode === 'full' ? 'Full view' : 'Simple view'}</span> : null}
                  </>
                }
              />
            </ul>
          </section>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-[12px]">
          <ListCard label="More">
            <PlainRow name="Messages" second="What Lyra sent you" href="/account/messages" icon={Mail} chevron />
            <PlainRow name="What Lyra knows" href="/account/knows" icon={Eye} chevron />
            <PlainRow name="Data and privacy" href="/account/data" icon={ShieldCheck} chevron />
            <PlainRow name="Changes Lyra made" href="/account/changes" icon={History} chevron />
            {yourFeedback ? <PlainRow name="Your feedback" href="/feedback" icon={GitHubMark} chevron /> : null}
            <PlainRow name="Advanced" href="/account/advanced" icon={SlidersHorizontal} chevron />
          </ListCard>
          {!soloMode && session === 'in' ? (
            <Action quiet wide onClick={signOut}>
              Sign out
            </Action>
          ) : null}
          {knowsSession ? null : <span data-skeleton aria-hidden className={`block h-[44px] ${SKELETON}`} />}
          <SourceLine words="Research only, not financial advice." linkLabel="How Lyra works" />
        </div>
      </div>
    </div>
  );
}

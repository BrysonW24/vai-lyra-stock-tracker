'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, Clock, Eye, History, Mail, ShieldCheck, SlidersHorizontal, Sparkles, Sun, User, type LucideIcon } from 'lucide-react';
import { GitHubMark } from '@/components/GitHubMark';
import { forgetCardChats } from '@/components/chat/card-answers';
import { Action, ListCard, PlainRow, SourceLine } from '@/components/ScreenKit';
import { WhoCard } from '@/components/ScreenKitCards';
import { PageHeader } from '@/components/ScreenKitForms';
import { loadAi, loadProfile } from '@/lib/account';
import { loadDeviceProfile } from '@/lib/preferences/device';
import type { Schedule } from '@/lib/preferences/schedule';
import { getStoredTheme } from '@/lib/theme';
import { signOutOfThisDevice } from '@/lib/auth/sign-out';
import { forgetAccount } from '@/lib/feedback/own';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';

/**
 * "7:00, 18:00": the morning and evening times as the render writes them. A slot with no time or no
 * days is left out, as the times screen says nothing is scheduled for it.
 */
export function messageTimes({ morning, evening, morningDays, days }: Pick<Schedule, 'morning' | 'evening' | 'morningDays' | 'days'>): string {
  const slots: Array<[string | null, number[]]> = [
    [morning, morningDays],
    [evening, days],
  ];
  return slots
    .flatMap(([time, slotDays]) => (time && slotDays.length > 0 ? [time.replace(/^0(?=\d:)/, '')] : []))
    .join(', ');
}

type Row = { name: string; href: string; icon: LucideIcon; value?: string };

/** A card's tile colour says which of the three lists a row is in. It is never a status. */
function Card({ label, group, rows }: { label: string; group: 'desk' | 'discover' | 'practice'; rows: Row[] }) {
  return (
    <ListCard label={label}>
      {rows.map((row) => (
        <PlainRow key={row.href} name={row.name} value={row.value} href={row.href} icon={row.icon} group={group} chevron />
      ))}
    </ListCard>
  );
}

/**
 * The one list behind the account button. Each row opens one short screen. A row carries a value only
 * when this device already knows it. The list asks for the session and, signed in, /api/account for the
 * currency, and nothing else: Notifications and Messages show no value here (their own screens read them),
 * and AI shows one only for a key of the reader's own that this device holds.
 */
/** The provider as the AI row names it, beside "your key". */
const PROVIDER_WORD: Record<string, string> = { openai: 'OpenAI', anthropic: 'Anthropic', google: 'Google', openrouter: 'OpenRouter', xai: 'xAI' };

/** What the Profile row says for an account's currency, as the Profile page says it. */
const CURRENCY_WORD = { reading: 'Reading...', none: 'Not set', unreadable: 'Could not be read' } as const;

export function AccountHub({ yourFeedback = false }: { /** Feedback becomes a GitHub issue here, so there is a list of the reader's own. */ yourFeedback?: boolean } = {}) {
  const router = useRouter();
  const soloMode = !isSupabaseConfigured();
  const [profile, setProfile] = useState<{ name: string; avatar: string; currency: string }>({ name: '', avatar: '🦎', currency: '' });
  // Values this device holds. The times are only this device's own on Solo; an account keeps its times
  // on the server, and the list makes no request for them.
  const [theme, setTheme] = useState('');
  const [times, setTimes] = useState('');
  const [aiKey, setAiKey] = useState('');
  // 'unknown' until the read lands, so nobody is told "Not signed in" before it is known.
  const [session, setSession] = useState<'unknown' | 'in' | 'out'>('unknown');

  useEffect(() => {
    const read = () => {
      const saved = loadProfile();
      // An account's currency is the one saved on the server (read below); this device's copy is only a default there.
      setProfile((now) => ({ name: saved.displayName, avatar: saved.avatarEmoji || '🦎', currency: isSupabaseConfigured() ? now.currency : saved.baseCurrency }));
      setTheme(getStoredTheme() === 'dark' ? 'Dark' : 'Light');
      const ai = loadAi();
      setAiKey(ai.mode === 'byo' && ai.apiKey.trim() ? `${PROVIDER_WORD[ai.provider] ?? ai.provider}, your key` : '');
      if (!isSupabaseConfigured()) setTimes(messageTimes(loadDeviceProfile().schedule));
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
      .then(({ data }) => {
        if (!live) return;
        setSession(data.session ? 'in' : 'out');
        if (!data.session) return;
        // The same place /account/knows reads: the saved profile, never the device default. Only read here:
        // opening Account writes nothing. None saved says so, and a failed read claims no currency at all.
        setProfile((now) => ({ ...now, currency: CURRENCY_WORD.reading }));
        const shown = (currency: string) => live && setProfile((now) => ({ ...now, currency }));
        void fetch('/api/account', { cache: 'no-store' })
          .then((response) => (response.ok ? response.json() : null))
          .then((body: { account?: { profile?: { base_currency?: string | null } | null } } | null) => {
            if (!body?.account) return shown(CURRENCY_WORD.unreadable);
            const saved = body.account.profile?.base_currency?.trim().toUpperCase();
            shown(saved && /^[A-Z]{3}$/.test(saved) ? saved : CURRENCY_WORD.none);
          })
          .catch(() => shown(CURRENCY_WORD.unreadable));
      })
      .catch(() => live && setSession('out'));
    return () => {
      live = false;
    };
  }, []);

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
  const savedName = profile.name.trim();
  const name = savedName || (soloMode ? 'This device' : demoTour ? 'Demo tour' : 'Your account');
  // Solo's header reads "This device": under the reader's name, or on its own when no name is saved.
  const status = soloMode ? (savedName ? 'This device' : '') : session === 'in' ? 'Signed in' : demoTour ? 'Not signed in' : '';

  return (
    <div className="mx-auto max-w-xl space-y-3">
      <PageHeader title="Account" />
      <WhoCard avatar={profile.avatar} name={name} status={status} />
      <Card
        label="Your settings"
        group="desk"
        rows={[
          { name: 'Profile', href: '/account/profile', icon: User, value: profile.currency },
          { name: 'AI', href: '/account/ai', icon: Sparkles, value: aiKey },
          { name: 'Notifications', href: '/account/notifications', icon: Bell, value: soloMode ? 'Off' : undefined },
          { name: 'Message times', href: '/account/schedule', icon: Clock, value: times },
        ]}
      />
      <Card
        label="Your data"
        group="discover"
        rows={[
          { name: 'Data and privacy', href: '/account/data', icon: ShieldCheck },
          { name: 'What Lyra knows', href: '/account/knows', icon: Eye },
          { name: 'Changes Lyra made', href: '/account/changes', icon: History },
          { name: 'Messages', href: '/account/messages', icon: Mail },
          ...(yourFeedback ? [{ name: 'Your feedback', href: '/feedback', icon: GitHubMark }] : []),
        ]}
      />
      <Card
        label="More"
        group="practice"
        rows={[
          { name: 'Appearance', href: '/account/appearance', icon: Sun, value: theme },
          { name: 'Advanced', href: '/account/advanced', icon: SlidersHorizontal },
        ]}
      />
      {!soloMode && session === 'in' ? (
        <Action quiet wide onClick={signOut}>
          Sign out
        </Action>
      ) : null}
      {demoTour ? (
        <Action quiet wide href="/auth/signup">
          Create a free account
        </Action>
      ) : null}
      <SourceLine words="Research only, not financial advice." linkLabel="How Lyra works" />
    </div>
  );
}

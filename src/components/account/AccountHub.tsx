'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, Clock, Eye, Mail, ShieldCheck, SlidersHorizontal, Sparkles, Sun, User, type LucideIcon } from 'lucide-react';
import { Action, ListCard, PlainRow, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { loadProfile } from '@/lib/account';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';

/**
 * The one list behind the account button. Each row opens one short screen. A row carries a value only
 * when this device already knows it: the hub asks the server for nothing but the session.
 */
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

export function AccountHub() {
  const router = useRouter();
  const soloMode = !isSupabaseConfigured();
  const [profile, setProfile] = useState<{ name: string; avatar: string; currency: string }>({ name: '', avatar: '🦎', currency: '' });
  // 'unknown' until the read lands, so nobody is told "Not signed in" before it is known.
  const [session, setSession] = useState<'unknown' | 'in' | 'out'>('unknown');

  useEffect(() => {
    const read = () => {
      const saved = loadProfile();
      setProfile({ name: saved.displayName, avatar: saved.avatarEmoji || '🦎', currency: saved.baseCurrency });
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
      .then(({ data }) => live && setSession(data.session ? 'in' : 'out'))
      .catch(() => live && setSession('out'));
    return () => {
      live = false;
    };
  }, []);

  async function signOut() {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    router.push('/welcome');
    router.refresh();
  }

  const demoTour = !soloMode && session === 'out';
  const name = profile.name.trim() || (soloMode ? 'This device' : demoTour ? 'Demo tour' : 'Your account');
  const status = soloMode ? 'This device only' : session === 'in' ? 'Signed in' : demoTour ? 'Not signed in' : '';

  return (
    <div className="mx-auto max-w-xl space-y-3">
      <PageHeader title={soloMode ? 'Solo settings' : 'Account'} />
      <ListCard>
        <PlainRow name={`${profile.avatar} ${name}`} value={status} />
      </ListCard>
      <Card
        label="Your settings"
        group="desk"
        rows={[
          { name: 'Profile', href: '/account/profile', icon: User, value: profile.currency },
          { name: 'AI', href: '/account/ai', icon: Sparkles },
          { name: soloMode ? 'Notification limits' : 'Notifications', href: '/account/notifications', icon: Bell },
          { name: 'Message times', href: '/account/schedule', icon: Clock },
        ]}
      />
      <Card
        label="Your data"
        group="discover"
        rows={[
          { name: 'Data and privacy', href: '/account/data', icon: ShieldCheck },
          { name: 'What Lyra knows', href: '/account/knows', icon: Eye },
          { name: 'Messages', href: '/account/messages', icon: Mail },
        ]}
      />
      <Card
        label="More"
        group="practice"
        rows={[
          { name: 'Appearance', href: '/settings', icon: Sun },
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
      <SourceLine />
    </div>
  );
}

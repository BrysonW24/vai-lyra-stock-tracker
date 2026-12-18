import type { Metadata } from 'next';
import { subscribeAvailability, telegramBotUsername } from '@/lib/subscribe-server';
import { AppShell } from '@/components/AppShell';
import { getDashboardData } from '@/lib/data';
import { getSessionUser } from '@/lib/supabase/server';
import { TelegramPreview } from './TelegramPreview';
import { TelegramSetup } from './TelegramSetup';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Lyra on Telegram',
  description: 'Install Telegram, open Lyra and check your connection.',
  referrer: 'no-referrer',
  openGraph: { title: 'Set up Lyra on Telegram', description: 'A short guide for your phone.' },
};

export default async function TelegramPage() {
  const username = telegramBotUsername();
  const bot = subscribeAvailability().telegram && /^[A-Za-z0-9_]{2,29}bot$/i.test(username) ? username : null;
  const solo = !(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  // People arrive from a shared link, so a visitor with no session gets the plain page; a signed-in
  // reader gets the app frame, with its tab bar, and their own connection at the top.
  const user = solo ? null : await getSessionUser().catch(() => null);
  if (!user) return <TelegramSetup bot={bot} solo={solo} preview={<TelegramPreview />} />;
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <TelegramSetup bot={bot} solo={solo} signedIn framed preview={<TelegramPreview />} />
    </AppShell>
  );
}

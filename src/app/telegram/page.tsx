import type { Metadata } from 'next';
import { subscribeAvailability, telegramBotUsername } from '@/lib/subscribe-server';
import { TelegramSetup } from './TelegramSetup';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Lyra on Telegram',
  description: 'Install Telegram, open Lyra and check your connection.',
  referrer: 'no-referrer',
  openGraph: { title: 'Set up Lyra on Telegram', description: 'A short guide for your phone.' },
};

export default function TelegramPage() {
  const username = telegramBotUsername();
  const bot = subscribeAvailability().telegram && /^[A-Za-z0-9_]{2,29}bot$/i.test(username) ? username : null;
  const solo = !(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  return <TelegramSetup bot={bot} solo={solo} />;
}

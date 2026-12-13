import { AccountSettings } from '@/components/AccountSettings';

export const metadata = { title: process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ? 'Notifications' : 'Notification limits' };

export default function NotificationsSettingsPage() {
  return <AccountSettings section="notifications" />;
}

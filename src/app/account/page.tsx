import { AccountSettings } from '@/components/AccountSettings';

export const metadata = { title: process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ? 'Account' : 'Solo settings' };

export default function AccountPage() {
  return <AccountSettings section="account" />;
}

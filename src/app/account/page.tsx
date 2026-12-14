import { AccountHub } from '@/components/account/AccountHub';

export const metadata = { title: process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ? 'Account' : 'Solo settings' };

export default function AccountPage() {
  return <AccountHub />;
}

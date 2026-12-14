import { AccountSettings } from '@/components/AccountSettings';

export const metadata = { title: 'Profile' };

export default function ProfilePage() {
  return <AccountSettings section="profile" />;
}

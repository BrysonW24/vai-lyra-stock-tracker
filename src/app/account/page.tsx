import { cookies } from 'next/headers';
import { AccountHub } from '@/components/account/AccountHub';
import { issuesAreOn } from '@/lib/feedback';
import { parseViewMode, VIEW_MODE_COOKIE } from '@/lib/view-mode';

// The tab says what the page says, on Solo too.
export const metadata = { title: 'Account' };

export default async function AccountPage() {
  const jar = await cookies();
  return <AccountHub yourFeedback={issuesAreOn()} viewMode={parseViewMode(jar.get(VIEW_MODE_COOKIE)?.value)} />;
}

import { AccountHub } from '@/components/account/AccountHub';
import { issuesAreOn } from '@/lib/feedback';

// The tab says what the page says, on Solo too.
export const metadata = { title: 'Account' };

export default function AccountPage() {
  return <AccountHub yourFeedback={issuesAreOn()} />;
}

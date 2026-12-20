import { AccountSettings } from '@/components/AccountSettings';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Advanced' };

export default async function AdvancedPage() {
  const data = await getDashboardData();
  return <AccountSettings section="advanced" scanCount={data.tickers.length} />;
}

import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { SmallCapName } from '@/components/smallcaps/SmallCapName';
import { getDashboardData } from '@/lib/data';
import { buildSmallCapDetail } from '@/lib/small-caps-view';

/** The tab is named for the company: "POWL · Lyra". */
export async function generateMetadata({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  return { title: decodeURIComponent(symbol).toUpperCase() };
}

export default async function SmallCapNamePage({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const data = await getDashboardData();
  const detail = buildSmallCapDetail(decodeURIComponent(symbol), data.signals, data.unavailable === true);
  if (!detail) notFound();
  return (
    <AppShell data={data}>
      <SmallCapName detail={detail} />
    </AppShell>
  );
}

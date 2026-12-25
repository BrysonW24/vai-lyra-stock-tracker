import { notFound } from 'next/navigation';
import { Detail } from '@/components/ai-system/Detail';
import { Frame } from '@/components/ai-system/Frame';
import { LIMITS_AT, PARTS_AT } from '@/components/ai-system/groups';
import { partsNow } from '@/lib/ai/system-map/now';
import { LIMITS, LIMIT_WORDS } from '@/lib/ai/system-map/limits';

export const metadata = { title: "It may never do this" };
export const dynamic = 'force-dynamic';

export default async function ItemPage({ params }: { params: Promise<{ item: string }> }) {
  const { item: id } = await params;
  const item = LIMITS.find((one) => one.id === id);
  if (!item) notFound();
  return (
    <Frame narrow title={item.name} sub="It may never do this" backHref={LIMITS_AT}>
      <Detail item={item} parts={partsNow()} partsAt={PARTS_AT} words={LIMIT_WORDS} />
    </Frame>
  );
}

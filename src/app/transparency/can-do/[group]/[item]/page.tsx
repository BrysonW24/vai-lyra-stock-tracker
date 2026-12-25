import { notFound } from 'next/navigation';
import { Detail } from '@/components/ai-system/Detail';
import { Frame } from '@/components/ai-system/Frame';
import { CAN_DO_AT, PARTS_AT } from '@/components/ai-system/groups';
import { canDoNow, partsNow } from '@/lib/ai/system-map/now';
import { findItem } from '@/lib/ai/system-map/parts';

export const metadata = { title: "How Lyra's AI works" };
export const dynamic = 'force-dynamic';

export default async function ItemPage({ params }: { params: Promise<{ group: string; item: string }> }) {
  const { group, item } = await params;
  const found = findItem(canDoNow(), item);
  if (!found || found.group.id !== group) notFound();
  return (
    <Frame narrow title={found.item.name} sub={found.group.name} backHref={`${CAN_DO_AT}/${group}`}>
      <Detail item={found.item} parts={partsNow()} partsAt={PARTS_AT} />
    </Frame>
  );
}

import { notFound } from 'next/navigation';
import { GroupList } from '@/components/ai-system/Detail';
import { Frame } from '@/components/ai-system/Frame';
import { MAP, PARTS_AT } from '@/components/ai-system/groups';
import { partsNow } from '@/lib/ai/system-map/now';

export const metadata = { title: "How Lyra's AI works" };
export const dynamic = 'force-dynamic';

export default async function GroupPage({ params }: { params: Promise<{ group: string }> }) {
  const { group: id } = await params;
  const group = partsNow().find((one) => one.id === id);
  if (!group) notFound();
  return (
    <Frame narrow title={group.name} sub="How Lyra's AI works" backHref={MAP}>
      <GroupList group={group} at={PARTS_AT} />
    </Frame>
  );
}

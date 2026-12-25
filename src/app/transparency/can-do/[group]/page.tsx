import { notFound } from 'next/navigation';
import { GroupList } from '@/components/ai-system/Detail';
import { Frame } from '@/components/ai-system/Frame';
import { CAN_DO_AT } from '@/components/ai-system/groups';
import { canDoNow } from '@/lib/ai/system-map/now';

export const metadata = { title: "How Lyra's AI works" };
export const dynamic = 'force-dynamic';

export default async function GroupPage({ params }: { params: Promise<{ group: string }> }) {
  const { group: id } = await params;
  const group = canDoNow().find((one) => one.id === id);
  if (!group) notFound();
  return (
    <Frame narrow title={group.name} sub="What it can do" backHref={CAN_DO_AT}>
      <GroupList group={group} at={CAN_DO_AT} />
    </Frame>
  );
}

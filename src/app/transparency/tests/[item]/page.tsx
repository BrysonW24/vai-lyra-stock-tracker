import { notFound } from 'next/navigation';
import { Detail } from '@/components/ai-system/Detail';
import { Frame } from '@/components/ai-system/Frame';
import { TESTS_AT, PARTS_AT } from '@/components/ai-system/groups';
import { partsNow } from '@/lib/ai/system-map/now';
import { MEASURES } from '@/lib/ai/system-map/limits';

export const metadata = { title: "How it is tested" };
export const dynamic = 'force-dynamic';

export default async function ItemPage({ params }: { params: Promise<{ item: string }> }) {
  const { item: id } = await params;
  const item = MEASURES.find((one) => one.id === id);
  if (!item) notFound();
  return (
    <Frame narrow title={item.name} sub="How it is tested" backHref={TESTS_AT}>
      <Detail item={item} parts={partsNow()} partsAt={PARTS_AT} />
    </Frame>
  );
}

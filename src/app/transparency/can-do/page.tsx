import { CanDo } from '@/components/ai-system/CanDo';
import { Frame } from '@/components/ai-system/Frame';
import { MAP } from '@/components/ai-system/groups';
import { canDoNow } from '@/lib/ai/system-map/now';

export const metadata = { title: "What Lyra's AI can do" };
export const dynamic = 'force-dynamic';

export default function CanDoPage() {
  return (
    <Frame title="What it can do" sub="How Lyra's AI works" backHref={MAP}>
      <CanDo groups={canDoNow()} />
    </Frame>
  );
}

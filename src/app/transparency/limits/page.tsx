import { Frame } from '@/components/ai-system/Frame';
import { Limits } from '@/components/ai-system/Limits';
import { MAP } from '@/components/ai-system/groups';
import { LIMITS } from '@/lib/ai/system-map/limits';

export const metadata = { title: "What Lyra's AI may never do" };
export const dynamic = 'force-dynamic';

export default function LimitsPage() {
  return (
    <Frame title="What it may never do" sub="And what stops it" backHref={MAP}>
      <Limits items={LIMITS} />
    </Frame>
  );
}

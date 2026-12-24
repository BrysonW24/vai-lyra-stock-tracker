import { BuiltFirst } from '@/components/ai-system/BuiltFirst';
import { Frame } from '@/components/ai-system/Frame';
import { MAP } from '@/components/ai-system/groups';
import { canDoNow } from '@/lib/ai/system-map/now';

export const metadata = { title: 'What has to be built first' };
export const dynamic = 'force-dynamic';

export default function BuiltFirstPage() {
  return (
    <Frame title="Built first" sub="What each one opens up" backHref={MAP}>
      <BuiltFirst groups={canDoNow()} />
    </Frame>
  );
}

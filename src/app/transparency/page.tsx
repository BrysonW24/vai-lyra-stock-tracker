import type { Metadata } from 'next';
import { ListCard, Notice, PlainRow } from '@/components/ScreenKit';
import { AiMap } from '@/components/ai-system/AiMap';
import { Frame } from '@/components/ai-system/Frame';
import { BUILT_FIRST, CAN_DO_AT, LIMITS_AT, MODELS_AT, ROUTES_AT, RULES, TESTS_AT } from '@/components/ai-system/groups';
import { StateKey } from '@/components/ai-system/marks';
import { checkedAt, failingHeadline, measuresOf } from '@/components/transparency/cardWords';
import { buildAiSystemCard } from '@/lib/ai/system-card';
import { canDoNow, partsNow } from '@/lib/ai/system-map/now';
import { allItems, countOf } from '@/lib/ai/system-map/parts';

export const metadata: Metadata = {
  title: "How Lyra's AI works",
  description: "A map of Lyra's AI: what it reads, the models that answer, how answers are checked, where it speaks, and what is switched off or not built yet.",
};

// The switches and the checks are read as the page opens.
export const dynamic = 'force-dynamic';

/** The map of Lyra's AI, open to everyone. Its rules and the checks that run on every load are one tap down, and a failing check is said here too. */
export default function AiSystemPage() {
  const parts = partsNow();
  const canDo = allItems(canDoNow());
  const failing = measuresOf(buildAiSystemCard().evaluations).filter((measure) => measure.ok === false);
  return (
    <Frame title="How Lyra's AI works" sub="Everything it touches" backHref="/" beside={<StateKey items={allItems(parts)} />}>
      {failing.length > 0 ? (
        <Notice kind="trouble" headline={failingHeadline(failing)} lines={['Lyra shows this rather than a green tick.']} facts={[`Checked ${checkedAt(new Date())}`]} />
      ) : null}
      <AiMap groups={parts} />
      <ListCard label="More about the AI">
        <PlainRow tall chevron name="What it can do" second={`${countOf(canDo).working} of ${canDo.length} work today`} href={CAN_DO_AT} />
        <PlainRow tall chevron name="The route each job takes" second="Step by step, and where it stops" href={ROUTES_AT} />
        <PlainRow tall chevron name="Which model does which job" second="And what you get when none answers" href={MODELS_AT} />
        <PlainRow tall chevron name="What it may never do" second="And what stops it" href={LIMITS_AT} />
        <PlainRow tall chevron name="How it is tested" second="And what nobody can say yet" href={TESTS_AT} />
        <PlainRow tall chevron name="What has to be built first" second="And what each one opens up" href={BUILT_FIRST} />
        <PlainRow tall chevron name="Rules and checks" second="What it may do, and what it never does" href={RULES} />
      </ListCard>
    </Frame>
  );
}

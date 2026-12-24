import { ItemRows } from '@/components/ai-system/Detail';
import { Frame } from '@/components/ai-system/Frame';
import { MAP, RULES, TESTS_AT } from '@/components/ai-system/groups';
import { ListCard, PlainRow, kitLabelClass } from '@/components/ScreenKit';
import { MEASURES } from '@/lib/ai/system-map/limits';

export const metadata = { title: "How Lyra's AI is tested" };
export const dynamic = 'force-dynamic';

export default function TestsPage() {
  return (
    <Frame narrow title="How it is tested" sub="How Lyra's AI works" backHref={MAP}>
      <ListCard label="Tested today">
        <PlainRow tall chevron name="On every change" second="Good answers must pass, and bad ones must fail" href="/transparency/parts/watches/tests" />
        <PlainRow tall chevron name="Every week" second="The free models answer made-up questions" href="/transparency/parts/watches/weekly-test" />
        <PlainRow tall chevron name="As you open the page" second="The safety and quality checks run again" href={RULES} />
      </ListCard>
      <section aria-label="What nobody can say yet" className="grid gap-[8px]">
        <h2 className={kitLabelClass}>What nobody can say yet</h2>
        <ItemRows items={MEASURES.map((one) => ({ ...one, later: `Not built yet: ${one.later}` }))} at={TESTS_AT} />
      </section>
    </Frame>
  );
}

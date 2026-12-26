import { ItemRows } from '@/components/ai-system/Detail';
import { Frame } from '@/components/ai-system/Frame';
import { MAP, PARTS_AT, RULES, TESTS_AT } from '@/components/ai-system/groups';
import { ListCard, PlainRow, kitLabelClass } from '@/components/ScreenKit';
import askTest from '@/lib/ai/system-map/ask-test.json';
import { MEASURES } from '@/lib/ai/system-map/limits';
import { MODEL_NAMES } from '@/lib/ai/system-map/parts';
import { writtenDay } from '@/lib/local-day';

export const metadata = { title: "How Lyra's AI is tested" };
export const dynamic = 'force-dynamic';

export default function TestsPage() {
  return (
    <Frame narrow title="How it is tested" sub="How Lyra's AI works" backHref={MAP}>
      <ListCard title="Tested today" titleLook="label">
        <PlainRow tall chevron name="On every change" second="Good answers must pass, and bad ones must fail" href="/transparency/parts/watches/tests" />
        <PlainRow tall chevron name="Every week" second="The free models answer made-up questions" href="/transparency/parts/watches/weekly-test" />
        <PlainRow tall chevron name="As you open the page" second="The safety and quality checks run again" href={RULES} />
      </ListCard>
      <ListCard
        title="How Ask did in its last test"
        titleLook="label"
        foot={[
          `${writtenDay(askTest.day)}: ${askTest.questions} made-up questions, each asked once.`,
          'No answer means no mark, so each was marked on different questions.',
          'This is not a ranking, and marks move from one test to the next.',
          ...(askTest.since ? [askTest.since] : []),
        ]}
      >
        {askTest.models.map((model) => (
          <PlainRow key={model.id} tall chevron name={Object.values(MODEL_NAMES).find((one) => one.id === model.id)!.name} value={`${model.passed} of ${model.marked}`} valueNote="passed" href={`${PARTS_AT}/models/${model.id}`} />
        ))}
      </ListCard>
      <section aria-label="What nobody can say yet" className="grid gap-[8px]">
        <h2 className={kitLabelClass}>What nobody can say yet</h2>
        <ItemRows items={MEASURES.map((one) => ({ ...one, later: `Not built yet: ${one.later}` }))} at={TESTS_AT} />
      </section>
    </Frame>
  );
}

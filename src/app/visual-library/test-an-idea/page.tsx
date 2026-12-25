import { AppShell } from '@/components/AppShell';
import { SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { LoopGoalCard, LoopIdeaCard, LoopPaidCard, LoopSteps, LoopTryingCard } from '@/components/loop/LoopCards';
import { LoopTry } from '@/components/loop/LoopTry';
import { getDashboardData } from '@/lib/data';
import { LOOP_EXAMPLE_GOAL, LOOP_EXAMPLE_IDEA, LOOP_EXAMPLE_PAID, LOOP_EXAMPLE_TRYING } from '@/lib/loop/example';

export const metadata = { title: 'Visual library: Test an idea' };

/**
 * The Test an idea page's cards with made-up companies and figures, so a browser can picture and measure every state:
 * ahead and paid, behind and did not pay (the same size), the first time, and a part that failed. On the real page
 * they depend on the reader's goal, the day's idea and their pretend trades. Nothing links here from a reader's screen.
 */
export default async function VisualLibraryTestAnIdeaPage() {
  const tryIt = (symbol: string) => <LoopTry symbol={symbol} />;
  return (
    <AppShell data={await getDashboardData()}>
      <div className="mx-auto max-w-3xl space-y-[16px] pb-28 text-ink lg:max-w-[1160px] xl:pb-6">
        <PageHeader title="Test an idea" sub="Made-up companies and figures, for measuring" backHref="/visual-library" />
        <div data-loop-frame="ahead" className="space-y-[16px]">
          <LoopSteps on={[true, true, true, true]} />
          <LoopGoalCard goal={LOOP_EXAMPLE_GOAL.ahead} />
          <LoopIdeaCard read={LOOP_EXAMPLE_IDEA} trying={false} action={tryIt} />
          <LoopTryingCard state="ready" rows={LOOP_EXAMPLE_TRYING} />
          <LoopPaidCard state="ready" result={LOOP_EXAMPLE_PAID.yes} counts="2 ahead, 1 behind" countsTo="2026-12-22" />
        </div>
        <div data-loop-frame="behind" className="space-y-[16px]">
          <LoopGoalCard goal={LOOP_EXAMPLE_GOAL.behind} />
          <LoopIdeaCard read={LOOP_EXAMPLE_IDEA} trying action={tryIt} />
          <LoopPaidCard state="ready" result={LOOP_EXAMPLE_PAID.no} counts="1 ahead, 2 behind" countsTo="2026-12-22" />
        </div>
        <div data-loop-frame="first" className="space-y-[16px]">
          <LoopSteps on={[false, false, false, false]} />
          <LoopGoalCard goal={{ state: 'none' }} />
          <LoopIdeaCard read={{ state: 'none' }} trying={false} action={tryIt} />
          <LoopTryingCard state="none" rows={[]} />
          <LoopPaidCard state="none" result={null} counts={null} />
        </div>
        <div data-loop-frame="failed" className="space-y-[16px]">
          <LoopGoalCard goal={{ state: 'unread' }} />
          <LoopIdeaCard read={{ state: 'failed' }} trying={false} action={tryIt} />
          <LoopTryingCard state="failed" rows={[]} />
        </div>
        <SourceLine source="Past results do not predict the next one · Made-up figures" />
      </div>
    </AppShell>
  );
}

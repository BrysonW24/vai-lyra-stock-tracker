import { AppShell } from '@/components/AppShell';
import { SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { IdeaMessage, NoMessagesYet, PastMessages, PlainMessage } from '@/components/goal/GoalMessage';
import { LoopTry } from '@/components/loop/LoopTry';
import { getDashboardData } from '@/lib/data';
import { EXAMPLE_BARE, EXAMPLE_BARE_PICTURES, EXAMPLE_FULL, EXAMPLE_NO_PRICE, EXAMPLE_PAST, EXAMPLE_PICTURES, EXAMPLE_QUIET, EXAMPLE_UNREAD } from '@/lib/goal-messages/example';

export const metadata = { title: 'Visual library: Goal message' };

/**
 * The goal message page with made-up companies and figures, so a browser can picture and measure every state: all of
 * it drawn, only words, no close since, prices not read, a day with no company, a day Lyra could not look, and none
 * yet. Nothing links here from a reader's screen.
 */
export default async function VisualLibraryGoalMessagePage() {
  const tryIt = (symbol: string) => <LoopTry symbol={symbol} />;
  return (
    <AppShell data={await getDashboardData()}>
      <div className="mx-auto max-w-3xl space-y-[16px] pb-28 text-ink lg:max-w-[1160px] xl:pb-6">
        <PageHeader title="Goal message" sub="Made-up companies and figures, for measuring" backHref="/visual-library" />
        <div data-goal-message-frame="full" className="space-y-[16px]">
          <IdeaMessage idea={EXAMPLE_FULL} pictures={EXAMPLE_PICTURES} action={tryIt} />
          <PastMessages rows={EXAMPLE_PAST} />
        </div>
        <div data-goal-message-frame="words-only" className="space-y-[16px]">
          <IdeaMessage idea={EXAMPLE_BARE} pictures={EXAMPLE_BARE_PICTURES} action={tryIt} />
        </div>
        <div data-goal-message-frame="just-sent" className="space-y-[16px]">
          <IdeaMessage idea={EXAMPLE_FULL} pictures={{ ...EXAMPLE_PICTURES, became: { state: 'none_yet' } }} action={tryIt} />
        </div>
        <div data-goal-message-frame="prices-not-read" className="space-y-[16px]">
          <IdeaMessage idea={EXAMPLE_FULL} pictures={{ became: { state: 'unknown' }, peer: { symbol: 'QLGT', together: null }, bars: null, run: null }} action={tryIt} />
        </div>
        <div data-goal-message-frame="no-price" className="space-y-[16px]">
          <IdeaMessage idea={EXAMPLE_NO_PRICE} pictures={{ became: { state: 'no_price' }, peer: null, bars: null, run: null }} action={tryIt} />
        </div>
        <div data-goal-message-frame="no-company" className="space-y-[16px]">
          <PlainMessage kind="words" lines={EXAMPLE_QUIET} />
          <PlainMessage kind="unread" lines={EXAMPLE_UNREAD} />
          <NoMessagesYet />
        </div>
        <SourceLine source="Past results do not predict the next one · Made-up figures" />
      </div>
    </AppShell>
  );
}

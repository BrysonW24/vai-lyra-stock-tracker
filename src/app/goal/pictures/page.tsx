import { Suspense, type ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { Action } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { TryAgain } from '@/components/TryAgain';
import { GoalPictureCard, GoalPictureFailed, GoalPictureList, GoalPictureLoading, pictureHref, placeWords } from '@/components/goal/GoalPictureCard';
import { Credit } from '@/components/goal/RoadViews';
import { getUserConstraints } from '@/lib/ai/user-context';
import { getDashboardData } from '@/lib/data';
import { readGoal } from '@/lib/goal';
import { PICTURE_COUNT, PICTURE_TITLES, addingCard, fallLimitCard, fallsCard, feesCard, growthCard, longRunCard, marketSource, holdingsPriceLines, oneShareCard, spreadCard } from '@/lib/goal-picture-cards';
import { nameShares, picturePlan, type PicturePlan } from '@/lib/goal-pictures';
import { readFallLimit, readMarketPictures } from '@/lib/goal-pictures-read';
import { HISTORY_CREDIT } from '@/lib/goal-range';
import { readSavedGoal } from '@/lib/goal-saved';
import { bookTotals } from '@/lib/portfolio-totals';
import { oneNameLimit } from '@/lib/size-limit';

export const metadata = { title: 'Your goal in six pictures' };
export const dynamic = 'force-dynamic';

/** The currency the example is written in when the reader's own is not known. */
const EXAMPLE_CURRENCY = 'AUD';
/** Where each limit is changed today: the money step of setup, and the fall card on Portfolio. */
const ONE_SHARE_HREF = '/onboarding?beat=capital&only=1';
const FALL_HREF = '/portfolio';
const NOT_SHOWN = 'No figure is shown in its place.';

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Which of the six a web address asks for: 1 when it names none, or one that does not exist. */
function cardFrom(value: string | undefined): number {
  const asked = Number(value);
  return Number.isInteger(asked) && asked >= 1 && asked <= PICTURE_COUNT ? asked : 1;
}

/** Cards 5 and 6 read the market's years, so only they wait and only they can fail. Next works either way. */
async function MarketCard({ card, plan, children }: { card: 5 | 6; /** Null when the reader's goal could not be read: the lines about their own money are left out. */ plan: PicturePlan | null; children: ReactNode }) {
  const read = await readMarketPictures().catch(() => null);
  if (!read) {
    return (
      <GoalPictureFailed title={PICTURE_TITLES[card - 1]!} lines={['The market history did not load.', NOT_SHOWN]}>
        <TryAgain />
        {children}
      </GoalPictureFailed>
    );
  }
  const source = marketSource(HISTORY_CREDIT.name, read.lastMonth);
  return (
    <>
      <GoalPictureCard card={card === 5 ? fallsCard(read.market, plan, source) : longRunCard(read.market, plan, source)}>{children}</GoalPictureCard>
      <p className="px-[4px] text-small text-ink-3">Market figures: <Credit {...HISTORY_CREDIT} /></p>
    </>
  );
}

/** The second limit is read from the reader's own row. A read that failed is said, never shown as "none set". */
async function FallLimit() {
  const limit = await readFallLimit();
  if (limit.state === 'unread') {
    return (
      <GoalPictureFailed title="Deepest fall you would sit through" lines={['Your limit could not be read.', NOT_SHOWN]}>
        <TryAgain />
      </GoalPictureFailed>
    );
  }
  return (
    <GoalPictureCard card={fallLimitCard(limit.state === 'set' ? limit.pct : null)}>
      <Action quiet wide href={FALL_HREF}>{limit.state === 'set' ? 'Change my limit' : 'Set my limit'}</Action>
    </GoalPictureCard>
  );
}

/**
 * Your goal in six pictures, and what each of your two limits means (goal-teach-b-v3.html): one tap down from Your
 * goal. Cards 1 to 3 are arithmetic on the reader's own saved goal and card 4 on their biggest holding; with no goal
 * to work from they run on an example and say so; a goal that could not be read says that, and is never the example.
 * The limits are the reader's own answers; where they set no first limit the card names Lyra's usual one as Lyra's.
 */
export default async function GoalPicturesPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const [params, data, saved, constraints] = await Promise.all([searchParams, getDashboardData(), readSavedGoal(), getUserConstraints().catch(() => null)]);
  const own = data.mode === 'supabase';
  const goal = saved.state === 'saved' && own ? saved.goal : null;
  // A goal that could not be read is never "no goal yet": the example is only for a reader with none.
  const goalUnread = own && saved.state === 'unread';
  const read = goal ? readGoal(goal) : null;
  const plan = picturePlan(
    goal && read ? { startAmount: goal.startAmount, monthlyAmount: goal.monthlyAddition, yearlyPct: read.yearlyPct, months: read.months, currency: goal.currency } : null,
    constraints?.baseCurrency ?? EXAMPLE_CURRENCY,
  );
  // The sample's holdings are nobody's, and Solo's are kept on the device: only an account's own are "yours".
  const book = own && !data.unavailable ? bookTotals(data.portfolio, constraints?.baseCurrency ?? null, 0, data.fx ?? null) : null;
  const shares = book ? nameShares(book.valued) : [];
  // Holdings the total could not count (no price, no rate for their currency, an unclear share count): the parts drawn are of the rest, and the cards say which were left out.
  const counted = new Set(shares.map(({ symbol }) => symbol));
  const leftOut = book ? [...new Set(data.portfolio.map(({ symbol }) => symbol))].filter((symbol) => !counted.has(symbol)) : [];

  // The parts are prices times share counts: the cards name the prices' source and day, and the rate's where one was used.
  const priced = book ? holdingsPriceLines(book.valued.map(({ holding }) => holding), data.fx ?? null) : [];

  const limit = one(params?.limit);
  const whichLimit = limit === 'one-share' || limit === 'fall' ? limit : null;
  const card = cardFrom(one(params?.card));
  const title = whichLimit === 'one-share' ? 'Most in one share' : whichLimit === 'fall' ? 'Deepest fall you would sit through' : PICTURE_TITLES[card - 1]!;
  const sub = whichLimit ? 'What it means' : `${plan.example && !goalUnread ? 'A goal in six pictures' : 'Your goal in six pictures'} · ${placeWords(card)}`;

  const next = (
    <>
      {card < PICTURE_COUNT ? <Action wide href={pictureHref(card + 1)}>Next</Action> : <Action wide href="/goal">Back to your goal</Action>}
      {plan.example && !goalUnread ? <Action quiet wide href="/goal/set">{saved.state === 'saved' ? 'Change your goal' : 'Set a goal'}</Action> : null}
    </>
  );

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[16px] pb-28 text-ink lg:max-w-[1160px] xl:pb-6">
        <PageHeader title={title} sub={sub} backHref="/goal" />
        <div className="grid min-w-0 gap-[16px] xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
          <div className="grid min-w-0 gap-[8px]">
            {whichLimit && !own ? (
              <GoalPictureFailed title={title} lines={[data.mode === 'solo' ? 'Solo keeps your limits on this device, so this page cannot show them.' : 'Your limits are kept with your account.']}>
                {data.mode === 'solo' ? null : <Action wide href="/auth/login">Sign in</Action>}
              </GoalPictureFailed>
            ) : whichLimit === 'one-share' ? (
              constraints === null || constraints.unread || !book ? (
                <GoalPictureFailed title={title} lines={[constraints === null || (constraints.unread && !constraints.fromProfile) ? 'Your limit could not be read.' : constraints.unread ? 'Your currency could not be read.' : 'Your holdings could not be read.', NOT_SHOWN]}><TryAgain /></GoalPictureFailed>
              ) : (
                <GoalPictureCard card={oneShareCard(oneNameLimit(constraints.maxPositionSizePct), shares, leftOut, priced)}>
                  <Action quiet wide href={ONE_SHARE_HREF}>Change my limit</Action>
                </GoalPictureCard>
              )
            ) : whichLimit === 'fall' ? (
              <Suspense fallback={<GoalPictureLoading title={title} />}>
                <FallLimit />
              </Suspense>
            ) : card === 5 || card === 6 ? (
              <Suspense fallback={<GoalPictureLoading title={title} />}>
                <MarketCard card={card} plan={goalUnread ? null : plan}>{next}</MarketCard>
              </Suspense>
            ) : goalUnread && card <= 3 ? (
              // Cards 1 to 3 are sums on the goal itself, so with no goal read there is nothing true to draw.
              <GoalPictureFailed title={title} lines={['Your goal could not be read just now.', NOT_SHOWN]}>
                <TryAgain />
                {next}
              </GoalPictureFailed>
            ) : (
              <GoalPictureCard card={card === 1 ? growthCard(plan) : card === 2 ? addingCard(plan) : card === 3 ? feesCard(plan) : spreadCard(shares[0] ?? null, leftOut, own && shares.length === 0 && (!book || leftOut.length > 0), priced)}>{next}</GoalPictureCard>
            )}
          </div>
          <div className="hidden xl:block">
            <GoalPictureList open={whichLimit ? null : card} />
          </div>
        </div>
      </div>
    </AppShell>
  );
}

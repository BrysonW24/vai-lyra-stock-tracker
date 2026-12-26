import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { GoalWhyFirstDay, GoalWhyOutline, GoalWhyView, type TodayRow } from '@/components/goal/GoalWhy';
import { PathBar } from '@/components/goal/PathBar';
import { getDashboardData } from '@/lib/data';
import { formatWholeCurrency } from '@/lib/format';
import type { DepositMonth } from '@/lib/goal-deposits';
import type { SavedGoal } from '@/lib/goal-input';
import { firstLookOf, goalWhy, pathNow, type IndexMove, type SharesSince } from '@/lib/goal-why';

export const metadata = { title: 'Visual library: Ahead or behind' };

/** Made-up figures, the ones goal-why-b-v3.html draws: A$250,000 by June 2034, set on 23 Jun 2026 and read on 24 Dec. */
const TODAY = '2026-12-24';
const GOAL: SavedGoal = { kind: 'amount', targetValue: 250_000, targetDate: '2034-06-30', startAmount: 82_000, startDate: '2026-06-23', monthlyAddition: 500, additionDay: 23, currency: 'AUD' };
const added = (month: string): DepositMonth => ({ month: `2026-${month}-01`, agreedAmount: 500, currency: 'AUD', dueOn: `2026-${month}-23`, askedOn: `2026-${month}-24`, answer: 'added', reason: null, answeredOn: `2026-${month}-24` });
const TO_NOVEMBER = ['07', '08', '09', '10', '11'].map(added);
const TO_DECEMBER = [...TO_NOVEMBER, added('12')];
const INDEXES: IndexMove[] = [{ name: 'ASX 200', pct: 4.1 }, { name: 'S&P 500', pct: 6.2 }];
const ROWS: Record<string, TodayRow> = {
  NVDA: { price: 'US$182.40', move: '+1.8% on Wednesday', tone: 'up' },
  'CSL.AX': { price: 'A$241.10', move: '+0.2% today', tone: 'up' },
  'CBA.AX': { price: 'A$158.20', move: '+0.8% today', tone: 'up' },
  'BHP.AX': { price: 'A$39.85', move: '-0.9% today', tone: 'down' },
};
const shares = (changes: Array<[string, number, string?]>, pct: number): SharesSince => ({ moved: changes.reduce((sum, [, change]) => sum + change, 0), pct, shares: changes.map(([symbol, change, soldOn]) => ({ symbol, change, soldOn: soldOn ?? null })) });
const BEHIND = shares([['NVDA', 2_900], ['CSL.AX', 1_100], ['CBA.AX', 300], ['BHP.AX', -1_700]], 3.3);
const AHEAD = shares([['NVDA', 4_300], ['CSL.AX', 1_500], ['CBA.AX', 900], ['BHP.AX', -300]], 8.1);
const FELL = shares([['CBA.AX', 300], ['NVDA', -800, '2026-11-12'], ['BHP.AX', -1_700]], -2.8);
const money = (value: number) => formatWholeCurrency(value, 'AUD');
const at = (total: number) => pathNow(GOAL, TODAY, total)!;
const why = (total: number, months: DepositMonth[] | null, since: SharesSince, indexes = INDEXES) => <GoalWhyView why={goalWhy({ goal: GOAL, path: at(total), months, shares: since, indexes, today: TODAY })} rows={ROWS} />;
const card = (total: number) => <div className="terminal-panel rounded-panel px-4 py-1"><PathBar path={at(total)} words="Example: the path and where you are" money={money} /></div>;
const FIRST = { ...GOAL, startDate: TODAY, additionDay: 24 };
const first = pathNow(FIRST, TODAY, 82_000)!;

const STATES: Array<[string, ReactNode]> = [
  ['home-behind', card(87_100)],
  ['home-ahead', card(91_400)],
  ['home-lost', card(80_800)],
  ['behind', why(87_100, TO_NOVEMBER, BEHIND)],
  ['ahead', why(91_400, TO_DECEMBER, AHEAD)],
  // Shares that fell, one of them sold, a dividend beside them, and an index that was not read.
  ['fell', why(82_950, TO_DECEMBER, FELL, [INDEXES[0]!, { name: 'S&P 500', pct: null }])],
  ['first-day', <GoalWhyFirstDay key="first-day" path={first} assumes={firstLookOf(FIRST, first)} today={TODAY} />],
  ['price-missing', why(87_100, TO_NOVEMBER, { unread: { symbol: 'BHP.AX', missing: 'first price' } })],
  ['months-missing', why(87_100, null, BEHIND)],
  ['loading', <GoalWhyOutline key="loading" />],
];

/** Ahead or behind, on Home's card and on its page, with made-up figures so a browser can picture every state. Nothing links here. */
export default async function VisualLibraryGoalWhyPage() {
  return (
    <AppShell data={await getDashboardData()}>
      <div className="mx-auto grid min-w-0 max-w-3xl grid-cols-1 gap-[32px] pb-28 text-ink lg:max-w-[1160px] xl:pb-6">
        <PageHeader title="Ahead or behind" sub="Made-up figures, for measuring" backHref="/visual-library" />
        {STATES.map(([name, drawn]) => <div key={name} data-why-state={name} className="min-w-0">{drawn}</div>)}
      </div>
    </AppShell>
  );
}

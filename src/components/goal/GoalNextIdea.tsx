'use client';

import { TryWithPretendMoney } from '@/components/practice/TryWithPretendMoney';
import { Action, TickerRow, kitLabelClass } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import { dayMove } from '@/components/simple/SimpleSetups';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';
import { displaySymbol } from '@/lib/format';
import type { GoalIdea } from '@/lib/goal-next-idea';
import type { PaperIdea } from '@/lib/trading/paper-idea';
import type { PaperRisk } from '@/lib/trading/paper-risk';

/** Where a pretend trade started here is kept with it. */
const CAME_FROM: PaperIdea['cameFrom'] = 'goal_card';

/**
 * The goal card's last part on Home: one idea, its evidence and one button (review fix list row 17). The row is the
 * one "Ones to watch" draws for the same name, so the two never disagree; under it sit the count from past setups
 * and the next results day, each only when it is a stored fact. With `twoTaps` the button's first tap opens the sheet
 * and the second buys with pretend money. Without it (until the table can keep a trade as started here) the button
 * opens the stock page, where the same pretend-money button is. No order is placed either way.
 */
export function GoalNextIdea({ idea, company, price, twoTaps, risk, reached = false }: { /** What could go wrong, read before the page is drawn. */ risk: PaperRisk; /** The goal is met, so nothing is next for it: the name is only one to watch. */ reached?: boolean; idea: GoalIdea; /** The name's company line and its price, as Ones to watch writes them. */ company: string; price: string; /** The sheet opens here: only once a trade started here can be kept. */ twoTaps: boolean }) {
  const { signal, reasons, count, countFrom, results } = idea;
  const move = dayMove(signal);
  const heading = reached ? 'One to watch' : 'Next for your goal';
  const facts = [count, results].filter((fact): fact is string => fact !== null);
  return (
    <section aria-label={heading} data-goal-next className="mt-[12px] grid gap-[8px] border-t border-line pt-[12px]">
      <h3 className={kitLabelClass}>{heading}</h3>
      <ul>
        <TickerRow
          symbol={signal.symbol}
          company={company}
          value={price}
          sub={move.text}
          subTone={move.tone}
          href={`/tickers/${signal.symbol}`}
          prefetch={false}
          reasons={reasons}
        />
      </ul>
      {facts.length > 0 ? (
        <p data-goal-next-facts className="text-sub text-ink-2">
          {facts.map((fact) => <span key={fact} className="block">{fact}</span>)}
        </p>
      ) : null}
      {count && countFrom ? <p data-goal-next-source className="text-small text-ink-3">{countFrom}</p> : null}
      {/* The name is from the Strong list and the count is a rise rate: both carry the one line on what the score is worth. Outside the row, since it is a link. */}
      <ScoreLabel />
      <div data-goal-next-risk className="text-sub text-ink-2">
        <p className="font-semibold text-ink">What could go wrong</p>
        <p>{risk.fact}</p>
        <p className="text-small text-ink-3">{risk.from}</p>
      </div>
      {twoTaps ? (
        <TryWithPretendMoney symbol={signal.symbol} cameFrom={CAME_FROM} />
      ) : (
        <Action quiet wide href={`/tickers/${signal.symbol}`}>{`Open ${displaySymbol(signal.symbol)} to try it with pretend money`}</Action>
      )}
      <p className="text-small text-ink-3"><Sentences plain headline="No order is placed." lines={['Past results do not predict the next one.']} /></p>
    </section>
  );
}
